// 单词书数据层 v3：考试大纲全量词书 + 8 档真题频次 + 斩词 + 按书分包。
//
// 数据分层：
//   主包 data/wordbooks-meta.js —— 书单元数据 / 8 档统计（首屏零等待）
//   examData/wordbooks.js      —— docHits 文章推荐表 + 8 档定义（pack.ensure 注入）
//   wbKaoyan / wbCet4 / wbCet6 —— 各书完整词表与词卡，按书按需注入（injectBook）
//
// 与 L0「按单词找文章」严格隔离：只读构建期 docHits，不调用词族检索接口、
// 不写任何检索结果字段、不碰 L0 倒排真值源。词义 / 音标 / 例句全部来自构建期真值源。
// 「斩」掉的词：退出背诵、快速复习、进度分母，**并且退出文章推荐的命中统计**。
'use strict';

var meta = require('../data/wordbooks-meta.js');

var KEY = 'wordbook_progress_v1';   // 冻结契约内既有 key；只在对象内追加 chopped 字段
var DAILY_GOAL = 10;
var shared = null;      // { levels, books: {id:{words,lv}}, docHits }
var allCards = {};      // 全大纲唯一词卡，跨书共享

function dayNumber() {
    var d = new Date();
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

function defaults() {
    return {
        v: 2, activeBook: '', books: {}, chopped: {},
        today: { day: dayNumber(), count: 0 },
        // 单词书界面偏好（吉祥物位置 / 卡片配色）：复用既有 key 的对象内字段，
        // 不新增 storage key，保证体验版更新后用户数据不丢。
        ui: { theme: 'sky', pet: null }
    };
}

// examData 里的极小壳走这里（无 docHits 时不影响 ready，真正数据由 injectAll 注入）。
function injectShared(data) {
    if (!data || !data.docHits) return 0;
    shared = {
        levels: data.levels || meta.levels || [],
        books: data.books || (shared && shared.books) || {},
        docHits: data.docHits
    };
    return data.docHits.length;
}

// 3 个分片并发注入：主分片带 books / docHits，每片自带去重例句池，
// 词卡里的 ex.k / ex.c / ex.y 是池下标，在这里还原成例句对象。
function injectAll(parts) {
    var cards = {}, main = null;
    (parts || []).forEach(function (p) {
        if (!p) return;
        if (p.books && p.docHits) main = p;
        var pool = p.pool || [];
        Object.keys(p.cards || {}).forEach(function (w) {
            var c = p.cards[w], ex = c.ex || {};
            function pick(g) { return (ex[g] || []).map(function (i) { return pool[i]; }); }
            cards[w] = {
                mean: c.mean, ph: c.ph, wfs: c.wfs || [], forms: c.forms, h: c.h,
                ex: { k: pick('k'), c: pick('c'), y: pick('y') }
            };
        });
    });
    if (!main) throw new Error('词书主分片缺失');
    allCards = cards;
    shared = {
        levels: main.levels || meta.levels || [],
        books: main.books || {},
        docHits: main.docHits
    };
    return Object.keys(cards).length;
}

// 例句严格按「当前词书对应的考试类型」选取，绝不跨书串用：
//   考研书 → 考研英语一真题；四级书 → CET-4 真题；六级书 → 暂无真题语料。
//   对应真题里没出现过的词，只能显示有道双语例句；真题不足 2 条时用有道补足。
function examplesOf(bookId, word, limit) {
    var c = allCards[word];
    if (!c || !c.ex) return [];
    var real = bookId === 'kaoyan' ? c.ex.k : (bookId === 'cet4' ? c.ex.c : []);
    var out = real.concat(c.ex.y);
    var picked = [];
    for (var i = 0; i < out.length && picked.length < (limit || 2); i++) {
        if (out[i] && out[i].s) picked.push(out[i]);
    }
    return picked;
}

function cardCount() { return Object.keys(allCards).length; }
function ready() { return !!shared; }
function bookLoaded(id) { return !!(shared && shared.books && shared.books[id]); }
function catalog() { return meta.books || []; }
function levelDefs() { return (shared && shared.levels) || meta.levels || []; }

function bookById(id) {
    var list = catalog();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
}

function bookWords(id, level) {
    var b = shared && shared.books ? shared.books[id] : null;
    if (!b) return [];
    var words = b.words || [];
    if (!level || level === 'all') return words;
    var out = [], defs = levelDefs(), lv = b.lv || '';
    for (var i = 0; i < words.length; i++) {
        var d = defs[lv.charCodeAt(i) - 48];
        if (d && d.id === level) out.push(words[i]);
    }
    return out;
}

function card(word) { return allCards[word] || null; }

function levelOf(bookId, word) {
    var b = shared && shared.books ? shared.books[bookId] : null;
    if (!b) return '';
    var i = (b.words || []).indexOf(word);
    if (i < 0) return '';
    var d = levelDefs()[(b.lv || '').charCodeAt(i) - 48];
    return d ? d.id : '';
}

// 同一词在不同书里的真题命中次数不同；六级无语料恒 0。
function hitsOf(bookId, c) {
    if (!c || !c.h) return 0;
    if (bookId === 'kaoyan') return c.h.k || 0;
    if (bookId === 'cet4') return c.h.c || 0;
    return 0;
}

// 书架统计也能在主包元数据上直接算：构建期已把每档数量写进 meta.books[].levels。
function levelStatOf(bookId) {
    var b = bookById(bookId);
    return (b && b.levels) || {};
}

function readProgress() {
    try {
        var v = wx.getStorageSync(KEY);
        if (!v || typeof v !== 'object') return defaults();
        var d = defaults();
        d.activeBook = typeof v.activeBook === 'string' ? v.activeBook : '';
        d.books = (v.books && typeof v.books === 'object') ? v.books : {};
        d.chopped = (v.chopped && typeof v.chopped === 'object') ? v.chopped : {};
        if (v.today && typeof v.today === 'object') {
            d.today = { day: v.today.day || dayNumber(), count: v.today.count || 0 };
        }
        if (v.ui && typeof v.ui === 'object') {
            d.ui = {
                theme: typeof v.ui.theme === 'string' ? v.ui.theme : 'sky',
                pet: v.ui.pet && typeof v.ui.pet === 'object' ? v.ui.pet : null
            };
        }
        if (d.today.day !== dayNumber()) d.today = { day: dayNumber(), count: 0 };
        return d;
    } catch (e) {
        return defaults();
    }
}

function writeProgress(p) {
    try { wx.setStorageSync(KEY, p); return true; } catch (e) { return false; }
}

// 单词书界面偏好：吉祥物位置与卡片配色。复用既有 KEY 的对象内字段，
// 不新增任何 storage key、不调用任何清理接口，旧版数据读出来后自动补默认值。
function uiState() {
    return readProgress().ui;
}

function saveUi(patch) {
    var p = readProgress();
    var ui = p.ui || { theme: 'sky', pet: null };
    if (patch && typeof patch === 'object') {
        Object.keys(patch).forEach(function (k) { ui[k] = patch[k]; });
    }
    p.ui = ui;
    writeProgress(p);
    return ui;
}

function choppedSet(p) {
    return (p || readProgress()).chopped || {};
}

// 斩：永久移出待学列表；可恢复。不改变任何旧字段，只写 chopped。
function chop(word) {
    var p = readProgress();
    if (!word) return p;
    p.chopped[word] = Date.now();
    writeProgress(p);
    return p;
}

function restore(word) {
    var p = readProgress();
    if (word && p.chopped[word]) delete p.chopped[word];
    writeProgress(p);
    return p;
}

function choppedList(p) {
    var c = choppedSet(p), out = [];
    Object.keys(c).forEach(function (w) {
        var d = card(w);
        out.push({ w: w, mean: d ? d.mean : '', at: c[w] });
    });
    out.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    return out;
}

function grade(bookId, word, level) {
    var p = readProgress();
    var day = dayNumber();
    if (!p.books[bookId] || typeof p.books[bookId] !== 'object') {
        p.books[bookId] = { learned: {}, lastDay: 0, streak: 0, days: 0 };
    }
    var b = p.books[bookId];
    if (!b.learned || typeof b.learned !== 'object') b.learned = {};
    if (level === 'known' || level === 'fuzzy') b.learned[word] = Date.now();
    p.today.count = (p.today.count || 0) + 1;
    if (b.lastDay !== day) {
        b.streak = (b.lastDay === day - 1) ? (b.streak || 0) + 1 : 1;
        b.days = (b.days || 0) + 1;
        b.lastDay = day;
    }
    p.activeBook = bookId;
    writeProgress(p);
    return p;
}

function statOf(bookId, p) {
    var prog = p || readProgress();
    var m = bookById(bookId);
    var words = bookWords(bookId);
    var b = prog.books[bookId] || {};
    var learned = b.learned || {};
    var chopped = choppedSet(prog);
    var total = words.length;
    var choppedInBook = 0;
    var n = 0;
    if (total) {
        for (var i = 0; i < total; i++) {
            if (chopped[words[i]]) { choppedInBook++; continue; }
            if (learned[words[i]]) n++;
        }
        total -= choppedInBook;
    } else {
        // 书包尚未注入：用主包元数据的总词数，已学会数直接取该书 learned 表。
        total = m ? (m.count || 0) : 0;
        Object.keys(learned).forEach(function (w) { if (!chopped[w]) n++; });
    }
    return {
        learned: n,
        total: total,
        chopped: choppedInBook,
        percent: total ? Math.round(n * 100 / total) : 0,
        streak: b.streak || 0,
        days: b.days || 0,
        done: total > 0 && n >= total
    };
}

// 下一张卡：优先跳过已学会 / 已斩，可按 8 档筛选，保持书内顺序。
// 一轮过完后自动从头接着过（复习轮，可无限循环），只有「该档全被斩掉」才返回空。
function nextWord(bookId, p, afterWord, level) {
    var prog = p || readProgress();
    var words = bookWords(bookId, level);
    if (!words.length) return '';
    var b = prog.books[bookId] || {};
    var learned = b.learned || {};
    var chopped = choppedSet(prog);
    var start = 0;
    if (afterWord) {
        var at = words.indexOf(afterWord);
        if (at >= 0) start = at + 1;
    }
    // 第一轮：只挑没学会、没被斩的词。
    for (var i = 0; i < words.length; i++) {
        var idx = (start + i) % words.length;
        if (!learned[words[idx]] && !chopped[words[idx]] && card(words[idx])) return words[idx];
    }
    // 复习轮：已学会的词也照常再过一遍，仍不回头捡斩掉的词。
    for (var j = 0; j < words.length; j++) {
        var ix = (start + j) % words.length;
        if (!chopped[words[ix]] && card(words[ix])) return words[ix];
    }
    return '';
}

// 手动翻词：在当前筛选词表里按位置前后移动一格，只看相邻词（不受已学状态影响），
// 因此可以回看学过的词；首尾循环，跳过斩词与无卡词。评分按钮仍走 nextWord()。
function stepWord(bookId, p, currentWord, delta, level) {
    var prog = p || readProgress();
    var words = bookWords(bookId, level);
    if (!words.length) return '';
    var chopped = choppedSet(prog);
    var at = words.indexOf(currentWord);
    if (at < 0) at = delta > 0 ? -1 : 0;
    var dir = delta > 0 ? 1 : -1;
    for (var i = 1; i <= words.length; i++) {
        var idx = ((at + dir * i) % words.length + words.length) % words.length;
        if (!chopped[words[idx]] && card(words[idx])) return words[idx];
    }
    return '';
}

function learnedSet(p) {
    var prog = p || readProgress();
    var set = {};
    Object.keys(prog.books || {}).forEach(function (id) {
        var b = prog.books[id] || {};
        Object.keys(b.learned || {}).forEach(function (w) { set[w] = true; });
    });
    return set;
}

// 快速复习：单词书已学会词 + 原有生词本到期词；两者都排除已斩词，只读不写回。
function quickList(p, limit) {
    var prog = p || readProgress();
    var chopped = choppedSet(prog);
    var out = [], seen = {};
    Object.keys(prog.books || {}).forEach(function (bookId) {
        var b = prog.books[bookId] || {};
        var metaBook = bookById(bookId);
        Object.keys(b.learned || {}).forEach(function (w) {
            if (seen[w] || chopped[w]) return;
            seen[w] = true;
            var c = card(w);
            if (!c) return;
            var at = typeof b.learned[w] === 'number' ? b.learned[w] : 0;
            out.push({
                key: 'wb-' + w, w: w, ph: c.ph, mean: c.mean,
                from: metaBook ? metaBook.name : '单词书',
                fromType: 'wordbook', at: at,
                due: at ? Math.max(0, Math.floor((Date.now() - at) / 86400000)) + ' 天前学的' : '已学会'
            });
        });
    });
    out.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    var fromBooks = out.slice(0, 20);

    var fromNotebook = [];
    try {
        var store = require('./store.js');
        store.getReviewQueue(14).forEach(function (it) {
            if (!it || !it.word || seen[it.word] || chopped[it.word]) return;
            seen[it.word] = true;
            fromNotebook.push({
                key: 'nb-' + it.word, w: it.word,
                ph: it.phonetic || '', mean: it.meaning || '当时未记录释义',
                from: '我的生词本', fromType: 'notebook',
                at: it.dueAt || 0,
                due: store.nextReviewText(it.dueAt || Date.now())
            });
        });
    } catch (e) { /* 生词本不可用时快速复习仍可用词书部分 */ }

    var list = fromBooks.concat(fromNotebook).slice(0, limit || 30);
    return { list: list, wordbookCount: fromBooks.length, notebookCount: fromNotebook.length };
}

// 针对性复习：命中集合 = 已学会 - 已斩。斩掉的词不参与文章频次统计。
function recommend(p, limit) {
    if (!shared || !shared.docHits) return [];
    var set = learnedSet(p), chopped = choppedSet(p);
    Object.keys(chopped).forEach(function (w) { delete set[w]; });
    var out = [];
    shared.docHits.forEach(function (d) {
        var hits = [];
        for (var i = 0; i < d.lemmas.length; i++) {
            if (set[d.lemmas[i]]) hits.push(d.lemmas[i]);
        }
        if (!hits.length) return;
        out.push({
            id: d.id, kind: d.kind, source: d.source, badge: d.badge,
            title: d.title, titleZh: d.titleZh, topic: d.topic, color: d.color,
            count: hits.length, words: hits.slice(0, 8)
        });
    });
    out.sort(function (a, b) { return b.count - a.count || a.id.localeCompare(b.id); });
    return out.slice(0, limit || 12);
}

module.exports = {
    KEY: KEY,
    DAILY_GOAL: DAILY_GOAL,
    dayNumber: dayNumber,
    inject: injectShared,          // 兼容 pack.js 既有调用名（examData 极小壳）
    injectShared: injectShared,
    injectAll: injectAll,
    cardCount: cardCount,
    ready: ready,
    bookLoaded: bookLoaded,
    catalog: catalog,
    levelDefs: levelDefs,
    bookById: bookById,
    bookWords: bookWords,
    levelOf: levelOf,
    hitsOf: hitsOf,
    levelStatOf: levelStatOf,
    card: card,
    examplesOf: examplesOf,
    readProgress: readProgress,
    writeProgress: writeProgress,
    uiState: uiState,
    saveUi: saveUi,
    choppedSet: choppedSet,
    choppedList: choppedList,
    chop: chop,
    restore: restore,
    grade: grade,
    statOf: statOf,
    nextWord: nextWord,
    stepWord: stepWord,
    learnedSet: learnedSet,
    quickList: quickList,
    recommend: recommend
};

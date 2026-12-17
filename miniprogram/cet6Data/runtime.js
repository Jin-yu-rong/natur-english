// 由 cet6-builder/make_runtime.py 从 utils/cet4.js 变换生成，请勿手改。
// 六级专题独立分包运行：独立题库、独立 storage 前缀、独立 AI 提示词。
// 与考研 / 四级物理隔离；做题页通过 pack.ensureCet6() 的 require.async 取本模块。
// 六级真题专题（CET-6）：题库索引、练习进度、错题本、统计推荐与 AI 讲解。
// 与考研 / 四级专题物理隔离：独立题库、独立 storage 前缀、独立 AI 提示词。
// 数据层全部离线可用；AI 讲解/译文走云端并本地缓存，失败自动降级，不阻塞做题。

var bank = require('./cet6-bank.js');

var PROGRESS_KEY = 'cet6_progress_v1';
var WRONG_KEY = 'cet6_wrong_v1';
var DAYS_KEY = 'cet6_days_v1';
var LAST_KEY = 'cet6_last_paper_v1';
var EXPLAIN_PREFIX = 'cet6_explain_v1_';
// v2：2026-11 段落边界按原卷段号重新校准，段落数与分段内容都变了，
// v1 的按段译文会错位，直接换 key 作废，不复用旧缓存。
var TRANSLATE_PREFIX = 'cet6_zh_v2_';
var AI_TIMEOUT = 30000;

var LETTERS = 'ABCD';
var TOPIC_ORDER = ['经济', '传媒', '社会', '人文', '政策', '教育', '科技', '环境', '职场', '心理', '综合'];

function storageGet(key, fallback) {
    try {
        var v = wx.getStorageSync(key);
        return v === '' || v === undefined || v === null ? fallback : v;
    } catch (e) { return fallback; }
}

function storageSet(key, value) {
    try { wx.setStorageSync(key, value); } catch (e) { /* 存储满时静默降级 */ }
}

function pad(n) { return n < 10 ? '0' + n : '' + n; }

function dayKey(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function getPaper(id) {
    for (var i = 0; i < bank.papers.length; i++) {
        if (bank.papers[i].id === id) return bank.papers[i];
    }
    return null;
}

function listPapers(year, topic) {
    var out = [];
    for (var i = 0; i < bank.papers.length; i++) {
        var p = bank.papers[i];
        if (year && p.session !== year) continue;
        if (topic && topic !== '全部' && p.topic !== topic) continue;
        out.push(p);
    }
    return out;
}

function topicList() {
    var seen = {};
    var out = [];
    for (var i = 0; i < bank.papers.length; i++) seen[bank.papers[i].topic] = true;
    for (var j = 0; j < TOPIC_ORDER.length; j++) {
        if (seen[TOPIC_ORDER[j]]) out.push(TOPIC_ORDER[j]);
    }
    return out;
}

function allProgress() { return storageGet(PROGRESS_KEY, {}) || {}; }
function allWrong() { return storageGet(WRONG_KEY, {}) || {}; }

function progressOf(id) {
    var p = allProgress()[id];
    return p || null;
}

function saveProgress(id, data) {
    var all = allProgress();
    all[id] = data;
    storageSet(PROGRESS_KEY, all);
    storageSet(LAST_KEY, id);
    var days = storageGet(DAYS_KEY, {}) || {};
    days[dayKey()] = true;
    storageSet(DAYS_KEY, days);
    return data;
}

function qid(paperId, no) { return paperId + '-q' + no; }

function recordWrong(paperId, no, picked) {
    var all = allWrong();
    var key = qid(paperId, no);
    var item = all[key] || { paperId: paperId, no: no, picked: picked, times: 0, lastAt: 0, cleared: false };
    item.times += 1;
    item.picked = picked;
    item.lastAt = Date.now();
    item.cleared = false;
    all[key] = item;
    storageSet(WRONG_KEY, all);
    return item;
}

function clearWrong(paperId, no) {
    var all = allWrong();
    var key = qid(paperId, no);
    if (!all[key]) return;
    all[key].cleared = true;
    storageSet(WRONG_KEY, all);
}

function wrongList() {
    var all = allWrong();
    var out = [];
    for (var k in all) {
        if (!Object.prototype.hasOwnProperty.call(all, k)) continue;
        var w = all[k];
        if (w.cleared) continue;
        var paper = getPaper(w.paperId);
        var q = null;
        if (paper) {
            for (var i = 0; i < paper.questions.length; i++) {
                if (paper.questions[i].no === w.no) { q = paper.questions[i]; break; }
            }
        }
        if (!paper || !q) continue;
        out.push({
            key: k, paperId: w.paperId, no: w.no, paperTitle: paper.titleZh,
            stem: q.stem, options: q.options, answer: q.answer,
            picked: w.picked, times: w.times, lastAt: w.lastAt
        });
    }
    out.sort(function (a, b) { return b.times - a.times || b.lastAt - a.lastAt; });
    return out;
}

function stats() {
    var progress = allProgress();
    var wrong = allWrong();
    var done = 0, totalQuestions = 0, correct = 0, seconds = 0;
    var byYear = {}, byTopic = {};
    for (var id in progress) {
        if (!Object.prototype.hasOwnProperty.call(progress, id)) continue;
        var p = progress[id];
        if (!p || !p.finished) continue;
        var paper = getPaper(id);
        done += 1;
        totalQuestions += p.total || 0;
        correct += p.correct || 0;
        seconds += p.seconds || 0;
        var y = paper ? paper.session : '';
        var t = paper ? paper.topic : '综合';
        if (!byYear[y]) byYear[y] = { right: 0, total: 0 };
        byYear[y].right += p.correct || 0;
        byYear[y].total += p.total || 0;
        if (!byTopic[t]) byTopic[t] = { right: 0, total: 0 };
        byTopic[t].right += p.correct || 0;
        byTopic[t].total += p.total || 0;
    }
    var weak = null, worst = 2;
    for (var topic in byTopic) {
        if (!Object.prototype.hasOwnProperty.call(byTopic, topic)) continue;
        var b = byTopic[topic];
        if (b.total >= 5 && b.right / b.total < worst) { worst = b.right / b.total; weak = topic; }
    }
    var openWrong = 0;
    for (var k in wrong) {
        if (Object.prototype.hasOwnProperty.call(wrong, k) && !wrong[k].cleared) openWrong += 1;
    }
    var days = storageGet(DAYS_KEY, {}) || {};
    var streak = 0;
    var cursor = Date.now();
    if (!days[dayKey(cursor)]) cursor -= 86400000;
    while (days[dayKey(cursor)] && streak < 366) {
        streak += 1;
        cursor -= 86400000;
    }
    return {
        papers: bank.papers.length,
        years: bank.years.length,
        questions: bank.papers.length * 5,
        done: done,
        answered: totalQuestions,
        correct: correct,
        accuracy: totalQuestions ? Math.round(correct * 100 / totalQuestions) : 0,
        seconds: seconds,
        openWrong: openWrong,
        streak: streak,
        byYear: byYear,
        byTopic: byTopic,
        weakTopic: weak
    };
}

// 智能推荐：优先错题重练 → 继续未完成 → 最新未练年份。
function recommend() {
    var wrong = wrongList();
    if (wrong.length >= 2) {
        var paper = getPaper(wrong[0].paperId);
        return {
            type: 'wrong', paper: paper,
            title: '先清掉错题',
            desc: '还有 ' + wrong.length + ' 道错题没掌握，重做 ' + paper.titleZh + ' 效果最好',
            button: '去错题重练'
        };
    }
    var progress = allProgress();
    for (var id in progress) {
        if (!Object.prototype.hasOwnProperty.call(progress, id)) continue;
        var p = progress[id];
        if (p && !p.finished && p.answers && Object.keys(p.answers).length) {
            var cont = getPaper(id);
            return {
                type: 'continue', paper: cont,
                title: '继续上次练习',
                desc: cont.titleZh + ' 已做 ' + Object.keys(p.answers).length + ' 题，接着做完',
                button: '继续做题'
            };
        }
    }
    for (var i = 0; i < bank.papers.length; i++) {
        var next = bank.papers[i];
        if (!progress[next.id] || !progress[next.id].finished) {
            return {
                type: 'new', paper: next,
                title: '今日推荐 · ' + next.topic,
                desc: next.titleZh + ' · 约 ' + next.minutes + ' 分钟 · ' + next.wordCount + ' 词',
                button: '开始练习'
            };
        }
    }
    return null;
}

function lastPaperId() {
    return storageGet(LAST_KEY, '') || '';
}

// ---------- 云端 AI 增强：逐题讲解 / 全文译文 ----------

function parseJsonObject(text) {
    var s = String(text || '').trim();
    var first = s.indexOf('{');
    var last = s.lastIndexOf('}');
    if (first === -1 || last <= first) return null;
    try { return JSON.parse(s.slice(first, last + 1)); } catch (e) { return null; }
}

function collectText(stream) {
    return new Promise(function (resolve, reject) {
        var text = '';
        var iterator;
        try {
            if (typeof Symbol !== 'undefined' && Symbol.asyncIterator && typeof stream[Symbol.asyncIterator] === 'function') {
                iterator = stream[Symbol.asyncIterator]();
            } else {
                iterator = stream;
            }
        } catch (e) { reject(e); return; }
        if (!iterator || typeof iterator.next !== 'function') {
            reject(new Error('流式返回不可消费'));
            return;
        }
        function pump() {
            Promise.resolve(iterator.next()).then(function (r) {
                if (r.done) { resolve(text); return; }
                var chunk = r.value || {};
                var choice = chunk.choices && chunk.choices[0];
                var delta = choice && choice.delta;
                if (delta && delta.content) text += delta.content;
                pump();
            }).catch(reject);
        }
        pump();
    });
}

function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
        var settled = false;
        var timer = setTimeout(function () {
            if (settled) return;
            settled = true;
            reject(new Error('AI 讲解超时'));
        }, ms);
        Promise.resolve(promise).then(function (v) {
            if (settled) return;
            settled = true; clearTimeout(timer); resolve(v);
        }, function (e) {
            if (settled) return;
            settled = true; clearTimeout(timer); reject(e);
        });
    });
}

// 译文按段分组并行请求，模型列表只需取一次；并发时共享同一个 in-flight promise。
var modelPromise = null;

function getModelId(cloud) {
    if (modelPromise) return modelPromise;
    modelPromise = Promise.resolve(cloud.llm.models.list()).then(function (r) {
        var models = Array.isArray(r) ? r : (r && r.data) || [];
        for (var i = 0; i < models.length; i++) {
            if (models[i].disabled !== true && models[i].enabled !== false && models[i].id) {
                return models[i].id;
            }
        }
        throw new Error('暂无可用模型');
    }).catch(function (e) {
        modelPromise = null; // 失败后允许下次重试
        throw e;
    });
    return modelPromise;
}

function askAI(system, user) {
    var cloud;
    try { cloud = require('../utils/cloud.js').cloud; } catch (e) { return Promise.reject(e); }
    return getModelId(cloud).then(function (modelId) {
        return withTimeout(collectText(cloud.llm.chat.completions.create({
            model: modelId,
            messages: [
                { role: 'system', content: system },
                { role: 'user', content: user }
            ],
            stream: true,
            temperature: 0.3
        })), AI_TIMEOUT);
    });
}

var EXPLAIN_SYSTEM = [
    'You are an experienced teacher for the reading section of China\'s College English Test Band 4 (CET-6).',
    'The user gives a passage, one multiple-choice question, four options and the OFFICIAL correct answer.',
    'Explain in natural Simplified Chinese, concise and exam-oriented:',
    'why = why the correct option is right, citing the decisive original phrase;',
    'traps = one short reason for each of the three wrong options;',
    'evidence = the original English phrase that decides the answer (quote it exactly);',
    'tip = the exam technique or common trap for this question type.',
    'Never contradict the given official answer. Each field at most 90 Chinese characters.',
    'Reply with STRICT JSON only: {"why":"...","traps":"...","evidence":"...","tip":"..."}'
].join(' ');

var TRANSLATE_SYSTEM = [
    'You are a careful literary translator for Chinese CET-6 candidates.',
    'The user gives a few numbered English paragraphs from one reading passage.',
    'Translate EACH given paragraph into accurate, natural Simplified Chinese, keeping the numbers exactly.',
    'Output ONLY the keys you were given; never add keys for other paragraphs.',
    'Do not summarise, do not add commentary, do not omit sentences.',
    'Reply with STRICT JSON only: {"1":"中文译文","2":"中文译文",...}'
].join(' ');

// 全文译文分组策略：一次只让模型翻 3 段，输出短、首屏快；最多 3 组并行。
var TRANSLATE_GROUP = 3;
var TRANSLATE_CONCURRENCY = 3;

function explain(paper, question) {
    var key = EXPLAIN_PREFIX + paper.id + '_' + question.no;
    var cached = storageGet(key, null);
    if (cached) return Promise.resolve({ data: cached, cached: true });
    var payload = {
        title: paper.titleZh,
        passage: paper.paragraphs.map(function (p) { return p.en; }).join('\n'),
        question: question.no + '. ' + question.stem,
        options: {
            A: question.options[0], B: question.options[1],
            C: question.options[2], D: question.options[3]
        },
        official_answer: question.answer
    };
    return askAI(EXPLAIN_SYSTEM, JSON.stringify(payload)).then(function (text) {
        var obj = parseJsonObject(text);
        if (!obj || !obj.why) throw new Error('AI 讲解格式异常');
        var data = {
            why: String(obj.why || '').slice(0, 200),
            traps: String(obj.traps || '').slice(0, 240),
            evidence: String(obj.evidence || '').slice(0, 160),
            tip: String(obj.tip || '').slice(0, 160)
        };
        storageSet(key, data);
        return { data: data, cached: false };
    });
}

function blankList(n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push('');
    return out;
}

function complete(list) {
    for (var i = 0; i < list.length; i++) if (!list[i]) return false;
    return true;
}

// 同步读取已缓存的整篇译文，供页面 onLoad 预热，二次打开可零等待显示。
function cachedTranslation(paperId, total) {
    var key = TRANSLATE_PREFIX + paperId;
    var v = storageGet(key, null);
    if (!Array.isArray(v) || !v.length || !complete(v)) return null;
    // 段落划分改版后旧缓存长度不匹配，直接丢弃，避免译文错位到别的段落。
    if (total && v.length !== total) {
        try { wx.removeStorageSync(key); } catch (e) { /* 忽略 */ }
        return null;
    }
    return v;
}

// 全文译文：按 3 段一组并行生成，每组完成立刻 onProgress(partial, done, total)，
// 页面可以边生成边显示，不必等整篇返回。只有完整结果才写入缓存，缺段可单独重试。
// options = { base: 已有的部分译文数组, only: 只重跑这些段下标 }
function translate(paper, onProgress, options) {
    var opts = options || {};
    var key = TRANSLATE_PREFIX + paper.id;
    var total = paper.paragraphs.length;
    var result = (opts.base && opts.base.length === total) ? opts.base.slice() : blankList(total);

    var cached = cachedTranslation(paper.id, total);
    if (cached && !opts.only) {
        return Promise.resolve({ data: cached, cached: true, missing: [] });
    }

    var targets = [];
    var i;
    if (opts.only && opts.only.length) {
        for (i = 0; i < opts.only.length; i++) {
            var k = Number(opts.only[i]);
            if (k >= 0 && k < total && !result[k]) targets.push(k);
        }
    } else {
        for (i = 0; i < total; i++) if (!result[i]) targets.push(i);
    }
    if (!targets.length) {
        if (complete(result)) storageSet(key, result);
        return Promise.resolve({ data: result, cached: true, missing: [] });
    }

    var groups = [];
    for (i = 0; i < targets.length; i += TRANSLATE_GROUP) {
        var slice = targets.slice(i, i + TRANSLATE_GROUP);
        var numbered = {};
        for (var j = 0; j < slice.length; j++) {
            numbered[String(slice[j] + 1)] = paper.paragraphs[slice[j]].en;
        }
        groups.push({ indices: slice, payload: JSON.stringify(numbered) });
    }

    // 已有段落（缓存续译/重试）也算进度，避免进度条从 0 跳。
    var doneCount = total - targets.length;
    function emit() {
        if (typeof onProgress === 'function') onProgress(result.slice(), doneCount, total);
    }

    function runGroup(g) {
        return askAI(TRANSLATE_SYSTEM, g.payload).then(function (text) {
            var obj = parseJsonObject(text);
            if (!obj) throw new Error('译文格式异常');
            for (var n = 0; n < g.indices.length; n++) {
                var idx = g.indices[n];
                result[idx] = String(obj[String(idx + 1)] || '').slice(0, 600);
            }
        }).catch(function () {
            // 单组失败不影响其它组：这几段留空，页面提示可重试。
        }).then(function () {
            doneCount += g.indices.length;
            if (doneCount > total) doneCount = total;
            emit();
        });
    }

    var cursor = 0;
    function pump() {
        if (cursor >= groups.length) return Promise.resolve();
        return runGroup(groups[cursor++]).then(pump);
    }

    var workers = [];
    var concurrency = Math.min(TRANSLATE_CONCURRENCY, groups.length);
    for (var c = 0; c < concurrency; c++) workers.push(pump());

    return Promise.all(workers).then(function () {
        var missing = [];
        for (i = 0; i < total; i++) if (!result[i]) missing.push(i);
        if (!missing.length) storageSet(key, result);
        return { data: result, cached: false, missing: missing };
    });
}

function offlineExplain(question) {
    return {
        why: '正确答案是 ' + question.answer + '。回到原文找题干关键词的定位句，比对选项与原文的同义改写。',
        traps: '干扰项常见套路：偷换概念、扩大范围、无中生有、把别人的观点安到作者身上。',
        evidence: '',
        tip: '先定位再比对，不要凭印象选；含 always / only / never 的绝对化表述要格外警惕。',
        offline: true
    };
}

module.exports = {
    bankId: 'cet6',
    sessions: bank.sessions,
    papers: bank.papers,
    years: bank.years,
    LETTERS: LETTERS,
    getPaper: getPaper,
    listPapers: listPapers,
    topicList: topicList,
    progressOf: progressOf,
    saveProgress: saveProgress,
    recordWrong: recordWrong,
    clearWrong: clearWrong,
    wrongList: wrongList,
    stats: stats,
    recommend: recommend,
    lastPaperId: lastPaperId,
    explain: explain,
    translate: translate,
    cachedTranslation: cachedTranslation,
    offlineExplain: offlineExplain
};

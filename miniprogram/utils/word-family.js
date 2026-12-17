// 词族查询统一入口（主包）。
// 真值来自构建期固化的 word-family-data.js：spaCy 官方 lemma 表 + lemminflect
// 交叉校验，只合并屈折变化（run/ran/running），不合并派生（nation/national）。
//
// 两条查询路径，结果由 word-family-builder/verify_index.py 保证一致：
//   1) 分包 wordIndex/query.js：倒排索引，O(1) 查表，不扫全文（大数据量首选）
//   2) 分包未就绪时降级：主包词形表 + 全文 token 扫描，离线可用、结果等价
// 未来加四六级 / 雅思托福板块只需加语料源重跑构建链，本文件无需改动。
var data = require('./word-family-data.js');

// 必须与 word-family-builder/build_index.py 的 TOKEN_RE 逐字一致。
var TOKEN_RE = /[A-Za-z]+(?:['\u2019\-][A-Za-z]+)*/g;

var surfaceToLemma = {};
var families = {};

(function init() {
    var pairs = data.m ? data.m.split('|') : [];
    for (var i = 0; i < pairs.length; i++) {
        var p = pairs[i];
        if (!p) continue;
        var k = p.indexOf('>');
        if (k < 0) continue;
        var s = p.slice(0, k);
        var l = p.slice(k + 1);
        surfaceToLemma[s] = l;
        if (!families[l]) families[l] = [];
        families[l].push(s);
    }
    // 原形本身可能没出现在稀疏映射里（surface == lemma），补回词族。
    for (var lemma in families) {
        if (families[lemma].indexOf(lemma) === -1) families[lemma].push(lemma);
    }
})();

function lemmaOf(word) {
    var w = String(word || '').trim().toLowerCase();
    return surfaceToLemma[w] || w;
}

function familyOf(word) {
    var l = lemmaOf(word);
    return families[l] || [l];
}

function builtinStats() {
    return { documents: data.d || 0, daily: data.daily || 0, sources: data.sources || [] };
}

// ---------- 降级路径：主包词形表 + 全文扫描 ----------
function fallbackDocs() {
    var articleUtil = require('./article.js');
    var bank = require('../data/exam-bank.js');
    // 构建期产物：主包内无原文来源的板块（云端每日新篇、未来四六级 / 雅思托福）。
    // 与分包 postings.js 的 docs 同源，由 verify_runtime.js 逐项复算。
    var extra = require('./word-family-fallback-docs.js');
    var docs = [];
    var i, p;
    for (i = 0; i < articleUtil.articles.length; i++) {
        var a = articleUtil.articles[i];
        // 云端文章在首页同步后会被 registerRemoteArticles 动态并入 articles，
        // 这里必须跳过，否则会和下面构建期注入的同 id 文档重复计数。
        if (articleUtil.isRemote(a)) continue;
        var paras = [];
        for (p = 0; p < a.paragraphs.length; p++) {
            paras.push({ en: a.paragraphs[p].en, roman: '' });
        }
        docs.push({
            id: a.id, kind: 'daily', source: 'daily',
            badge: '每日文章 · ' + a.topic,
            title: a.title, titleZh: a.titleZh, topic: a.topic, color: a.color,
            paragraphs: paras
        });
    }
    for (i = 0; i < extra.length; i++) {
        var e = extra[i];
        var eparas = [];
        for (p = 0; p < e.paras.length; p++) {
            eparas.push({ en: e.paras[p].en, roman: e.paras[p].roman || '' });
        }
        docs.push({
            id: e.id, kind: e.kind, source: e.source, badge: e.badge,
            title: e.title, titleZh: e.titleZh, topic: e.topic, color: e.color,
            paragraphs: eparas
        });
    }
    var papers = bank.papers || [];
    for (i = 0; i < papers.length; i++) {
        var paper = papers[i];
        var pparas = [];
        for (p = 0; p < paper.paragraphs.length; p++) {
            pparas.push({ en: paper.paragraphs[p].en,
                roman: paper.paragraphs[p].roman || '' });
        }
        docs.push({
            id: paper.id, kind: 'exam', source: 'kaoyan',
            badge: paper.year + ' 真题 · ' + paper.title,
            title: paper.year + ' 年 · ' + paper.title + ' · ' + paper.topic,
            titleZh: paper.titleZh || (paper.year + ' 年真题'),
            topic: paper.topic, color: paper.color || '#5B62CE',
            paragraphs: pparas
        });
    }
    return docs;
}

function makeSnippet(en, start, len, paraIndex, roman) {
    var left = en.lastIndexOf('. ', start);
    var s = left === -1 ? 0 : left + 2;
    var right = en.indexOf('. ', start + len);
    var e = right === -1 ? en.length : right + 1;
    var before = en.slice(s, start);
    var after = en.slice(start + len, e);
    if (before.length > 68) before = '…' + before.slice(-68);
    if (after.length > 68) after = after.slice(0, 68) + '…';
    return {
        prefix: before.trim(),
        hit: en.substr(start, len),
        suffix: after.trim(),
        paragraphIndex: paraIndex,
        roman: roman || ''
    };
}

function packResult(doc, count, snippets, firstRoman) {
    return {
        id: doc.id,
        kind: doc.kind,
        source: doc.source || '',
        badge: doc.badge || '',
        title: doc.title,
        titleZh: doc.titleZh,
        topic: doc.topic,
        color: doc.color,
        count: count,
        snippets: snippets,
        paraRoman: firstRoman || ''
    };
}

function scanFallback(word) {
    var target = lemmaOf(word);
    var docs = fallbackDocs();
    var results = [];
    for (var d = 0; d < docs.length; d++) {
        var doc = docs[d];
        var count = 0, snippets = [], firstRoman = '';
        for (var p = 0; p < doc.paragraphs.length; p++) {
            var en = doc.paragraphs[p].en;
            var roman = doc.paragraphs[p].roman || '';
            var m;
            TOKEN_RE.lastIndex = 0;
            while ((m = TOKEN_RE.exec(en)) !== null) {
                if (lemmaOf(m[0].toLowerCase()) !== target) continue;
                count += 1;
                if (!firstRoman) firstRoman = roman;
                if (snippets.length < 2) {
                    snippets.push(makeSnippet(en, m.index, m[0].length, p, roman));
                }
            }
        }
        if (count > 0) results.push(packResult(doc, count, snippets, firstRoman));
    }
    results.sort(function (x, y) {
        if (y.count !== x.count) return y.count - x.count;
        return x.id < y.id ? -1 : (x.id > y.id ? 1 : 0);
    });
    return results;
}

// ---------- 分包索引：异步加载，失败静默降级 ----------
var STATE_IDLE = 0, STATE_LOADING = 1, STATE_OK = 2, STATE_FAIL = 3;
var state = STATE_IDLE;
var indexModule = null;
var waiters = [];

function ensureIndex(done) {
    if (state === STATE_OK) { done(indexModule); return; }
    if (state === STATE_FAIL) { done(null); return; }
    waiters.push(done);
    if (state === STATE_LOADING) return;
    state = STATE_LOADING;

    var settled = false;
    function finish(mod) {
        if (settled) return;
        settled = true;
        indexModule = mod || null;
        state = mod ? STATE_OK : STATE_FAIL;
        var list = waiters;
        waiters = [];
        for (var i = 0; i < list.length; i++) list[i](indexModule);
    }

    try {
        // 微信「分包异步化」：主包异步引用分包 JS；不支持时会抛错，走 catch 降级。
        require('../wordIndex/query.js', function (mod) { finish(mod); },
            function () { finish(null); });
    } catch (e) {
        finish(null);
    }
    // 低版本基础库可能既不回调也不抛错，超时后直接降级。
    setTimeout(function () { finish(null); }, 2000);
}

/**
 * 查询一个单词的词族命中文章。
 * @param {string} word 用户输入的词（任意变形都可以，如 ran / running / buy）
 * @param {function} done (results, mode) mode = 'index' | 'fallback'
 */
function search(word, done) {
    var raw = String(word || '').trim().toLowerCase();
    if (!raw || raw.length < 2) { done([], 'index'); return; }
    var lemma = lemmaOf(raw);
    ensureIndex(function (mod) {
        if (mod && typeof mod.search === 'function') {
            try {
                done(mod.search(raw, lemma) || [], 'index');
                return;
            } catch (e) {
                // 索引本身异常也不该让搜索失效，继续降级
            }
        }
        done(scanFallback(raw), 'fallback');
    });
}

module.exports = {
    lemmaOf: lemmaOf,
    familyOf: familyOf,
    builtinStats: builtinStats,
    search: search,
    TOKEN_RE: TOKEN_RE,
    // L1 词面发现复用的同一份语料视图（83 篇 / 485 段，与降级路径同源）。
    // 只暴露文档数组，不暴露任何 L0 命中位置或排序逻辑。
    corpusDocs: fallbackDocs,
    // 仅供 word-family-builder/verify_runtime.js 做两条路径一致性复算。
    _scanFallback: scanFallback
};

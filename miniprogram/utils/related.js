// L1 词面发现（本地、离线、零云端、零大模型）。
//
// 与 L0「词族命中」严格分离：
//   - L0 由 utils/word-family.js 的构建期倒排索引负责，结果集 / 排序 / 命中次数
//     是确定性事实，本模块绝不读取、改写或补充它。
//   - 本模块只回答「哪些段落在词面上相关」，结果一律标注「非词族命中」。
//     同一篇同时出现在两栏是允许的，但两栏物理隔离、各自标注来源。
//
// 三种可字面复算的发现方式（标签只描述字符串事实，不做语言学判断）：
//   1) 短语匹配：多词查询在段落中逐词连续出现
//   2) 拼写接近：编辑距离 <= 1（长词 <= 2），如 enviroment / environment
//   3) 同前缀词：查询词是命中词的前缀，如 nation / national
// 学习软件不能把「拼写接近」「同前缀」断言成拼错或派生词，页面只展示命中的
// 原始词面，由使用者自行判断；这三栏结果都不计入 L0 的词族命中统计。
// 与查询词同 lemma 的词直接排除，避免把 L0 命中重复搬到这里。
var wordFamily = require('./word-family.js');

var TOKEN_RE = /[A-Za-z]+(?:['\u2019\-][A-Za-z]+)*/g;
var PLAIN_RE = /^[a-z]+$/;

var R_PHRASE = '短语匹配';
var R_FUZZY = '拼写接近';
var R_PREFIX = '同前缀词';

// 虚词不参与模糊匹配，否则短查询会刷出大量无意义结果。
var STOP = {
    the: 1, and: 1, but: 1, for: 1, with: 1, that: 1, this: 1, these: 1, those: 1,
    from: 1, into: 1, have: 1, has: 1, had: 1, are: 1, was: 1, were: 1, been: 1,
    not: 1, you: 1, your: 1, our: 1, their: 1, its: 1, his: 1, her: 1, they: 1,
    them: 1, then: 1, than: 1, when: 1, where: 1, which: 1, while: 1, what: 1,
    who: 1, how: 1, all: 1, any: 1, some: 1, more: 1, most: 1, very: 1, can: 1,
    will: 1, would: 1, could: 1, should: 1, there: 1, here: 1, about: 1, over: 1,
    also: 1, only: 1, other: 1, such: 1, because: 1, after: 1, before: 1
};

var MAX_PARAGRAPHS = 12;
var MAX_PER_DOC = 2;

var docsCache = null;

function corpus() {
    if (!docsCache) docsCache = wordFamily.corpusDocs();
    return docsCache;
}

function tokensOf(en) {
    var out = [];
    var m;
    TOKEN_RE.lastIndex = 0;
    while ((m = TOKEN_RE.exec(en)) !== null) {
        out.push({ w: m[0].toLowerCase(), s: m.index, e: m.index + m[0].length });
    }
    return out;
}

// 带上限剪枝的编辑距离：超过 max 立即返回 -1，避免全文逐词重算。
function editWithin(a, b, max) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > max) return -1;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
        cur[0] = i;
        var rowMin = cur[0];
        for (j = 1; j <= b.length; j++) {
            var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
            var v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
            cur[j] = v;
            if (v < rowMin) rowMin = v;
        }
        if (rowMin > max) return -1;
        var t = prev; prev = cur; cur = t;
    }
    return prev[b.length] <= max ? prev[b.length] : -1;
}

function snippetOf(en, start, len, pi, roman) {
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
        paragraphIndex: pi,
        roman: roman || ''
    };
}

function scoreOf(reason) {
    return reason === R_PHRASE ? 3 : (reason === R_FUZZY ? 2 : 1);
}

/**
 * 词面发现。同步、纯本地；调用方已做输入防抖。
 * @param {string} raw 用户输入（原始串，可含空格）
 * @param {string} lemma 主包归一后的 lemma，用于排除 L0 同族词
 * @return {Array} 段落级相关结果，最多 12 条
 */
function search(raw, lemma) {
    var q = String(raw || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!q || q.length < 3) return [];
    var qTokens = q.match(/[a-z]+(?:['\-][a-z]+)*/g) || [];
    if (!qTokens.length) return [];
    var isPhrase = qTokens.length > 1;
    var word = qTokens[0];
    var allow = !isPhrase && word.length >= 9 ? 2 :
        (!isPhrase && word.length >= 5 ? 1 : 0);
    // 太短或既不能容错又不能前缀扩展时，词面发现没有可给出的信息。
    if (!isPhrase && allow === 0 && word.length < 4) return [];
    // 全虚词短语没有信息量。
    if (isPhrase) {
        var meaningful = false;
        for (var q0 = 0; q0 < qTokens.length; q0++) {
            if (!STOP[qTokens[q0]]) { meaningful = true; break; }
        }
        if (!meaningful) return [];
    }

    var docs = corpus();
    var found = [];

    for (var d = 0; d < docs.length; d++) {
        var doc = docs[d];
        var docHits = [];
        for (var p = 0; p < doc.paragraphs.length; p++) {
            var en = doc.paragraphs[p].en;
            var roman = doc.paragraphs[p].roman || '';
            var toks = tokensOf(en);
            var hit = null;

            if (isPhrase) {
                for (var i = 0; i + qTokens.length <= toks.length; i++) {
                    var ok = true;
                    for (var j = 0; j < qTokens.length; j++) {
                        if (toks[i + j].w !== qTokens[j]) { ok = false; break; }
                    }
                    if (!ok) continue;
                    var s = toks[i].s;
                    var len = toks[i + qTokens.length - 1].e - s;
                    hit = {
                        reason: R_PHRASE,
                        start: s,
                        len: len,
                        surface: q,
                        snippet: snippetOf(en, s, len, p, roman),
                        roman: roman
                    };
                    break;
                }
            } else {
                for (var k = 0; k < toks.length; k++) {
                    var t = toks[k];
                    if (t.w === word) continue;
                    if (lemma && wordFamily.lemmaOf(t.w) === lemma) continue;
                    if (STOP[t.w] || t.w.length < 4) continue;
                    if (t.w.charAt(0) !== word.charAt(0)) continue;

                    var reason = '';
                    if (allow > 0 && editWithin(word, t.w, allow) >= 1) {
                        reason = R_FUZZY;
                    } else if (word.length >= 4 && PLAIN_RE.test(word) &&
                        PLAIN_RE.test(t.w) && t.w.length > word.length &&
                        t.w.indexOf(word) === 0) {
                        // 只认纯字母且更长的词，排除 nation's 这类所有格写法。
                        reason = R_PREFIX;
                    }
                    if (!reason) continue;
                    var cand = {
                        reason: reason,
                        start: t.s,
                        len: t.e - t.s,
                        surface: t.w,
                        snippet: snippetOf(en, t.s, t.e - t.s, p, roman),
                        roman: roman
                    };
                    if (!hit || scoreOf(reason) > scoreOf(hit.reason)) hit = cand;
                }
            }

            if (!hit) continue;
            docHits.push({
                id: doc.id,
                kind: doc.kind,
                source: doc.source || '',
                badge: doc.badge || '',
                title: doc.title,
                titleZh: doc.titleZh,
                topic: doc.topic,
                color: doc.color,
                paraRoman: hit.roman || roman,
                reason: hit.reason,
                surface: hit.surface,
                // 字符级引用：与规格书 {doc_id, para, start, len, quote} 对齐，
                // 由 verify_related.js 独立回查，防止摘要与原文错位。
                start: hit.start,
                len: hit.len,
                score: scoreOf(hit.reason),
                snippet: hit.snippet,
                layer: 'lexical'
            });
        }
        if (!docHits.length) continue;
        docHits.sort(function (x, y) {
            if (y.score !== x.score) return y.score - x.score;
            return x.snippet.paragraphIndex - y.snippet.paragraphIndex;
        });
        for (var h = 0; h < docHits.length && h < MAX_PER_DOC; h++) {
            found.push(docHits[h]);
        }
    }

    found.sort(function (x, y) {
        if (y.score !== x.score) return y.score - x.score;
        if (x.id !== y.id) return x.id < y.id ? -1 : 1;
        return x.snippet.paragraphIndex - y.snippet.paragraphIndex;
    });

    // 同一篇最多 2 段，总数上限 12，避免刷屏。
    var out = [];
    var used = {};
    for (var n = 0; n < found.length && out.length < MAX_PARAGRAPHS; n++) {
        var r = found[n];
        var c = used[r.id] || 0;
        if (c >= MAX_PER_DOC) continue;
        used[r.id] = c + 1;
        out.push(r);
    }
    return out;
}

module.exports = {
    search: search,
    // 供独立复算门禁使用，不属于运行时 API。
    _corpus: corpus,
    _tokensOf: tokensOf,
    _editWithin: editWithin,
    _reasons: { phrase: R_PHRASE, fuzzy: R_FUZZY, prefix: R_PREFIX }
};

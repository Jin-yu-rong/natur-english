// 分包：词族倒排索引查询。由 word-family-builder/build_index.py 生成数据，
// query.js 只做 O(1) 查表与结果组装，不扫描全文、不联网、不依赖 Python。
// 命中位置是构建期算好的字符级偏移，因此查询结果与构建期真值完全一致。
var data = require('./postings.js');

var lemmaIndex = {};
(function () {
    for (var i = 0; i < data.lemmas.length; i++) {
        lemmaIndex[data.lemmas[i]] = i;
    }
})();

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

function parseItem(item) {
    var parts = item.split('.');
    return {
        di: parseInt(parts[0], 10),
        pi: parseInt(parts[1], 10),
        start: parseInt(parts[2], 10),
        len: parseInt(parts[3], 10)
    };
}

/**
 * @param {string} word  用户输入的原始词（用于展示）
 * @param {string} lemma 由主包 word-family.js 归一后的 lemma
 */
function search(word, lemma) {
    var id = lemmaIndex[lemma];
    if (id === undefined) return [];
    var line = data.postings[id];
    if (!line) return [];

    var groups = {};
    var order = [];
    var items = line.split(',');
    for (var i = 0; i < items.length; i++) {
        if (!items[i]) continue;
        var t = parseItem(items[i]);
        var doc = data.docs[t.di];
        if (!doc) continue;
        var key = String(t.di);
        if (!groups[key]) {
            groups[key] = { doc: doc, count: 0, snippets: [], paraRoman: '' };
            order.push(key);
        }
        var g = groups[key];
        g.count += 1;
        var para = doc.paras[t.pi] || { en: '', roman: '' };
        if (!g.paraRoman) g.paraRoman = para.roman || '';
        if (g.snippets.length < 2) {
            g.snippets.push(makeSnippet(para.en, t.start, t.len, t.pi, para.roman));
        }
    }

    var results = [];
    for (var k = 0; k < order.length; k++) {
        var item = groups[order[k]];
        var d = item.doc;
        results.push({
            id: d.id,
            kind: d.kind,
            source: d.source || '',
            badge: d.badge || '',
            title: d.title,
            titleZh: d.titleZh,
            topic: d.topic,
            color: d.color,
            count: item.count,
            snippets: item.snippets,
            paraRoman: item.paraRoman
        });
    }
    // 与 word-family.js 降级路径、verify_runtime.js 复算口径一致：
    // 命中次数降序，同分按 id 升序，保证任何路径结果顺序确定。
    results.sort(function (x, y) {
        if (y.count !== x.count) return y.count - x.count;
        return x.id < y.id ? -1 : (x.id > y.id ? 1 : 0);
    });
    return results;
}

function stats() {
    return { documents: data.docs.length, lemmas: data.lemmas.length };
}

module.exports = { search: search, stats: stats };

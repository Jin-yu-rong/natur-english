// 真题勾画：整段高亮 + 关键词高亮，按篇持久化。
// 结构：{ paras: { "0": "yellow" }, words: { "0_12": "green" } }
// 段落下标与 token key 与 quiz.js 的 paragraphs 渲染保持一致。
// 段落边界按原卷段号重新校准后旧下标会对不上新段落，故 key 一路升到 v3：
// v1 = 按字数重排时期，v2 = 启发式恢复时期，v3 = 外部真值校准（当前）。

var PREFIX = 'exam_marks_v3_';

var COLORS = [
    { id: 'yellow', name: '重点', hex: '#f7d774' },
    { id: 'green', name: '定位句', hex: '#a8e0b9' },
    { id: 'pink', name: '存疑', hex: '#f6b8cf' }
];

function keyOf(paperId) { return PREFIX + paperId; }

function blank() { return { paras: {}, words: {} }; }

function validColor(c) {
    if (c === 'erase') return true;
    for (var i = 0; i < COLORS.length; i++) if (COLORS[i].id === c) return true;
    return false;
}

function normalize(raw) {
    var out = blank();
    if (raw && typeof raw === 'object') {
        if (raw.paras && typeof raw.paras === 'object') out.paras = raw.paras;
        if (raw.words && typeof raw.words === 'object') out.words = raw.words;
    }
    return out;
}

function get(paperId) {
    try {
        var v = wx.getStorageSync(keyOf(paperId));
        return normalize(v && typeof v === 'object' ? v : null);
    } catch (e) { return blank(); }
}

function save(paperId, marks) {
    try { wx.setStorageSync(keyOf(paperId), marks || blank()); } catch (e) { /* 静默降级 */ }
    return marks;
}

// 同色再点 = 取消；'erase' = 擦除；返回新的颜色值（空串表示已清除）。
// 滑动勾画用 applyWords 走批量写入，避免一次手势对每个单词都读写一遍 storage。
function togglePara(paperId, p, color) {
    if (!validColor(color)) return '';
    var m = get(paperId);
    var k = String(p);
    if (color === 'erase' || m.paras[k] === color) delete m.paras[k];
    else m.paras[k] = color;
    save(paperId, m);
    return m.paras[k] || '';
}

function toggleWord(paperId, tokenKey, color) {
    if (!validColor(color)) return '';
    var m = get(paperId);
    var k = String(tokenKey);
    if (color === 'erase' || m.words[k] === color) delete m.words[k];
    else m.words[k] = color;
    save(paperId, m);
    return m.words[k] || '';
}

// 手指滑动勾画：一次手势里连续命中的一批 token，合并成一次读 + 一次写。
// 滑动语义是「涂色」而不是 toggle，避免划过已有高亮时反被擦掉。
function applyWords(paperId, keys, color) {
    if (!validColor(color)) return get(paperId);
    var m = get(paperId);
    var list = keys || [];
    for (var i = 0; i < list.length; i++) {
        var k = String(list[i]);
        if (color === 'erase') delete m.words[k];
        else m.words[k] = color;
    }
    save(paperId, m);
    return m;
}

function count(marks) {
    var n = 0;
    for (var a in marks.paras) if (Object.prototype.hasOwnProperty.call(marks.paras, a)) n += 1;
    for (var b in marks.words) if (Object.prototype.hasOwnProperty.call(marks.words, b)) n += 1;
    return n;
}

function clear(paperId) {
    var m = blank();
    save(paperId, m);
    return m;
}

module.exports = {
    COLORS: COLORS,
    blank: blank,
    get: get,
    save: save,
    togglePara: togglePara,
    toggleWord: toggleWord,
    applyWords: applyWords,
    count: count,
    clear: clear
};

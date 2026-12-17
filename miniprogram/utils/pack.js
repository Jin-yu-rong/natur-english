// 分包数据预拉取 + 按需注入：解决主包 2MB 上限，同时不让用户等待。
//
// 三层保障：
//   1) app.json 的 preloadRule：进入首页由微信框架后台预下载 examData 分包（network: all）；
//   2) app.onLaunch 立即调用 ensure() 静默预拉取并注入内存，绝不阻塞启动；
//   3) 主包只留「目录索引 + 高频核心词表」，首页/筛选/点高频词在分包就绪前已可用。
//
// 注入必须**原地替换数组内容**：utils/exam.js 与 utils/cet4.js 在 module.exports 里
// 导出的是 bank.papers / bank.years 的数组引用，换引用会让两个专题拿到空列表。
//
// 分包异步化（基础库 2.11.2+）：优先 require.async，旧写法 require(path, cb, errCb) 兜底。
'use strict';

var articleUtil = require('./article.js');
var cet4Bank = require('../data/cet4-bank.js');
var examBank = require('../data/exam-bank.js');
var wordbook = require('./wordbook.js');

var state = 'idle';           // idle | loading | ready | failed
var pending = null;
var info = { cet4Papers: 0, kaoyanPapers: 0, gloss: 0, wordbooks: 0 };

// 大纲全量词卡跨三本书共享一份，切成 4 个分片分包并发拉取：
// 单分包 ≤2MB，且同一词只存一份，避免三本书重复存例句。
var WB_LOADERS = [
    '../wbBook/loader.js',
    '../wbCards2/loader.js',
    '../wbCards3/loader.js',
    '../wbCards4/loader.js'
];
var wbPending = null;

// 微信 preloadRule 单条规则的预下载总量上限 2MB，而四个词书分片合计约 6MB，
// 无法一起写进 preloadRule（真机上传会报 80058）。主分片 wbBook 走 preloadRule，
// 另三片在启动后由 wx.loadSubpackage 静默预拉取；即便这里失败，
// ensureWordbook() 的 require.async 仍会按需下载，功能不受影响。
var WB_SIDE_PKGS = ['wbCards2', 'wbCards3', 'wbCards4'];
function preloadWordbook() {
    if (typeof wx === 'undefined' || typeof wx.loadSubpackage !== 'function') return;
    WB_SIDE_PKGS.forEach(function (name) {
        try {
            wx.loadSubpackage({ name: name, fail: function () { } });
        } catch (e) { /* 静默降级到 require.async 按需下载 */ }
    });
}

// CET-6 是独立分包（约 1.45MB）。不能塞进首页的 preloadRule（与 examData 相加会
// 超过单条规则 2MB 上限，上传报 80058），因此启动后延后静默预拉取；
// 真正进入六级专题 / 做题页时 ensureCet6() 仍会按需兜底，失败不影响其他板块。
var CET6_LOADER = '../cet6Data/loader.js';
var cet6Runtime = null;
var cet6Pending = null;
function preloadCet6() {
    if (typeof wx === 'undefined' || typeof wx.loadSubpackage !== 'function') return;
    try {
        wx.loadSubpackage({ name: 'cet6Data', fail: function () { } });
    } catch (e) { /* 静默降级到 require.async 按需下载 */ }
}

function ensureCet6() {
    if (cet6Runtime) return Promise.resolve(cet6Runtime);
    if (cet6Pending) return cet6Pending;
    cet6Pending = new Promise(function (resolve, reject) {
        var ok = function (loader) {
            try {
                if (!loader || !loader.runtime || !loader.bank) {
                    throw new Error('cet6Data loader is empty');
                }
                // 词汇表补齐只在本能力内生效：registerGlossary 不覆盖已有词条，
                // 因此考研 / 四级 / 每日阅读的既有释义完全不变。
                info.cet6Gloss = articleUtil.registerGlossary(loader.gloss) || 0;
                cet6Runtime = loader.runtime;
                if (!cet6Runtime.papers || !cet6Runtime.papers.length) {
                    throw new Error('cet6 runtime papers is empty');
                }
                resolve(cet6Runtime);
            } catch (e) {
                reject(e);
            }
        };
        var bad = function (e) {
            console.error('[cet6] 分包加载失败', e && (e.errMsg || e.message || e));
            reject(e || new Error('cet6Data 分包加载失败'));
        };
        try {
            if (typeof require.async === 'function') {
                require.async(CET6_LOADER).then(ok, bad);
            } else {
                require(CET6_LOADER, ok, bad);
            }
        } catch (e) { bad(e); }
    });
    // 失败后允许下次重试，不留永久失败态。
    cet6Pending.catch(function () { cet6Pending = null; });
    return cet6Pending;
}

function loadPart(p) {
    return new Promise(function (resolve, reject) {
        var bad = function (e) {
            console.error('[wordbook] 分片加载失败', p, e && (e.errMsg || e.message || e));
            reject(e);
        };
        try {
            if (typeof require.async === 'function') require.async(p).then(resolve, bad);
            else require(p, resolve, bad);
        } catch (e) { bad(e); }
    });
}

function ensureWordbook() {
    if (wordbook.ready()) return Promise.resolve(wordbook.cardCount());
    if (wbPending) return wbPending;
    wbPending = Promise.all(WB_LOADERS.map(loadPart)).then(function (parts) {
        var n = wordbook.injectAll(parts);
        console.log('[wordbook] 分片注入完成，词卡 ' + n);
        wbPending = null;
        return n;
    }, function (err) {
        console.error('[wordbook] 词书数据未就绪', err && (err.errMsg || err.message || err));
        wbPending = null;
        throw err || new Error('词书分包加载失败');
    });
    return wbPending;
}

function inject(loader) {
    if (!loader) throw new Error('examData loader is empty');
    info.cet4Papers = cet4Bank.inject(loader.cet4Bank) || 0;
    info.kaoyanPapers = examBank.inject(loader.examBank) || 0;
    info.gloss = articleUtil.registerGlossary(loader.cet4Gloss) || 0;
    // 单词书是新增能力：注入失败不应阻塞原有题库，页面会给出「资料包加载中」提示。
    info.wordbooks = wordbook.inject(loader.wordbooks) || 0;
    if (!info.cet4Papers || !info.kaoyanPapers) {
        throw new Error('examData 注入结果为空');
    }
    return info;
}

function ensure() {
    if (state === 'ready') return Promise.resolve(info);
    if (pending) return pending;
    state = 'loading';
    pending = new Promise(function (resolve, reject) {
        var ok = function (loader) {
            try {
                inject(loader);
                state = 'ready';
                resolve(info);
            } catch (e) {
                state = 'failed';
                reject(e);
            }
        };
        var bad = function (err) {
            state = 'failed';
            reject(err || new Error('examData 分包加载失败'));
        };
        try {
            if (typeof require.async === 'function') {
                require.async('../examData/loader.js').then(ok, bad);
            } else {
                require('../examData/loader.js', ok, bad);
            }
        } catch (e) {
            bad(e);
        }
    });
    // 失败后允许下次调用重新拉取，不留永久失败态。
    pending.catch(function () { pending = null; });
    return pending;
}

module.exports = {
    ensure: ensure,
    ensureBook: ensureWordbook,     // 兼容页面既有调用名
    ensureWordbook: ensureWordbook,
    preloadWordbook: preloadWordbook,
    ensureCet6: ensureCet6,
    preloadCet6: preloadCet6,
    status: function () { return state; },
    info: function () { return info; }
};

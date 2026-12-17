// 按单词找文章：统一走 utils/word-family.js 的词族查询。
// 严格 lemma 词形还原（spaCy 官方表构建期固化），覆盖每日文章、考研真题，
// 以及未来加入的四六级 / 雅思托福板块；查询本身不扫全文、离线可用。
var articleUtil = require('../../utils/article.js');
var wordFamily = require('../../utils/word-family.js');
var related = require('../../utils/related.js');
var daily = require('../../utils/daily.js');

var HOT_WORDS = [
    'habit', 'memory', 'attention', 'research',
    'community', 'reading', 'environment', 'change'
];

var SOURCE_NAMES = {
    daily: '每日',
    daily_cloud: '每日新篇',
    kaoyan: '考研',
    cet4: '四级',
    cet6: '六级',
    ielts: '雅思',
    toefl: '托福'
};

var app = getApp();
var stats = wordFamily.builtinStats();

Page({
    data: {
        keyword: '',
        trimmed: '',
        lemma: '',
        indexMode: '',
        results: [],
        searched: false,
        hotWords: HOT_WORDS,
        totalDaily: articleUtil.articles.length,
        totalExam: 0,
        totalArticles: stats.documents,
        resultCount: 0,
        dailyCount: 0,
        examCount: 0,
        sourceLabel: '',
        // L1 词面发现：与 L0 命中物理分栏，独立字段、独立状态。
        relatedResults: [],
        relatedCount: 0,
        relatedShow: false,
        relatedLoading: false
    },

    onLoad: function () {
        this.refreshTotal();
        this.checkPending();
    },

    onShow: function () {
        this.refreshTotal();
        this.checkPending();
    },

    // 可搜篇数严格等于「构建期索引里真实存在的文档数」。
    // 旧写法用文章库活跃篇数去估算（stats.documents + 云端新增数），会在云端
    // 新文章尚未回流构建链时虚报篇数，出现「显示可搜 83 篇却搜不到那几篇」。
    // 索引是唯一真值源：没有经过双门禁回流的文章，一律不计入可搜范围。
    refreshTotal: function () {
        this.setData({
            totalDaily: articleUtil.articles.length,
            totalExam: Math.max(0, stats.documents - stats.daily),
            totalArticles: stats.documents
        });
    },

    checkPending: function () {
        var pending = app.globalData.pendingSearchWord;
        if (!pending) return;
        app.globalData.pendingSearchWord = '';
        this.setData({ keyword: pending });
        this.doSearch(pending);
        this.doRelated(pending);
    },

    onInput: function (event) {
        var value = event.detail.value;
        this.setData({ keyword: value });
        var trimmed = String(value || '').trim();
        if (!trimmed) {
            clearTimeout(this.searchTimer);
            this.setData({
                searched: false, results: [], trimmed: '',
                relatedResults: [], relatedCount: 0,
                relatedShow: false, relatedLoading: false
            });
            return;
        }
        var self = this;
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(function () {
            self.doSearch(value);
            self.doRelated(value);
        }, 120);
    },

    doSearch: function (value) {
        var trimmed = String(value || '').trim().toLowerCase();
        var self = this;
        this.searchSeq = (this.searchSeq || 0) + 1;
        var seq = this.searchSeq;
        wordFamily.search(trimmed, function (results, mode) {
            // 异步回调可能晚于用户下一次输入，丢弃过期结果。
            if (seq !== self.searchSeq) return;
            var daily = 0, other = 0;
            var bySource = {};
            var i, j;
            for (i = 0; i < results.length; i++) {
                if (results[i].kind === 'daily') daily += 1;
                else other += 1;
                var src = results[i].source || 'other';
                bySource[src] = (bySource[src] || 0) + 1;
                var sns = results[i].snippets || [];
                for (j = 0; j < sns.length; j++) sns[j].snId = i + '_' + j;
            }
            var labels = [];
            for (var key in bySource) {
                labels.push((SOURCE_NAMES[key] || key) + ' ' + bySource[key]);
            }
            self.setData({
                trimmed: trimmed,
                lemma: wordFamily.lemmaOf(trimmed),
                indexMode: mode,
                results: results,
                resultCount: results.length,
                dailyCount: daily,
                examCount: other,
                sourceLabel: labels.join(' / '),
                searched: true
            });
        });
    },

    // L1 词面发现：独立计算、独立 setData，绝不读写 L0 的 results / resultCount。
    // 与 L0 共用 searchSeq 丢弃过期结果，但失败时只隐藏本栏，不影响上方命中。
    doRelated: function (value) {
        var trimmed = String(value || '').trim().toLowerCase();
        var self = this;
        var seq = this.searchSeq;
        if (!trimmed || trimmed.length < 3) {
            this.setData({ relatedResults: [], relatedCount: 0, relatedShow: false, relatedLoading: false });
            return;
        }
        this.setData({ relatedLoading: true });
        // 让输入框与 L0 先完成渲染，再做全文词面扫描，避免卡顿。
        setTimeout(function () {
            if (seq !== self.searchSeq) return;
            var list = [];
            try {
                list = related.search(trimmed, wordFamily.lemmaOf(trimmed)) || [];
            } catch (e) {
                list = [];
            }
            if (seq !== self.searchSeq) return;
            for (var i = 0; i < list.length; i++) {
                list[i].relId = 'r' + i;
                if (list[i].snippet) list[i].snippet.relId = 'r' + i;
            }
            self.setData({
                relatedResults: list,
                relatedCount: list.length,
                relatedShow: list.length > 0,
                relatedLoading: false
            });
        }, 20);
    },

    tapHotWord: function (event) {
        var word = event.currentTarget.dataset.word;
        clearTimeout(this.searchTimer);
        this.setData({ keyword: word });
        this.doSearch(word);
        this.doRelated(word);
    },

    clearKeyword: function () {
        clearTimeout(this.searchTimer);
        this.searchSeq = (this.searchSeq || 0) + 1;
        this.setData({
            keyword: '', trimmed: '', results: [], searched: false,
            relatedResults: [], relatedCount: 0,
            relatedShow: false, relatedLoading: false
        });
    },

    // 分流规则集中在这里：未来加板块只需加一条 source 分支。
    goReader: function (event) {
        var ds = event.currentTarget.dataset;
        var id = ds.id;
        var relId = ds.rel;
        var item = null;
        var list = this.data.results || [];
        var relList = this.data.relatedResults || [];
        // L1 同一篇文章常有多张卡（不同段落 / 不同命中词），data-id 是 doc id，
        // 按 id 找会永远拿到第一张 → 用户点第 III 段的 environmentalists 却定位到第 VI 段。
        // 必须用 relId 精确取用户点的那一张，并把该卡的段落号一起带过去。
        if (relId) {
            for (var r = 0; r < relList.length; r++) {
                if (relList[r].relId === relId) { item = relList[r]; break; }
            }
            if (item) id = item.id;
        }
        if (!item && id) {
            for (var i = 0; i < list.length; i++) {
                if (list[i].id === id) { item = list[i]; break; }
            }
        }
        if (!id) return;
        var word = encodeURIComponent(this.data.trimmed);
        // L1 额外携带「实际命中的词面」与「命中段落下标」：
        // 高亮的是 environmentalists 而不是查询词 environment，定位的是卡片那一段。
        var extra = '';
        if (item && item.layer === 'lexical') {
            extra = '&surface=' + encodeURIComponent(item.surface || '') +
                '&pi=' + encodeURIComponent(String(
                    item.snippet ? item.snippet.paragraphIndex : 0));
        }
        if (item && item.kind === 'exam') {
            wx.navigateTo({
                url: '/pages/quiz/quiz?id=' + id + '&word=' + word +
                    '&para=' + encodeURIComponent(item.paraRoman || '') + extra
            });
            return;
        }
        // 云端每日新篇是构建期回流的静态文档，运行时文章库里可能还没注册。
        // 先恢复本地缓存；找不到就明确提示，绝不让精读页静默退回「今日文章」。
        if (articleUtil.isRemote({ id: id }) && !articleUtil.getArticleById(id)) {
            daily.restoreCached();
            if (!articleUtil.getArticleById(id)) {
                wx.showToast({
                    icon: 'none',
                    title: '这篇新文章需先在首页同步一次'
                });
                return;
            }
        }
        wx.navigateTo({
            url: '/pages/reader/reader?id=' + id + '&word=' + word + extra
        });
    }
});

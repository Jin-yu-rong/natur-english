var store = require('../../utils/store.js');
var speechUtil = require('../../utils/speech.js');

var app = getApp();

function formatAdded(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '.' + d.getDate();
}

Page({
    data: {
        words: [],
        filtered: [],
        keyword: '',
        total: 0,
        articleCount: 0,
        dueCount: 0,
        masteredCount: 0,
        dueTitle: '',
        dueSub: ''
    },

    onLoad: function () {
        this.speech = speechUtil.createSpeech();
        this.refresh();
    },

    onShow: function () {
        this.refresh();
    },

    onUnload: function () {
        if (this.speech) this.speech.destroy();
    },

    refresh: function () {
        var list = store.getWordList();
        var rs = store.reviewStats();
        var sources = {};
        var decorated = [];
        for (var i = 0; i < list.length; i++) {
            var item = list[i];
            if (item.sourceId) sources[item.sourceId] = true;
            decorated.push({
                word: item.word,
                phonetic: item.phonetic || '',
                meaning: item.meaning || '暂未收录释义，回到文章里点这个词可再看一次',
                sourceTitle: item.sourceTitle || '手动加入',
                dateText: formatAdded(item.addedAt),
                hasGloss: !!item.meaning,
                levelText: item.levelText,
                dueText: item.dueText,
                dueSoon: item.dueSoon,
                reviewText: item.reviewText
            });
        }
        this.setData({
            words: decorated,
            filtered: this.filterWords(decorated, this.data.keyword),
            total: decorated.length,
            articleCount: Object.keys(sources).length,
            dueCount: rs.due,
            masteredCount: rs.mastered,
            dueTitle: rs.due > 0 ? ('有 ' + rs.due + ' 个词该复习了') : '现在可以提前复习',
            dueSub: decorated.length ? '记住了才拉长间隔，忘了 10 分钟后再来' : '先去文章里收几个词'
        });
    },

    filterWords: function (list, keyword) {
        var kw = String(keyword || '').trim().toLowerCase();
        if (!kw) return list;
        var result = [];
        for (var i = 0; i < list.length; i++) {
            if (list[i].word.indexOf(kw) !== -1 || list[i].meaning.indexOf(kw) !== -1) {
                result.push(list[i]);
            }
        }
        return result;
    },

    onInput: function (event) {
        var value = event.detail.value;
        this.setData({
            keyword: value,
            filtered: this.filterWords(this.data.words, value)
        });
    },

    clearKeyword: function () {
        this.setData({ keyword: '', filtered: this.data.words });
    },

    goFilter: function (event) {
        var word = event.currentTarget.dataset.word;
        if (!word) return;
        app.globalData.pendingSearchWord = word;
        wx.switchTab({ url: '/pages/search/search' });
    },

    speakWord: function (event) {
        var word = event.currentTarget.dataset.word;
        if (this.speech && word) this.speech.speakWord(word);
    },

    removeWord: function (event) {
        var word = event.currentTarget.dataset.word;
        if (!word) return;
        var self = this;
        wx.showModal({
            title: '移出生词本',
            content: '确定要把「' + word + '」移出吗？复习进度也会一起清掉。',
            confirmText: '移出',
            confirmColor: '#e06a5a',
            success: function (res) {
                if (!res.confirm) return;
                store.removeWord(word);
                self.refresh();
                wx.showToast({ title: '已移出', icon: 'none' });
            }
        });
    },

    goReview: function () {
        wx.navigateTo({ url: '/pages/review/review' });
    },

    goHome: function () {
        wx.switchTab({ url: '/pages/index/index' });
    }
});

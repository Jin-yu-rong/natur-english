var topicsUtil = require('../../utils/topics.js');
var daily = require('../../utils/daily.js');

Page({
    data: {
        topics: [],
        totalArticles: 0,
        totalRead: 0,
        totalTopics: 0,
        percent: 0
    },

    onLoad: function () {
        this.rebuild();
        // 云端历史文章在首页同步后才会注册进文章库；这里兜底同步一次，
        // 断网也能直接用内置 10 篇，专题不会出现白屏。
        var self = this;
        daily.ensureToday().then(function () {
            self.rebuild();
        }).catch(function () {
            self.rebuild();
        });
    },

    onShow: function () {
        this.rebuild();
    },

    rebuild: function () {
        var r = topicsUtil.list();
        // 只展示已有文章的专题，卡片数与头部统计保持一致，空专题不占位。
        var shown = [];
        for (var i = 0; i < r.topics.length; i++) {
            if (r.topics[i].count) shown.push(r.topics[i]);
        }
        this.setData({
            topics: shown,
            totalArticles: r.totalArticles,
            totalRead: r.totalRead,
            totalTopics: shown.length,
            percent: r.totalArticles ? Math.round(r.totalRead * 100 / r.totalArticles) : 0
        });
    },

    goTopic: function (event) {
        var id = event.currentTarget.dataset.id;
        if (!id) return;
        wx.navigateTo({ url: '/pages/topic/topic?id=' + id });
    },

    goExam: function () {
        wx.navigateTo({ url: '/pages/exam/exam' });
    },

    goCet4: function () {
        wx.navigateTo({ url: '/pages/cet4/cet4' });
    },

    goCet6: function () {
        wx.navigateTo({ url: '/cet6Data/pages/cet6/cet6' });
    }
});

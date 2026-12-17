var topicsUtil = require('../../utils/topics.js');

Page({
    data: {
        viewState: 'ready',
        id: '',
        name: '',
        en: '',
        icon: '',
        desc: '',
        color: '#4a76e8',
        tint: '#eaf1ff',
        count: 0,
        readCount: 0,
        percent: 0,
        goalText: '',
        articles: [],
        switcher: [],
        switcherCount: 0
    },

    onLoad: function (options) {
        this.topicId = (options && options.id) || 'growth';
        this.rebuild();
    },

    onShow: function () {
        // 从精读页返回时刷新「已读」标记与进度条。
        this.rebuild();
    },

    rebuild: function () {
        var d = topicsUtil.detail(this.topicId);
        if (!d) {
            this.setData({ viewState: 'error' });
            return;
        }
        var all = topicsUtil.list();
        var sw = [];
        for (var i = 0; i < all.topics.length; i++) {
            var t = all.topics[i];
            if (!t.count) continue;
            sw.push({
                id: t.id, name: t.name, icon: t.icon,
                color: t.color, active: t.id === this.topicId
            });
        }
        this.setData({
            viewState: 'ready',
            id: d.id, name: d.name, en: d.en, icon: d.icon, desc: d.desc,
            color: d.color, tint: d.tint,
            count: d.count, readCount: d.readCount, percent: d.percent,
            goalText: d.goalText,
            articles: d.articles,
            switcher: sw,
            switcherCount: sw.length
        });
        wx.setNavigationBarTitle({ title: d.name });
    },

    switchTopic: function (event) {
        var id = event.currentTarget.dataset.id;
        if (!id || id === this.topicId) return;
        this.topicId = id;
        this.rebuild();
    },

    goReader: function (event) {
        var id = event.currentTarget.dataset.id;
        if (!id) return;
        wx.navigateTo({ url: '/pages/reader/reader?id=' + id });
    },

    goBack: function () {
        wx.navigateBack({
            fail: function () { wx.switchTab({ url: '/pages/index/index' }); }
        });
    }
});

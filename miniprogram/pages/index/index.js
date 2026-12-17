var articleUtil = require('../../utils/article.js');
var store = require('../../utils/store.js');
var progress = require('../../utils/progress.js');
var daily = require('../../utils/daily.js');
var topicsUtil = require('../../utils/topics.js');

var WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
var HINTS = {
    loading: '正在同步今日新文章…',
    'new': '今日新文章已生成 · 云端同步',
    cloud: '今日文章来自云端 · 每天自动更新',
    local: '云端同步未成功 · 已切换内置精选'
};

var DEFAULT_DIAGNOSIS = {
    title: '云端同步失败',
    detail: '同步异常',
    fix: '本地文章仍可正常阅读。请把下方「完整报告」长按复制发给我，或打开真机调试 vConsole 查看 [WorkBuddy Cloud] request failed 日志。'
};

function greetingOf(hour) {
    if (hour < 11) return '早上好，今天读点什么？';
    if (hour < 18) return '下午好，来读一篇吧';
    return '晚上好，慢慢读一篇';
}

Page({
    data: {
        greeting: '',
        dateText: '',
        weekday: '',
        today: null,
        archive: [],
        archiveShown: [],
        archiveShownCount: 0,
        topicChips: [],
        topicTotal: 0,
        topicFilter: 'all',
        topicFilterName: '全部',
        savedCount: 0,
        dueCount: 0,
        readCount: 0,
        reviewedTotal: 0,
        streakText: '今天开始连击',
        reviewBtnText: '开始复习',
        dailyState: 'loading',
        dailyHint: HINTS.loading,
        dailyErrorTitle: '',
        dailyDetail: '',
        dailyFix: '',
        dailyMeta: '',
        dailyReport: '',
        viewState: 'ready'
    },

    onLoad: function () {
        this.refresh();
    },

    onShow: function () {
        this.refresh();
    },

    refresh: function () {
        // 先渲染本地内容，云端同步完成后再刷新一次，避免白屏或等待。
        this.render(null);
        var self = this;
        daily.ensureToday().then(function (res) {
            self.render(res);
        }).catch(function (err) {
            self.render({
                state: 'local',
                error: err && err.message ? err.message : '同步异常',
                diagnosis: DEFAULT_DIAGNOSIS
            });
        });
    },

    retrySync: function () {
        var self = this;
        this.setData({
            dailyState: 'loading',
            dailyHint: HINTS.loading,
            dailyErrorTitle: '',
            dailyDetail: '',
            dailyFix: '',
            dailyMeta: '',
            dailyReport: ''
        });
        daily.retryToday().then(function (res) {
            self.render(res);
        }).catch(function (err) {
            self.render({
                state: 'local',
                error: err && err.message ? err.message : '同步异常',
                diagnosis: DEFAULT_DIAGNOSIS
            });
        });
    },

    render: function (res) {
        var now = new Date();
        var day = articleUtil.dayNumber(now);
        var list = articleUtil.decorate(day);
        var review = store.reviewStats();
        var st = progress.stats();
        var state = res ? res.state : 'loading';
        var diagnosis = res && res.diagnosis ? res.diagnosis : null;
        if (!diagnosis && state === 'local' && res && res.error) {
            diagnosis = {
                title: '云端同步失败',
                detail: String(res.error).slice(0, 260),
                fix: DEFAULT_DIAGNOSIS.fix
            };
        }
        var meta = res && res.meta ? res.meta : null;
        var dailyMeta = meta ? ('日期 ' + meta.day + ' · AppID ' + meta.appid +
            ' · 版本 ' + meta.envVersion + ' · 网关 ' + meta.gateway) : '';
        var dailyReport = '';
        if (diagnosis) {
            dailyReport = [
                '【每日英语阅读 · 同步诊断】',
                '状态：' + (HINTS[state] || HINTS.local),
                '错误类型：' + diagnosis.title,
                '错误详情：' + diagnosis.detail,
                '处理建议：' + diagnosis.fix,
                '日期：' + (meta ? meta.day : daily.keyOf()),
                'AppID：' + (meta ? meta.appid : '未知'),
                '版本：' + (meta ? meta.envVersion : '未知'),
                '网关：' + (meta ? meta.gateway : '未知')
            ].join('\n');
        }
        this.setData({
            greeting: greetingOf(now.getHours()),
            dateText: articleUtil.formatShort(day),
            weekday: WEEKDAYS[now.getDay()],
            today: list.length ? list[0] : null,
            archive: list.slice(1),
            savedCount: review.total,
            dueCount: review.due,
            readCount: st.readCount,
            reviewedTotal: st.reviewDone,
            streakText: st.streak > 0 ? ('已连续 ' + st.streak + ' 天') : '今天开始连击',
            reviewBtnText: review.due > 0 ? ('开始复习 · ' + review.due + ' 个到期') : '开始复习',
            dailyState: state,
            dailyHint: HINTS[state] || HINTS.local,
            dailyErrorTitle: diagnosis ? diagnosis.title : '',
            dailyDetail: diagnosis ? diagnosis.detail : '',
            dailyFix: diagnosis ? diagnosis.fix : '',
            dailyMeta: dailyMeta,
            dailyReport: dailyReport,
            viewState: 'ready'
        });
        this.applyFilter(list.slice(1), topicsUtil.chips(day), this.data.topicFilter);
    },

    // 往期文章按主题筛选；筛选只改视图，不动原始 archive，也不会重新触发云端同步。
    applyFilter: function (archive, chips, filter) {
        var name = '全部';
        for (var i = 0; i < chips.length; i++) {
            if (chips[i].id === filter) name = chips[i].name;
        }
        var shown = filter === 'all' ? archive : archive.filter(function (a) {
            return topicsUtil.topicOf(a.id) === filter;
        });
        this.setData({
            archiveShown: shown,
            archiveShownCount: shown.length,
            topicChips: chips,
            topicTotal: Math.max(0, chips.length - 1),
            topicFilter: filter,
            topicFilterName: name
        });
    },

    onTopicChip: function (event) {
        this.applyFilter(this.data.archive || [], this.data.topicChips || [],
            event.currentTarget.dataset.id || 'all');
    },

    goReader: function (event) {
        var id = event.currentTarget.dataset.id;
        if (!id) return;
        wx.navigateTo({ url: '/pages/reader/reader?id=' + id });
    },

    goSearch: function () {
        wx.switchTab({ url: '/pages/search/search' });
    },

    goWords: function () {
        wx.switchTab({ url: '/pages/words/words' });
    },

    goReview: function () {
        wx.navigateTo({ url: '/pages/review/review' });
    },

    goExam: function () {
        wx.navigateTo({ url: '/pages/exam/exam' });
    },

    goCet4: function () {
        wx.navigateTo({ url: '/pages/cet4/cet4' });
    },

    goCet6: function () {
        wx.navigateTo({ url: '/cet6Data/pages/cet6/cet6' });
    },

    goTopics: function () {
        wx.navigateTo({ url: '/pages/topics/topics' });
    }
});


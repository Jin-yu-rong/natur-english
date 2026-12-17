// 六级真题专题首页（独立分包）：题库筛选、智能推荐、错题本与练习数据。

var exam = require('../../runtime.js');

var TINTS = {
    '#5B8DEF': '#eaf1ff',
    '#4CAF93': '#e5f5ef',
    '#8A7BE0': '#f0ecff',
    '#E39A5B': '#fff0e0',
    '#3F9C7C': '#e6f5ee'
};

function paperItem(p) {
    var pr = exam.progressOf(p.id);
    var status = 'new';
    var statusText = '未练习';
    var score = 0;
    if (pr && pr.finished) {
        status = 'done';
        score = pr.total ? Math.round(pr.correct * 100 / pr.total) : 0;
        statusText = pr.correct + '/' + pr.total + ' 题';
    } else if (pr && pr.answers && Object.keys(pr.answers).length) {
        status = 'doing';
        statusText = '进行中 ' + Object.keys(pr.answers).length + '/' + p.questions.length;
    }
    return {
        id: p.id,
        year: p.session,
        textNo: p.textNo,
        titleZh: p.titleZh,
        topic: p.topic,
        color: p.color,
        tint: TINTS[p.color] || '#eef3ff',
        excerpt: p.excerpt,
        wordCount: p.wordCount,
        minutes: p.minutes,
        status: status,
        statusText: statusText,
        score: score
    };
}

Page({
    data: {
        viewMode: 'bank',
        years: [],
        activeYear: 0,
        topics: [],
        activeTopic: '全部',
        groups: [],
        filteredCount: 0,
        stats: null,
        recommend: null,
        wrongList: [],
        yearStats: [],
        topicStats: [],
        weakText: ''
    },

    onLoad: function () {
        this.setData({
            years: exam.sessions || exam.years,
            topics: ['全部'].concat(exam.topicList())
        });
        this.refresh();
    },

    onShow: function () {
        this.refresh();
    },

    refresh: function () {
        var self = this;
        var st = exam.stats();
        var rec = exam.recommend();
        var papers = exam.listPapers(this.data.activeYear || null, this.data.activeTopic);
        var groups = [];
        var byYear = {};
        for (var i = 0; i < papers.length; i++) {
            var item = paperItem(papers[i]);
            var y = item.year;
            if (!byYear[y]) {
                byYear[y] = { year: y, papers: [], done: 0 };
                groups.push(byYear[y]);
            }
            byYear[y].papers.push(item);
            if (item.status === 'done') byYear[y].done += 1;
        }

        var wrong = exam.wrongList();
        var wrongItems = [];
        for (var w = 0; w < wrong.length; w++) {
            var it = wrong[w];
            wrongItems.push({
                key: it.key,
                paperId: it.paperId,
                no: it.no,
                paperTitle: it.paperTitle,
                stem: it.stem,
                picked: it.picked,
                answer: it.answer,
                times: it.times
            });
        }

        var yearStats = [];
        for (var yk in st.byYear) {
            if (!Object.prototype.hasOwnProperty.call(st.byYear, yk)) continue;
            var ys = st.byYear[yk];
            yearStats.push({
                label: yk + ' 考次',
                percent: ys.total ? Math.round(ys.right * 100 / ys.total) : 0,
                right: ys.right,
                total: ys.total
            });
        }
        yearStats.sort(function (a, b) { return Number(b.label.slice(0, 4)) - Number(a.label.slice(0, 4)); });

        var topicStats = [];
        for (var tk in st.byTopic) {
            if (!Object.prototype.hasOwnProperty.call(st.byTopic, tk)) continue;
            var ts = st.byTopic[tk];
            topicStats.push({
                label: tk,
                percent: ts.total ? Math.round(ts.right * 100 / ts.total) : 0,
                right: ts.right,
                total: ts.total
            });
        }
        topicStats.sort(function (a, b) { return a.percent - b.percent; });

        var weakText = '';
        if (!st.answered) {
            weakText = '还没有练习记录，先做一篇，我就能看出你的薄弱题型。';
        } else if (st.weakTopic) {
            weakText = '目前「' + st.weakTopic + '」类文章正确率偏低，建议优先练这一类。';
        } else {
            weakText = '数据还不够多，再练几篇就能给出更准的薄弱点分析。';
        }

        self.setData({
            groups: groups,
            filteredCount: papers.length,
            stats: {
                years: st.years,
                papers: st.papers,
                questions: st.questions,
                done: st.done,
                answered: st.answered,
                accuracy: st.accuracy,
                openWrong: st.openWrong,
                streak: st.streak
            },
            recommend: rec ? {
                type: rec.type,
                id: rec.paper ? rec.paper.id : '',
                title: rec.title,
                desc: rec.desc,
                button: rec.button
            } : null,
            wrongList: wrongItems,
            yearStats: yearStats,
            topicStats: topicStats,
            weakText: weakText
        });
    },

    switchView: function (e) {
        this.setData({ viewMode: e.currentTarget.dataset.mode });
    },

    chooseYear: function (e) {
        var self = this;
        this.setData({ activeYear: e.currentTarget.dataset.year || 0 }, function () { self.refresh(); });
    },

    chooseTopic: function (e) {
        var self = this;
        this.setData({ activeTopic: e.currentTarget.dataset.topic || '全部' }, function () { self.refresh(); });
    },

    resetFilter: function () {
        var self = this;
        this.setData({ activeYear: 0, activeTopic: '全部' }, function () { self.refresh(); });
    },

    openPaper: function (e) {
        var id = e.currentTarget.dataset.id;
        if (!id) return;
        wx.navigateTo({ url: '/pages/quiz/quiz?id=' + id + '&bank=cet6' });
    },

    startRecommend: function () {
        var rec = this.data.recommend;
        if (!rec || !rec.id) return;
        var suffix = rec.type === 'wrong' ? '&mode=wrong' : '';
        wx.navigateTo({ url: '/pages/quiz/quiz?id=' + rec.id + '&bank=cet6' + suffix });
    },

    openWrong: function (e) {
        var id = e.currentTarget.dataset.id;
        if (!id) return;
        wx.navigateTo({ url: '/pages/quiz/quiz?id=' + id + '&bank=cet6&mode=wrong' });
    },

    markMastered: function (e) {
        var key = e.currentTarget.dataset.key;
        var pid = e.currentTarget.dataset.pid;
        var no = Number(e.currentTarget.dataset.no);
        if (!key || !pid || !no) return;
        exam.clearWrong(pid, no);
        wx.showToast({ title: '已标记掌握', icon: 'none', duration: 1200 });
        this.refresh();
    },

    clearAllWrong: function () {
        var self = this;
        if (!this.data.wrongList.length) return;
        wx.showModal({
            title: '清空错题本',
            content: '已掌握的错题会被全部移除，不影响练习统计。',
            confirmColor: '#4a76e8',
            success: function (res) {
                if (!res.confirm) return;
                var list = self.data.wrongList;
                for (var i = 0; i < list.length; i++) {
                    exam.clearWrong(list[i].paperId, list[i].no);
                }
                self.refresh();
                wx.showToast({ title: '已清空', icon: 'none' });
            }
        });
    },

    goBack: function () {
        wx.navigateBack({ fail: function () { wx.switchTab({ url: '/pages/index/index' }); } });
    }
});

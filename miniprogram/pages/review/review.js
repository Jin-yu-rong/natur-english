var store = require('../../utils/store.js');
var progress = require('../../utils/progress.js');
var speechUtil = require('../../utils/speech.js');

var QUEUE_SIZE = 10;

function decorate(item) {
    return {
        word: item.word,
        phonetic: item.phonetic || '',
        meaning: item.meaning || '当时没记下释义，回文章里点这个词可以再看一次',
        sourceTitle: item.sourceTitle || '手动加入',
        levelText: item.level >= 4 ? '熟练' : (item.level >= 2 ? '熟悉' : (item.level >= 1 ? '初识' : '新词')),
        dueText: store.nextReviewText(item.dueAt)
    };
}

Page({
    data: {
        state: 'ready',
        current: null,
        revealed: false,
        index: 1,
        total: 0,
        percent: 0,
        remembered: 0,
        again: 0,
        streak: 0,
        dueLeft: 0,
        wrongWords: [],
        wrongWordsStr: ''
    },

    onLoad: function () {
        this.speech = speechUtil.createSpeech();
        this.idx = 0;
        this.wrong = [];
        this.queue = store.getReviewQueue(QUEUE_SIZE);
        this.setData({
            total: this.queue.length,
            state: this.queue.length ? 'ready' : 'empty'
        });
        if (this.queue.length) this.render();
    },

    onUnload: function () {
        if (this.speech) this.speech.destroy();
    },

    render: function () {
        var item = this.queue[this.idx];
        if (!item) {
            this.finish();
            return;
        }
        this.setData({
            current: decorate(item),
            revealed: false,
            index: this.idx + 1,
            percent: Math.round(this.idx / this.queue.length * 100)
        });
    },

    reveal: function () {
        this.setData({ revealed: true });
    },

    grade: function (event) {
        if (!this.data.revealed) return;
        var yes = event.currentTarget.dataset.yes === '1';
        var item = this.queue[this.idx];
        if (!item) return;
        var res = store.gradeWord(item.word, yes);
        progress.addReview(1);
        if (!yes) this.wrong.push(item.word);
        this.setData({
            remembered: this.data.remembered + (yes ? 1 : 0),
            again: this.data.again + (yes ? 0 : 1)
        });
        if (res) {
            wx.showToast({
                title: yes ? ('下次 ' + res.nextText) : '10 分钟后再练',
                icon: 'none',
                duration: 1100
            });
        }
        this.idx += 1;
        this.render();
    },

    finish: function () {
        var st = progress.stats();
        var rs = store.reviewStats();
        this.setData({
            state: 'done',
            percent: 100,
            streak: st.streak,
            dueLeft: rs.due,
            wrongWords: this.wrong.slice(),
            wrongWordsStr: this.wrong.join('  ·  ')
        });
    },

    restartWrong: function () {
        var words = this.wrong.slice();
        var all = store.getWordList();
        var map = {};
        for (var i = 0; i < all.length; i++) map[all[i].word] = all[i];
        this.queue = [];
        for (var j = 0; j < words.length; j++) {
            if (map[words[j]]) this.queue.push(map[words[j]]);
        }
        if (!this.queue.length) {
            wx.showToast({ title: '没有可练的词', icon: 'none' });
            return;
        }
        this.idx = 0;
        this.wrong = [];
        this.setData({
            state: 'ready',
            total: this.queue.length,
            remembered: 0,
            again: 0,
            percent: 0,
            wrongWords: [],
            wrongWordsStr: ''
        });
        this.render();
    },

    speakWord: function () {
        var item = this.queue[this.idx];
        if (this.speech && item) this.speech.speakWord(item.word);
    },

    goWords: function () {
        wx.switchTab({ url: '/pages/words/words' });
    },

    goHome: function () {
        wx.switchTab({ url: '/pages/index/index' });
    }
});

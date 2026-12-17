var articleUtil = require('../../utils/article.js');
var store = require('../../utils/store.js');
var speechUtil = require('../../utils/speech.js');
var progress = require('../../utils/progress.js');
var prefs = require('../../utils/reading-prefs.js');

var RATES = [
    { value: 0.8, label: '0.8x 慢速' },
    { value: 1, label: '1.0x 常速' },
    { value: 1.25, label: '1.25x 快速' }
];

Page({
    data: {
        viewState: 'ready',
        meta: null,
        paragraphs: [],
        showTranslation: false,
        selectMode: false,
        savedCount: 0,
        highlightWord: '',
        highlightNote: '',
        sheetShow: false,
        sheetWord: '',
        sheetPhonetic: '',
        sheetMeaning: '',
        sheetHasGloss: false,
        sheetSaved: false,
        speechState: 'idle',
        currentSentence: '',
        currentWord: '',
        speechMode: '整句',
        speechIndex: 0,
        speechTotal: 0,
        playingParagraph: -1,
        rateLabel: '1.0x 常速',
        rateIndex: 1,
        readDone: false,
        streak: 0,

        // 护眼设置（onLoad 里由 applyPrefs 覆盖）
        prefsShow: false,
        theme: 'default',
        themeName: '清爽白',
        themeClass: 'theme-default',
        themeAlt: '',
        dark: false,
        pageBg: '#f4f7fc',
        cardBg: '#ffffff',
        softBg: '#eef3ff',
        textColor: '#2b3445',
        subColor: '#7c879b',
        lineColor: '#e8edf5',
        accentColor: '#4a76e8',
        navBg: '#ffffff',
        font: 'sans',
        fontCss: "-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif",
        fontSize: 28,
        readerFontSize: 32,
        lineHeight: 1.95,
        lineIndex: 2,
        lineOptions: prefs.LINE_OPTIONS,
        themes: prefs.THEMES,
        fonts: prefs.FONTS
    },

    onLoad: function (options) {
        this.speech = speechUtil.createSpeech();
        this.articleId = options.id || '';
        this.queryWord = String(options.word || '').trim().toLowerCase();
        // 从「相关段落」进来时高亮的是卡片上真正命中的词面（如 environmentalists），
        // 而不是用户输入的查询词（environment），否则正文里根本找不到那个词。
        this.highlight = String(options.surface || options.word || '').trim().toLowerCase();
        var pi = parseInt(options.pi, 10);
        this.targetPi = isNaN(pi) ? -1 : pi;
        this.hitCells = [];
        this.hitTimer = null;
        this.highlightNote = (options.surface && this.highlight !== this.queryWord)
            ? '（来自「' + this.queryWord + '」的相关段落）' : '';
        this.article = this.articleId ? articleUtil.getArticleById(this.articleId) : null;
        // 只有「未带 id」时才回落到今日文章；带了明确 id 却找不到，必须报错，
        // 否则从搜索结果点进来会静默显示另一篇文章，属于误导。
        if (!this.article && !this.articleId) {
            var today = articleUtil.getTodayArticle();
            this.article = today ? articleUtil.getArticleById(today.id) : null;
        }
        if (!this.article) {
            this.setData({ viewState: 'error' });
            return;
        }
        this.articleId = this.article.id;
        this.applyPrefs();
        this.buildContent();
    },

    onShow: function () {
        if (this.article) this.applySavedMap();
        this.applyPrefs();
    },

    onHide: function () {
        if (this.speech && this.speech.getState() !== 'idle') {
            this.speech.stop();
            this.setData({ speechState: 'idle', currentSentence: '', currentWord: '', playingParagraph: -1 });
        }
    },

    onUnload: function () {
        clearTimeout(this.hitTimer);
        if (this.speech) this.speech.destroy();
        if (this.data.dark) {
            try {
                wx.setNavigationBarColor({ frontColor: '#000000', backgroundColor: '#ffffff' });
            } catch (e) { /* 降级 */ }
        }
    },

    // ---------- 护眼 / 字体设置（与真题页共用一份偏好） ----------
    applyPrefs: function (patch) {
        var v = patch ? prefs.update(patch) : prefs.view();
        this.setData({
            theme: v.theme,
            themeName: v.themeName,
            themeClass: v.themeClass,
            themeAlt: v.themeAlt,
            dark: v.dark,
            pageBg: v.pageBg,
            cardBg: v.cardBg,
            softBg: v.softBg,
            textColor: v.textColor,
            subColor: v.subColor,
            lineColor: v.lineColor,
            accentColor: v.accentColor,
            font: v.font,
            fontCss: v.fontCss,
            // fontSize 是两页共用的基准值（设置面板显示它），
            // 正文渲染用 readerFontSize，在基准上 +4rpx 保持精读页原有视觉大小。
            fontSize: v.fontSize,
            readerFontSize: v.readerFontSize,
            lineHeight: v.lineHeight,
            lineIndex: v.lineIndex,
            lineOptions: v.lineOptions,
            themes: v.themes,
            fonts: v.fonts
        });
        try {
            wx.setNavigationBarColor({
                frontColor: v.dark ? '#ffffff' : '#000000',
                backgroundColor: v.navBg
            });
        } catch (e) { /* 部分基础库不支持时忽略 */ }
        return v;
    },

    openPrefs: function () {
        this.setData({ prefsShow: true });
    },

    closePrefs: function () {
        this.setData({ prefsShow: false });
    },

    setTheme: function (e) {
        var v = this.applyPrefs({ theme: e.currentTarget.dataset.id || 'default' });
        wx.showToast({ title: '已切换 · ' + v.themeName, icon: 'none', duration: 1100 });
    },

    setFont: function (e) {
        var v = this.applyPrefs({ font: e.currentTarget.dataset.id || 'sans' });
        wx.showToast({ title: '字体 · ' + v.fontName, icon: 'none', duration: 1100 });
    },

    bumpFont: function (e) {
        var delta = Number(e.currentTarget.dataset.delta) || 0;
        var next = prefs.get().fontSize + delta;
        if (next < prefs.FONT_MIN || next > prefs.FONT_MAX) {
            wx.showToast({ title: next < prefs.FONT_MIN ? '已到最小字号' : '已到最大字号', icon: 'none', duration: 1100 });
            return;
        }
        this.applyPrefs({ fontSize: next });
    },

    setLine: function (e) {
        var idx = Number(e.currentTarget.dataset.index);
        this.applyPrefs({ lineIndex: isNaN(idx) ? 2 : idx });
    },

    resetPrefs: function () {
        prefs.reset();
        this.applyPrefs();
        wx.showToast({ title: '已恢复默认', icon: 'none', duration: 1100 });
    },

    buildContent: function () {
        var article = this.article;
        var list = articleUtil.decorate(articleUtil.dayNumber());
        var meta = null;
        for (var m = 0; m < list.length; m++) {
            if (list[m].id === article.id) meta = list[m];
        }
        var savedMap = store.getMap();
        var paragraphs = [];
        var hitCells = [];
        for (var p = 0; p < article.paragraphs.length; p++) {
            var tokens = articleUtil.tokenize(article.paragraphs[p].en);
            var inTarget = this.targetPi < 0 || p === this.targetPi;
            for (var t = 0; t < tokens.length; t++) {
                tokens[t].key = p + '_' + t;
                tokens[t].saved = !!savedMap[tokens[t].lower];
                tokens[t].hit = false;
                if (this.highlight && inTarget && tokens[t].lower === this.highlight) {
                    tokens[t].hit = true;
                    hitCells.push({ p: p, t: t });
                }
            }
            paragraphs.push({
                id: 'para_' + p,
                no: p < 9 ? '0' + (p + 1) : '' + (p + 1),
                zh: article.paragraphs[p].zh,
                searchHit: this.targetPi === p,
                tokens: tokens
            });
        }
        this.hitCells = hitCells;
        var self = this;
        this.setData({
            viewState: 'ready',
            meta: meta,
            paragraphs: paragraphs,
            savedCount: store.getWords().length,
            highlightWord: this.highlight,
            highlightNote: this.highlightNote,
            readDone: progress.isRead(this.articleId),
            streak: progress.stats().streak
        }, function () {
            if (!self.highlight) return;
            // 有明确段落下标时滚到那一段，而不是滚到全文第一个同形词。
            if (self.targetPi >= 0) {
                wx.pageScrollTo({ selector: '.para-search-hit', duration: 300,
                    fail: function () { self.scrollToFirstHit(); } });
            } else {
                self.scrollToFirstHit();
            }
            self.scheduleHitFade();
        });
    },

    scrollToFirstHit: function () {
        var query = wx.createSelectorQuery().in(this);
        query.selectAll('.tk-hit').boundingClientRect();
        query.selectViewport().scrollOffset();
        query.exec(function (result) {
            try {
                var rects = result && result[0];
                var scroll = result && result[1];
                if (!rects || !rects.length) return;
                var top = rects[0].top + (scroll ? scroll.scrollTop : 0) - 140;
                if (top > 0) wx.pageScrollTo({ scrollTop: top, duration: 300 });
            } catch (err) {
                // 定位失败不影响阅读
            }
        });
    },

    // 命中词先强高亮引导注意，色块黯淡后恢复原样（动效由 .tk-hit 的 keyframes 负责）。
    scheduleHitFade: function () {
        var self = this;
        clearTimeout(this.hitTimer);
        if (!this.hitCells.length) return;
        this.hitTimer = setTimeout(function () {
            if (!self.hitCells.length) return;
            var patch = {};
            for (var i = 0; i < self.hitCells.length; i++) {
                patch['paragraphs[' + self.hitCells[i].p + '].tokens[' +
                    self.hitCells[i].t + '].hit'] = false;
            }
            self.hitCells = [];
            self.setData(patch);
        }, 2300);
    },

    applySavedMap: function () {
        var map = store.getMap();
        var patch = {};
        var paragraphs = this.data.paragraphs;
        for (var p = 0; p < paragraphs.length; p++) {
            var tokens = paragraphs[p].tokens;
            for (var t = 0; t < tokens.length; t++) {
                if (tokens[t].type === 'word') {
                    patch['paragraphs[' + p + '].tokens[' + t + '].saved'] = !!map[tokens[t].lower];
                }
            }
        }
        patch.savedCount = store.getWords().length;
        if (this.data.sheetShow) patch.sheetSaved = !!map[this.data.sheetWord];
        this.setData(patch);
    },

    toggleTranslation: function () {
        var next = !this.data.showTranslation;
        this.setData({ showTranslation: next });
        wx.showToast({ title: next ? '已显示参考译文' : '已收起译文', icon: 'none' });
    },

    toggleSelectMode: function () {
        var next = !this.data.selectMode;
        this.setData({ selectMode: next });
        wx.showToast({
            title: next ? '选词模式：点单词即可勾选收藏' : '已退出选词模式',
            icon: 'none'
        });
    },

    onTokenTap: function (event) {
        var p = Number(event.currentTarget.dataset.p);
        var t = Number(event.currentTarget.dataset.t);
        var token = this.data.paragraphs[p].tokens[t];
        if (!token || token.type !== 'word') return;
        if (this.data.selectMode) {
            this.toggleSave(token.lower);
            return;
        }
        this.openWordSheet(token.lower);
    },

    openWordSheet: function (word) {
        var gloss = articleUtil.lookupWord(word);
        this.setData({
            sheetShow: true,
            sheetWord: word,
            sheetPhonetic: gloss ? gloss.phonetic : '',
            sheetMeaning: gloss ? gloss.meaning : '这个词正在补充释义，可先加入生词本，稍后重进文章再看它出现的句子。',
            sheetHasGloss: !!gloss,
            sheetSaved: store.isSaved(word)
        });
    },

    closeSheet: function () {
        this.setData({ sheetShow: false });
    },

    toggleSave: function (word) {
        var w = word || this.data.sheetWord;
        if (!w) return;
        var gloss = articleUtil.lookupWord(w);
        var result = store.toggleWord(w, {
            phonetic: gloss ? gloss.phonetic : '',
            meaning: gloss ? gloss.meaning : '',
            sourceId: this.articleId,
            sourceTitle: this.article ? this.article.title : ''
        });
        var patch = {};
        var paragraphs = this.data.paragraphs;
        for (var p = 0; p < paragraphs.length; p++) {
            var tokens = paragraphs[p].tokens;
            for (var t = 0; t < tokens.length; t++) {
                if (tokens[t].lower === w) {
                    patch['paragraphs[' + p + '].tokens[' + t + '].saved'] = result.saved;
                }
            }
        }
        patch.savedCount = result.data.length;
        if (this.data.sheetShow && this.data.sheetWord === w) patch.sheetSaved = result.saved;
        this.setData(patch);
        wx.showToast({
            title: result.saved ? '已加入生词本' : '已移出生词本',
            icon: 'none'
        });
    },

    onSheetSave: function () {
        this.toggleSave(this.data.sheetWord);
    },

    speakSheetWord: function () {
        if (this.speech) this.speech.speakWord(this.data.sheetWord);
    },

    findArticlesForWord: function () {
        var word = this.data.sheetWord;
        if (!word) return;
        var app = getApp();
        app.globalData.pendingSearchWord = word;
        this.setData({ sheetShow: false });
        wx.switchTab({ url: '/pages/search/search' });
    },

    clearHighlight: function () {
        clearTimeout(this.hitTimer);
        this.hitCells = [];
        var patch = {};
        var paragraphs = this.data.paragraphs;
        for (var p = 0; p < paragraphs.length; p++) {
            var tokens = paragraphs[p].tokens;
            for (var t = 0; t < tokens.length; t++) {
                if (tokens[t].hit) patch['paragraphs[' + p + '].tokens[' + t + '].hit'] = false;
            }
        }
        patch.highlightWord = '';
        this.setData(patch);
    },

    toggleRead: function () {
        var state = this.speech ? this.speech.getState() : 'idle';
        if (state === 'playing') {
            this.speech.pause();
            return;
        }
        if (state === 'paused') {
            this.speech.resume();
            return;
        }
        var queue = articleUtil.buildReadingQueue(this.article);
        if (!queue.length) return;
        var self = this;
        this.speech.setRate(RATES[this.data.rateIndex].value);
        this.speech.start(queue, {
            onChange: function (item, index, total) {
                self.setData({
                    currentSentence: item ? item.text : '',
                    speechIndex: index,
                    speechTotal: total,
                    playingParagraph: item ? item.paragraph : -1
                });
            },
            onWord: function (word) {
                self.setData({ currentWord: word });
            },
            onMode: function (label, degraded) {
                self.setData({ speechMode: label });
                if (degraded) {
                    wx.showToast({
                        title: '整句朗读暂不可用，已切换逐词发音',
                        icon: 'none',
                        duration: 2500
                    });
                }
            },
            onState: function (next) {
                self.setData({ speechState: next });
            },
            onError: function (message) {
                self.setData({
                    speechState: 'idle',
                    currentSentence: '',
                    currentWord: '',
                    playingParagraph: -1
                });
                wx.showModal({
                    title: '朗读失败',
                    content: message,
                    showCancel: false,
                    confirmText: '知道了'
                });
            },
            onFinish: function () {
                wx.showToast({ title: '朗读完成', icon: 'none' });
            }
        });
    },

    stopRead: function () {
        if (this.speech) this.speech.stop();
        this.setData({
            speechState: 'idle',
            currentSentence: '',
            currentWord: '',
            playingParagraph: -1,
            speechIndex: 0
        });
    },

    changeRate: function () {
        var next = (this.data.rateIndex + 1) % RATES.length;
        if (this.speech) this.speech.setRate(RATES[next].value);
        this.setData({ rateIndex: next, rateLabel: RATES[next].label });
    },

    markReadDone: function () {
        if (this.data.readDone) {
            wx.showToast({ title: '这篇已经打过卡啦', icon: 'none' });
            return;
        }
        var st = progress.markRead(this.articleId);
        this.setData({ readDone: true, streak: st.streak });
        wx.showToast({ title: '打卡成功 · 连续 ' + st.streak + ' 天', icon: 'none' });
    },

    goReview: function () {
        wx.navigateTo({ url: '/pages/review/review' });
    },

    goBackHome: function () {
        wx.switchTab({ url: '/pages/index/index' });
    }
});

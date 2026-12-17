// 真题做题页：读原文（点词 / 译文 / 朗读 / 勾画）→ 逐题作答 → 判分解析 → 结算。
// 支持护眼主题、字体字号、上下/左右同屏与可拖分栏、点选与手指滑动勾画。

var articleUtil = require('../../utils/article.js');
var examKaoyan = require('../../utils/exam.js');
var examCet4 = require('../../utils/cet4.js');
// 做题引擎按 bank 注入题库模块：默认考研，四级专题传 ?bank=cet4。
// redirectTo 会先销毁当前页，同一时刻只有一个 quiz 实例，模块级变量安全。
var exam = examKaoyan;
// 六级专题数据在独立分包 cet6Data，主包不能静态 require；由 pack.ensureCet6()
// 用 require.async 取回运行时代入，六级之外保持上面的同步注入完全不变。
var examCet6 = null;
var store = require('../../utils/store.js');
var progressUtil = require('../../utils/progress.js');
var speechUtil = require('../../utils/speech.js');
var prefs = require('../../utils/reading-prefs.js');
var marks = require('../../utils/exam-marks.js');
var packUtil = require('../../utils/pack.js');
var mascotArt = require('../../utils/mascot.js');

var MASCOT_KEY = 'quiz_mascot_v1';
var BOARD_KEY = 'quiz_board_v1';
var MASCOT_SIZE = 52;   // px，拖拽边界与位置计算都以它为准
var MENU_W = 178;
var MENU_H = 184;

var RATES = [
    { label: '0.8×', value: 0.8 },
    { label: '1.0×', value: 1 },
    { label: '1.25×', value: 1.25 }
];

var TINTS = {
    '#5B8DEF': '#eaf1ff',
    '#4CAF93': '#e5f5ef',
    '#8A7BE0': '#f0ecff',
    '#E39A5B': '#fff0e0'
};

// 题库已带原卷罗马段号，这里只作为旧数据兜底。
var ROMAN_TABLE = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
function toRoman(n) {
    var out = '';
    for (var i = 0; i < ROMAN_TABLE.length; i++) {
        while (n >= ROMAN_TABLE[i][0]) {
            out += ROMAN_TABLE[i][1];
            n -= ROMAN_TABLE[i][0];
        }
    }
    return out || 'I';
}

function two(n) { return n < 10 ? '0' + n : '' + n; }

function clockText(seconds) {
    var s = Math.max(0, Math.floor(seconds));
    return two(Math.floor(s / 60)) + ':' + two(s % 60);
}

// 题干 / 选项也切成词，才能点词查释义加生词本；saved 用于回显生词本状态。
function textTokens(text, savedMap) {
    var arr = articleUtil.tokenize(String(text || ''));
    for (var i = 0; i < arr.length; i++) {
        arr[i].key = 'q_' + i;
        arr[i].saved = arr[i].type === 'word' && !!savedMap[arr[i].lower];
    }
    return arr;
}

Page({
    data: {
        paperId: '',
        paperTitle: '',
        topic: '',
        color: '#5B8DEF',
        tint: '#eaf1ff',
        mode: 'normal',
        practiceMode: true,
        tab: 'passage',
        paragraphs: [],
        questions: [],
        qIndex: 0,
        current: null,
        answeredCount: 0,
        progressPercent: 0,
        elapsed: '00:00',
        showZh: false,
        translating: false,
        zhDone: 0,
        zhTotal: 0,
        zhMissing: [],
        zhMissingCount: 0,
        zhShowRetry: false,
        explainLoading: false,
        explainData: null,
        explainOffline: false,
        finished: false,
        result: null,
        sheetShow: false,
        sheetWord: '',
        sheetPhonetic: '',
        sheetMeaning: '',
        sheetHasGloss: false,
        sheetSaved: false,
        speechState: 'idle',
        speechIndex: 0,
        speechTotal: 0,
        currentSentence: '',
        speechMode: '整句',
        rateLabel: '1.0×',
        playingParagraph: -1,
        savedCount: 0,

        // 从「按单词找文章」跳进真题时的来源提示与段落定位
        searchWord: '',
        searchPara: '',
        searchTipShow: false,

        // 可拖拽吉祥物：勾画 / 同屏 / 外观的统一入口；造型随主题变化，可收进小屋
        mascotSrc: mascotArt.MASCOTS['default'],
        houseSrc: mascotArt.HOUSE,
        mascotName: '蛋黄猫猫',
        mascotX: 0,
        mascotY: 0,
        mascotOpen: false,
        mascotHome: false,
        mascotMenuX: 0,
        mascotMenuY: 0,
        // 「真题精练」展示板：可折成小屋，主题选择收在隐藏下拉里
        boardFolded: false,
        themeDrop: false,
        // 顶部控制区（做题 / 阅读 / 发音）可整块收起，状态沿用 quiz_board_v1
        topCollapsed: false,

        // 勾画：选颜色时弹浮层，选完浮层即消失；横向笔迹勾画，纵向滑动照常翻页
        markMode: false,
        markPop: false,
        markColor: 'yellow',
        markColors: marks.COLORS,
        markCount: 0,
        markPara: 0,
        markParaTotal: 0,

        // 同屏：h 左右 / v 上下；可调分栏开关与比例
        splitMode: false,
        splitDir: 'h',
        splitResizable: false,
        splitRatio: 0.5,
        passageFlex: 0.5,
        questionFlex: 0.5,
        availH: 0,
        passageInto: '',
        landscape: false,
        paneHeight: 0,

        // 护眼设置（onLoad 里由 applyPrefs 覆盖为本地保存的值）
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
        fontName: '清晰黑体',
        fontCss: "-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif",
        fontSize: 28,
        questionFontSize: 28,
        optionFontSize: 26,
        // 实际绑到 WXML 的字号：横屏时按短边/长边缩回竖屏视觉大小
        displayFontSize: 28,
        displayQuestionFontSize: 28,
        displayOptionFontSize: 26,
        lineHeight: 1.95,
        lineIndex: 2,
        lineOptions: prefs.LINE_OPTIONS,
        themes: prefs.THEMES,
        fonts: prefs.FONTS
    },

    onLoad: function (options) {
        this.bank = options.bank === 'cet4' ? 'cet4' : 'kaoyan';
        exam = this.bank === 'cet4' ? examCet4 : examKaoyan;
        var self = this;
        // examData 分包通常在 app.onLaunch 已静默预拉取并注入，这里只等一个
        // 已 resolved 的 Promise，视觉上无等待；首页/专题列表由主包目录索引直出。
        // 六级走独立分包：先取回 runtime 再代入做题引擎，其余分支逐字不变。
        var ready = options.bank === 'cet6'
            ? packUtil.ensureCet6().then(function (runtime) {
                self.bank = 'cet6';
                examCet6 = runtime;
                exam = runtime;
            })
            : packUtil.ensure();
        ready.then(function () {
            if (self.destroyed) return;
            self.initPaper(options);
        }).catch(function () {
            if (self.destroyed) return;
            wx.showToast({ title: '资料包加载失败，请检查网络后重试', icon: 'none' });
            setTimeout(function () { wx.navigateBack(); }, 1500);
        });
    },

    initPaper: function (options) {
        var id = options.id || '';
        var paper = exam.getPaper(id);
        if (!paper) {
            wx.showToast({ title: '没有找到这篇真题', icon: 'none' });
            setTimeout(function () { wx.navigateBack(); }, 1200);
            return;
        }
        this.paper = paper;
        // 从「按单词找文章」跳进来时，带上搜索词与命中段号做定位提示。
        this.searchWord = String(options.word || '').trim().toLowerCase();
        // 从「相关段落」进来时，真正要高亮的是卡片命中的词面（如 environmentalists），
        // 不是查询词 environment；pi 是该卡片对应的段落下标（0-based），避免串段。
        this.searchSurface = String(options.surface || options.word || '').trim().toLowerCase();
        var pi = parseInt(options.pi, 10);
        this.targetPi = isNaN(pi) ? -1 : pi;
        this.hitCells = [];
        this.hitTimer = null;
        this.searchRoman = String(options.para || '');
        this.mode = options.mode === 'wrong' ? 'wrong' : 'normal';
        this.startAt = Date.now();
        this.rateIndex = 1;
        this.speech = speechUtil.createSpeech();
        this.savedMap = store.getMap();
        // 已生成过全文译文的篇目直接读进内存，再点「对照译文」零等待。
        this.zhCache = exam.cachedTranslation(id, this.paper.paragraphs.length) || null;
        this.pageAlive = true;
        this.explainSeq = 0;
        this.marks = marks.get(id);
        this.splitTouched = false;
        this.rects = [];
        this.rectsValid = false;
        this.tkFlat = [];
        this.strokeKeys = [];
        this.dividerRect = null;
        this.scrollNow = 0;
        this.scrollAtMeasure = 0;

        var sys = {};
        try { sys = wx.getSystemInfoSync() || {}; } catch (e) { /* 降级 */ }
        var land = (sys.windowWidth || 0) > (sys.windowHeight || 0);
        var winW = sys.windowWidth || 390;
        var winH = sys.windowHeight || 671;

        var savedMascot = {}, savedBoard = {};
        try { savedMascot = wx.getStorageSync(MASCOT_KEY) || {}; } catch (e) { /* 降级 */ }
        try { savedBoard = wx.getStorageSync(BOARD_KEY) || {}; } catch (e) { /* 降级 */ }
        var mx = typeof savedMascot.x === 'number' ? savedMascot.x : winW - MASCOT_SIZE - 16;
        var my = typeof savedMascot.y === 'number' ? savedMascot.y : winH - MASCOT_SIZE - 118;
        mx = Math.max(8, Math.min(winW - MASCOT_SIZE - 8, mx));
        my = Math.max(8, Math.min(winH - MASCOT_SIZE - 8, my));
        this.mascotDrag = null;

        var all = paper.questions.slice();
        if (this.mode === 'wrong') {
            var wrongNos = {};
            exam.wrongList().forEach(function (w) {
                if (w.paperId === id) wrongNos[w.no] = true;
            });
            all = all.filter(function (q) { return wrongNos[q.no]; });
            if (!all.length) all = paper.questions.slice();
        }
        this.questions = all;
        this.qIndex = 0;
        this.answerList = new Array(all.length).join('.').split('.').map(function () { return ''; });
        this.judgedList = new Array(all.length).join('.').split('.').map(function () { return false; });
        this.correctList = new Array(all.length).join('.').split('.').map(function () { return false; });

        var draft = exam.progressOf(id);
        if (draft && !draft.finished && draft.answers && this.mode !== 'wrong') {
            for (var i = 0; i < all.length; i++) {
                var saved = draft.answers[String(all[i].no)];
                if (!saved) continue;
                this.answerList[i] = saved;
                // 练习模式下草稿里的答案本来就已判过分，恢复时同步恢复判分态，
                // 避免出现「已答 5/5」但选项还没判分、也能重复点选的不一致状态。
                if (draft.practice !== false) {
                    this.judgedList[i] = true;
                    this.correctList[i] = saved === all[i].answer;
                }
            }
        }

        var self = this;
        this.timer = setInterval(function () {
            self.setData({ elapsed: clockText((Date.now() - self.startAt) / 1000) });
        }, 1000);

        this.setData({
            paperId: id,
            paperTitle: paper.titleZh,
            topic: paper.topic,
            color: paper.color,
            tint: TINTS[paper.color] || '#eef3ff',
            mode: this.mode,
            questions: all.map(function (q) { return { no: q.no, stem: q.stem }; }),
            savedCount: Object.keys(this.savedMap).length,
            searchWord: this.searchWord,
            searchSurface: this.searchSurface,
            searchPara: this.searchRoman,
            searchTipShow: !!this.searchWord,
            markCount: marks.count(this.marks),
            markParaTotal: paper.paragraphs.length,
            mascotX: mx,
            mascotY: my,
            mascotHome: !!savedMascot.home,
            boardFolded: !!savedBoard.folded,
            topCollapsed: savedBoard.topCollapsed === true,
            landscape: land,
            splitMode: land,
            paneHeight: Math.max(180, Math.floor((sys.windowHeight || 600) - (land ? 96 : 210)))
        });
        this.applyPrefs();
        this.buildParagraphs();
        this.buildQuestionView();
        if (land) {
            setTimeout(function () { self.layoutPanes(); }, 160);
        }
        if (this.searchRoman) {
            setTimeout(function () {
                if (!self.pageAlive) return;
                wx.pageScrollTo({ selector: '.para-search-hit', duration: 300, fail: function () { } });
            }, 700);
        }
    },

    closeSearchTip: function () {
        this.setData({ searchTipShow: false });
    },

    onShow: function () {
        this.savedMap = store.getMap();
        this.applySavedMap();
        this.applyPrefs();
    },

    // 手势期间若内容发生滚动，把视口坐标换算回测量时的坐标系，高亮不会错位。
    onPageScroll: function (e) {
        if (this.data.splitMode) return;
        this.scrollNow = (e && e.scrollTop) || 0;
    },

    onPassageScroll: function (e) {
        if (!this.data.splitMode) return;
        this.scrollNow = (e && e.detail && e.detail.scrollTop) || 0;
    },

    onHide: function () {
        if (this.speech && this.speech.getState() !== 'idle') {
            this.speech.stop();
            this.setData({ speechState: 'idle', playingParagraph: -1 });
        }
    },

    // 页面方向变化：横过来自动同屏，竖回去恢复单栏（用户手动切换过则尊重用户）。
    onResize: function (res) {
        var size = (res && res.size) || {};
        var w = size.windowWidth || 0;
        var h = size.windowHeight || 0;
        var land = w > h;
        var patch = { landscape: land };
        if (!this.splitTouched) patch.splitMode = land;
        this.rectsValid = false;
        var self = this;
        // 直接复用 onResize 给出的尺寸：部分基础库在回调当帧的 getSystemInfoSync
        // 仍是旋转前的旧值，用它算字号与栏高会偏一倍。
        this.setData(patch, function () {
            // 方向每次变化都要重算栏高：只在分栏时算会让「横过来再转回竖屏」残留横屏的
            // availH / paneHeight，页面尺寸和字号与初次进入竖屏时不一致。
            // 竖屏下这两个值不参与布局（quiz-panes 的 inline height 仅在 splitMode 时写入），
            // 重算只是把数据收敛回当前方向，不改变竖屏原有观感。
            self.layoutPanes(size);
            self.applyFontScale(size);
        });
    },

    onUnload: function () {
        this.pageAlive = false;
        this.destroyed = true;
        if (this.timer) clearInterval(this.timer);
        clearTimeout(this.hitTimer);
        if (this.speech) this.speech.destroy();
        if (this.data.dark) {
            try {
                wx.setNavigationBarColor({ frontColor: '#000000', backgroundColor: '#ffffff' });
            } catch (e) { /* 降级 */ }
        }
    },

    // ---------- 护眼 / 字体设置 ----------
    applyPrefs: function (patch) {
        var v = patch ? prefs.update(patch) : prefs.view();
        // 主题一变，吉祥物跟着换造型（猫 / 钢笔 / 熊猫 / 云朵 / 飞碟）。
        v.mascotSrc = mascotArt.MASCOTS[v.theme] || mascotArt.MASCOTS['default'];
        v.mascotName = mascotArt.NAMES[v.theme] || '蛋黄猫猫';
        this.setData(v);
        this.applyFontScale();
        try {
            wx.setNavigationBarColor({
                frontColor: v.dark ? '#ffffff' : '#000000',
                backgroundColor: v.navBg
            });
        } catch (e) { /* 部分基础库不支持时忽略 */ }
        return v;
    },

    // rpx 按屏幕宽度换算；横屏时宽度变成长边，字号会被放大约一倍。
    // 这里用「短边 / 长边」把内联字号缩回竖屏的视觉大小，用户设置的字号档位仍保留。
    applyFontScale: function (size) {
        var sys = {};
        try { sys = wx.getSystemInfoSync() || {}; } catch (e) { /* 降级 */ }
        size = size || {};
        var w = size.windowWidth || sys.windowWidth || 390;
        var h = size.windowHeight || sys.windowHeight || 671;
        var scale = 1;
        if (w > h && h > 0) scale = Math.max(0.4, Math.min(1, h / w));
        var base = this.data.fontSize || 28;
        this.rectsValid = false;
        this.setData({
            displayFontSize: Math.max(12, Math.round(base * scale)),
            displayQuestionFontSize: Math.max(12, Math.round(base * scale)),
            displayOptionFontSize: Math.max(10, Math.round((base - 2) * scale))
        });
    },

    openPrefs: function () {
        this.setData({ prefsShow: true });
    },

    closePrefs: function () {
        this.setData({ prefsShow: false });
    },

    setTheme: function (e) {
        var id = e.currentTarget.dataset.id || 'default';
        var v = this.applyPrefs({ theme: id });
        wx.showToast({ title: '已切换 · ' + v.themeName, icon: 'none', duration: 1100 });
    },

    setFont: function (e) {
        var id = e.currentTarget.dataset.id || 'sans';
        var v = this.applyPrefs({ font: id });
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

    // ---------- 吉祥物 / 展示板小屋 ----------
    saveMascotState: function () {
        try {
            wx.setStorageSync(MASCOT_KEY, {
                x: this.data.mascotX,
                y: this.data.mascotY,
                home: this.data.mascotHome
            });
        } catch (e) { /* 存储满时静默降级 */ }
    },

    saveBoardState: function () {
        // 旧数据只有 folded；新增 topCollapsed 不另开 key，读取端做 === true 兼容。
        try {
            wx.setStorageSync(BOARD_KEY, {
                folded: this.data.boardFolded,
                topCollapsed: this.data.topCollapsed
            });
        } catch (e) { /* 降级 */ }
    },

    // 折叠 = 展示板变成小屋；展开时顺便把在家的吉祥物放出来。
    toggleBoard: function () {
        var folded = this.data.boardFolded;
        var patch = { boardFolded: !folded, themeDrop: false, mascotOpen: false };
        if (folded && this.data.mascotHome) patch.mascotHome = false;
        this.setData(patch);
        this.saveBoardState();
        if (patch.mascotHome === false) this.saveMascotState();
        var self = this;
        if (this.data.splitMode) setTimeout(function () { self.layoutPanes(); }, 160);
    },

    // 顶部控制区整块收起：文章上来占满腾出的空间；mini 条保留切页与朗读入口。
    // 与 boardFolded（展示板变小屋）互不干扰，旧用户数据照常读回。
    toggleTopBar: function () {
        var next = !this.data.topCollapsed;
        this.setData({ topCollapsed: next, themeDrop: false, mascotOpen: false });
        this.saveBoardState();
        var self = this;
        if (this.data.splitMode) setTimeout(function () { self.layoutPanes(); }, 160);
    },

    toggleThemeDrop: function () {
        this.setData({ themeDrop: !this.data.themeDrop });
    },

    // 展示板下拉里选主题后保持展开，方便来回对比护眼效果。
    pickBoardTheme: function (e) {
        this.setTheme(e);
    },

    computeMenuPos: function () {
        var sys = {};
        try { sys = wx.getSystemInfoSync() || {}; } catch (e) { /* 降级 */ }
        var w = sys.windowWidth || 390;
        var h = sys.windowHeight || 671;
        var x = this.data.mascotX > w / 2
            ? this.data.mascotX - MENU_W - 8
            : this.data.mascotX + MASCOT_SIZE + 8;
        x = Math.max(8, Math.min(w - MENU_W - 8, x));
        var up = this.data.mascotY > h / 2;
        var y = up ? this.data.mascotY + MASCOT_SIZE - MENU_H : this.data.mascotY;
        y = Math.max(8, Math.min(h - MENU_H - 8, y));
        return { x: x, y: y, up: up };
    },

    toggleMascotMenu: function () {
        if (this.data.mascotOpen) {
            this.setData({ mascotOpen: false });
            return;
        }
        var p = this.computeMenuPos();
        this.setData({
            mascotOpen: true,
            mascotMenuX: p.x,
            mascotMenuY: p.y
        });
    },

    closeMascotMenu: function () {
        this.setData({ mascotOpen: false });
    },

    onMascotStart: function (e) {
        if (!e.touches || !e.touches[0]) return;
        var t = e.touches[0];
        this.mascotDrag = {
            sx: t.clientX, sy: t.clientY,
            ox: this.data.mascotX, oy: this.data.mascotY,
            moved: false
        };
        if (this.data.mascotOpen) this.setData({ mascotOpen: false });
    },

    onMascotMove: function (e) {
        var d = this.mascotDrag;
        if (!d || !e.touches || !e.touches[0]) return;
        var t = e.touches[0];
        var dx = t.clientX - d.sx;
        var dy = t.clientY - d.sy;
        if (!d.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
        d.moved = true;
        var sys = {};
        try { sys = wx.getSystemInfoSync() || {}; } catch (err) { /* 降级 */ }
        var w = sys.windowWidth || 390;
        var h = sys.windowHeight || 671;
        this.setData({
            mascotX: Math.max(8, Math.min(w - MASCOT_SIZE - 8, d.ox + dx)),
            mascotY: Math.max(8, Math.min(h - MASCOT_SIZE - 8, d.oy + dy))
        });
    },

    onMascotEnd: function () {
        var d = this.mascotDrag;
        if (!d) return;
        this.mascotDrag = null;
        // 点击开菜单交给 bindtap：拖动时 catchtouchmove 会取消 tap，
        // 所以这里只在真的移动过时保存位置 / 判断是否回家。
        if (!d.moved) return;
        this.saveMascotState();
        this.checkMascotHome();
    },

    onMascotTap: function () {
        this.toggleMascotMenu();
    },

    // 把吉祥物拖到小屋上就「回家」：菜单里的「回家」是同一效果的点击通道。
    checkMascotHome: function () {
        var self = this;
        wx.createSelectorQuery().in(this).select('.house-target').boundingClientRect(function (rect) {
            if (!rect || !rect.width) return;
            var cx = self.data.mascotX + MASCOT_SIZE / 2;
            var cy = self.data.mascotY + MASCOT_SIZE / 2;
            var hx = rect.left + rect.width / 2;
            var hy = rect.top + rect.height / 2;
            // 小屋图标本身只有 30 多 px，给一个稍大的吸附半径才好拖进去。
            var reach = Math.max(rect.width, rect.height, 44) + 18;
            if (Math.abs(cx - hx) > reach || Math.abs(cy - hy) > reach) return;
            self.sendMascotHome(true);
        }).exec();
    },

    sendMascotHome: function (fromDrag) {
        this.setData({ mascotHome: true, mascotOpen: false });
        this.saveMascotState();
        wx.showToast({
            title: this.data.mascotName + '回家啦 · 点小屋叫它出来',
            icon: 'none', duration: 1600
        });
    },

    releaseMascot: function () {
        this.setData({ mascotHome: false, mascotOpen: false });
        this.saveMascotState();
        wx.showToast({ title: this.data.mascotName + '出来啦', icon: 'none', duration: 1100 });
    },

    onMascotAction: function (e) {
        var act = e.currentTarget.dataset.act || '';
        var self = this;
        this.setData({ mascotOpen: false }, function () {
            if (act === 'mark') self.openMarkPop();
            else if (act === 'split') self.toggleSplit();
            else if (act === 'dirh') self.setSplitDir({ currentTarget: { dataset: { dir: 'h' } } });
            else if (act === 'dirv') self.setSplitDir({ currentTarget: { dataset: { dir: 'v' } } });
            else if (act === 'resize') self.toggleResizable();
            else if (act === 'prefs') self.openPrefs();
            else if (act === 'home') self.sendMascotHome(false);
        });
    },

    // ---------- 同屏：左右 / 上下 + 可拖动分栏 ----------
    toggleSplit: function () {
        var next = !this.data.splitMode;
        this.splitTouched = true;
        this.rectsValid = false;
        var self = this;
        this.setData({ splitMode: next }, function () {
            if (next) self.layoutPanes();
            wx.pageScrollTo({ scrollTop: 0, duration: 180 });
        });
        wx.showToast({
            title: next ? (this.data.splitDir === 'v' ? '同屏 · 上原文下题目' : '同屏 · 左原文右题目') : '已退出同屏',
            icon: 'none', duration: 1400
        });
    },

    setSplitDir: function (e) {
        var dir = e.currentTarget.dataset.dir === 'v' ? 'v' : 'h';
        if (dir === this.data.splitDir) return;
        this.rectsValid = false;
        var self = this;
        this.setData({ splitDir: dir }, function () { self.layoutPanes(); });
        wx.showToast({ title: dir === 'v' ? '上下同屏' : '左右同屏', icon: 'none', duration: 1100 });
    },

    toggleResizable: function () {
        var next = !this.data.splitResizable;
        this.setData({ splitResizable: next });
        wx.showToast({
            title: next ? '拖动中间分隔线可调两栏比例' : '已锁定分栏比例',
            icon: 'none', duration: 1500
        });
    },

    // 两栏可用高度 = 视口高 - 顶部信息条；同时给两栏算出 flex 比例。
    layoutPanes: function (size) {
        var self = this;
        var sys = {};
        try { sys = wx.getSystemInfoSync() || {}; } catch (e) { /* 降级 */ }
        size = size || {};
        var winH = size.windowHeight || sys.windowHeight || 600;
        var reserve = this.data.landscape ? 96 : 210;
        var fallback = Math.max(180, Math.floor(winH - reserve - 16));
        this.setData({ paneHeight: fallback, availH: fallback });
        wx.createSelectorQuery().in(this).select('.quiz-top').boundingClientRect(function (rect) {
            if (!rect || !rect.height) return;
            var h = Math.max(180, Math.floor(winH - rect.height - 16));
            self.setData({ paneHeight: h, availH: h });
        }).exec();
    },

    onDividerStart: function () {
        var self = this;
        wx.createSelectorQuery().in(this).select('.quiz-panes').boundingClientRect(function (rect) {
            self.dividerRect = rect || null;
        }).exec();
    },

    onDividerMove: function (e) {
        var rect = this.dividerRect;
        if (!rect || !e.touches || !e.touches[0]) return;
        var t = e.touches[0];
        var r = this.data.splitDir === 'v'
            ? (t.clientY - rect.top) / (rect.height || 1)
            : (t.clientX - rect.left) / (rect.width || 1);
        r = Math.max(0.25, Math.min(0.75, r));
        if (Math.abs(r - this.data.splitRatio) < 0.008) return;
        this.rectsValid = false;
        this.setData({ splitRatio: r, passageFlex: r, questionFlex: 1 - r });
    },

    // ---------- 勾画：选模式浮层 + 手指滑动连续勾画 ----------
    openMarkPop: function () {
        this.setData({ markPop: true });
    },

    closeMarkPop: function () {
        this.setData({ markPop: false });
    },

    // 选完颜色浮层立刻消失，工具条不再常驻占页面空间。
    pickMarkMode: function (e) {
        var color = e.currentTarget.dataset.color || 'yellow';
        var entering = !this.data.markMode;
        this.rectsValid = false;
        // 单栏且停在题目页时原文没渲染，先切回原文才能测量词块位置。
        var patch = { markColor: color, markMode: true, markPop: false };
        if (!this.data.splitMode && this.data.tab !== 'passage') patch.tab = 'passage';
        var self = this;
        this.setData(patch, function () {
            self.measureTokens();
            if (entering) {
                wx.showToast({
                    title: '横向划过单词勾画 · 上下滑动照常翻页',
                    icon: 'none', duration: 1900
                });
            }
        });
    },

    exitMark: function () {
        this.strokeOn = false;
        this.strokeKeys = [];
        this.setData({ markMode: false, markPop: false });
        wx.showToast({ title: '已退出勾画，点词看释义', icon: 'none', duration: 1200 });
    },

    // 词块视口矩形只在「横向笔迹」激活那一刻测；纵向滑动会正常翻页，
    // 滚动量由 strokeAt 里的 scrollNow - scrollAtMeasure 补偿。
    measureTokens: function (done) {
        var self = this;
        var flat = [];
        var paras = this.data.paragraphs || [];
        for (var p = 0; p < paras.length; p++) {
            var tks = paras[p].tokens || [];
            for (var t = 0; t < tks.length; t++) {
                flat.push({ p: p, t: t, type: tks[t].type, key: p + '_' + t });
            }
        }
        this.tkFlat = flat;
        this.scrollAtMeasure = this.scrollNow || 0;
        wx.createSelectorQuery().in(this).selectAll('.para-en .tk').boundingClientRect(function (rs) {
            self.rects = (rs || []).slice(0, flat.length);
            self.rectsValid = self.rects.length > 0;
            if (done) done(self.rectsValid);
        }).exec();
    },

    // 精确落在词上优先；落在词间空隙时补同一行最近的词，让滑动连成一条线。
    hitToken: function (x, y) {
        var rs = this.rects;
        var flat = this.tkFlat;
        var near = -1;
        var nearDist = 1e9;
        for (var i = 0; i < rs.length; i++) {
            var r = rs[i];
            var f = flat[i];
            if (!r || !f || f.type !== 'word') continue;
            if (x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 5 && y <= r.bottom + 5) return i;
            if (y >= r.top - 5 && y <= r.bottom + 5) {
                var d = x < r.left ? r.left - x : (x > r.right ? x - r.right : 0);
                if (d < nearDist && d < 24) { nearDist = d; near = i; }
            }
        }
        return near;
    },

    onMarkStart: function (e) {
        if (!this.data.markMode || !e.touches || !e.touches[0]) return;
        var t = e.touches[0];
        this.strokeKeys = [];
        this.strokeSeen = {};
        this.strokeOn = true;
        // 按下不涂色：先看手势方向，纵向翻页时一个词都不该被误标。
        this.strokeActive = false;
        this.strokeScroll = false;
        this.strokeOrigin = { x: t.clientX, y: t.clientY };
    },

    strokeAt: function (x, y) {
        if (!this.data.markMode || !this.strokeOn || !this.strokeActive) return;
        y += (this.scrollNow || 0) - (this.scrollAtMeasure || 0);
        var i = this.hitToken(x, y);
        if (i < 0) return;
        var f = this.tkFlat[i];
        if (!f || this.strokeSeen[f.key]) return;
        this.strokeSeen[f.key] = true;
        this.strokeKeys.push(f.key);
        var color = this.data.markColor;
        var patch = {};
        patch['paragraphs[' + f.p + '].tokens[' + f.t + '].mark'] = color === 'erase' ? '' : color;
        this.setData(patch);
    },

    // 正文用 bindtouchmove（不拦截滚动）。只有「横向笔迹」才涂色；
    // 一旦识别成纵向滑动就整段手势放弃涂色，页面照常翻页。
    // 这样识别区从「整个段落的全部触摸」缩到「手指横向划过的那条线」。
    onMarkMove: function (e) {
        if (!this.data.markMode || !this.strokeOn || !e.touches || !e.touches[0]) return;
        var t = e.touches[0];
        var o = this.strokeOrigin || { x: t.clientX, y: t.clientY };
        var dx = t.clientX - o.x;
        var dy = t.clientY - o.y;
        if (!this.strokeActive) {
            if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx) * 1.1) {
                this.strokeScroll = true;
                return;
            }
            if (this.strokeScroll) return;
            if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
            this.strokeActive = true;
            var self = this;
            var apply = function () { self.strokeAt(t.clientX, t.clientY); };
            if (this.rectsValid) apply();
            else this.measureTokens(apply);
            return;
        }
        this.strokeAt(t.clientX, t.clientY);
    },

    // 一次手势只写一次 storage，避免每个单词都读写。
    onMarkEnd: function () {
        var was = this.strokeOn;
        this.strokeOn = false;
        this.strokeActive = false;
        this.strokeScroll = false;
        this.strokeOrigin = null;
        if (!was) return;
        var keys = this.strokeKeys || [];
        if (!keys.length) return;
        this.marks = marks.applyWords(this.paper.id, keys, this.data.markColor);
        this.setData({ markCount: marks.count(this.marks) });
    },

    // 勾画模式下单击单词也能标注，不需要非得横向划；同色再点取消。
    toggleWordMark: function (p, t) {
        var token = this.data.paragraphs[p] && this.data.paragraphs[p].tokens[t];
        if (!token || token.type !== 'word') return;
        var next = marks.toggleWord(this.paper.id, p + '_' + t, this.data.markColor);
        this.marks = marks.get(this.paper.id);
        var patch = { markCount: marks.count(this.marks) };
        patch['paragraphs[' + p + '].tokens[' + t + '].mark'] = next;
        this.setData(patch);
    },

    toggleParaMark: function (e) {
        if (!this.data.markMode) return;
        var p = Number(e.currentTarget.dataset.p);
        if (isNaN(p)) return;
        var c = marks.togglePara(this.paper.id, p, this.data.markColor);
        this.marks = marks.get(this.paper.id);
        var patch = { markCount: marks.count(this.marks) };
        patch['paragraphs[' + p + '].mark'] = c;
        this.setData(patch);
    },

    clearAllMarks: function () {
        var self = this;
        wx.showModal({
            title: '清空勾画',
            content: '这篇真题里所有高亮都会被移除。',
            confirmColor: '#4a76e8',
            success: function (res) {
                if (!res.confirm) return;
                self.marks = marks.clear(self.paper.id);
                self.buildParagraphs();
                self.setData({ markCount: 0, markPop: false });
                wx.showToast({ title: '已清空', icon: 'none' });
            }
        });
    },

    // ---------- 原文渲染 ----------
    buildParagraphs: function () {
        var old = this.data.paragraphs || [];
        var m = this.marks || marks.blank();
        var paras = [];
        var hitCells = [];
        for (var p = 0; p < this.paper.paragraphs.length; p++) {
            var tokens = articleUtil.tokenize(this.paper.paragraphs[p].en);
            var roman = this.paper.paragraphs[p].roman || toRoman(p + 1);
            var inTarget = this.targetPi < 0 || p === this.targetPi;
            for (var t = 0; t < tokens.length; t++) {
                tokens[t].key = p + '_' + t;
                tokens[t].saved = !!this.savedMap[tokens[t].lower];
                tokens[t].hit = false;
                if (this.searchSurface && inTarget &&
                    tokens[t].lower === this.searchSurface) {
                    tokens[t].hit = true;
                    hitCells.push({ p: p, t: t });
                }
                tokens[t].mark = m.words[p + '_' + t] || '';
            }
            paras.push({
                no: this.paper.paragraphs[p].no || (p + 1),
                roman: roman,
                // 有明确段落下标时用它定位（roman 可能为空或重复），否则退回原有 roman 匹配。
                searchHit: this.targetPi >= 0 ? p === this.targetPi :
                    (!!this.searchRoman && String(roman) === this.searchRoman),
                tokens: tokens,
                // 保留已经生成的 AI 译文与朗读高亮，避免清空勾画时译文消失。
                zh: old[p] ? old[p].zh : (this.paper.paragraphs[p].zh || ''),
                reading: old[p] ? !!old[p].reading : false,
                mark: m.paras[String(p)] || ''
            });
        }
        this.hitCells = hitCells;
        this.setData({ paragraphs: paras });
        this.rectsValid = false;
        this.scheduleHitFade();
    },

    // 命中词先强高亮再黯淡，2.3s 后移除 hit 恢复原样，避免永久色块干扰做题。
    scheduleHitFade: function () {
        var self = this;
        clearTimeout(this.hitTimer);
        if (!this.hitCells.length || !this.pageAlive) return;
        this.hitTimer = setTimeout(function () {
            if (!self.pageAlive || !self.hitCells.length) return;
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
        var patch = {};
        var paras = this.data.paragraphs;
        for (var p = 0; p < paras.length; p++) {
            for (var t = 0; t < paras[p].tokens.length; t++) {
                var tk = paras[p].tokens[t];
                if (tk.type !== 'word') continue;
                var saved = !!this.savedMap[tk.lower];
                if (tk.saved !== saved) patch['paragraphs[' + p + '].tokens[' + t + '].saved'] = saved;
            }
        }
        if (Object.keys(patch).length) this.setData(patch);
        // 题干与选项里的词也要跟着生词本状态刷新。
        var cur = this.data.current;
        if (cur) {
            var qp = {};
            var st = cur.stemTokens || [];
            for (var a = 0; a < st.length; a++) {
                if (st[a].type !== 'word') continue;
                var s1 = !!this.savedMap[st[a].lower];
                if (st[a].saved !== s1) qp['current.stemTokens[' + a + '].saved'] = s1;
            }
            var ops = cur.options || [];
            for (var b = 0; b < ops.length; b++) {
                var ot = ops[b].tokens || [];
                for (var c = 0; c < ot.length; c++) {
                    if (ot[c].type !== 'word') continue;
                    var s2 = !!this.savedMap[ot[c].lower];
                    if (ot[c].saved !== s2) qp['current.options[' + b + '].tokens[' + c + '].saved'] = s2;
                }
            }
            if (Object.keys(qp).length) this.setData(qp);
        }
        this.setData({ savedCount: Object.keys(this.savedMap).length });
    },

    buildQuestionView: function () {
        var q = this.questions[this.qIndex];
        if (!q) return;
        var picked = this.answerList[this.qIndex] || '';
        var judged = !!this.judgedList[this.qIndex];
        var opts = [];
        for (var i = 0; i < 4; i++) {
            var letter = exam.LETTERS.charAt(i);
            var cls = 'opt';
            if (picked === letter) cls += ' opt-picked';
            if (judged) {
                if (letter === q.answer) cls += ' opt-right';
                else if (picked === letter) cls += ' opt-wrong';
                else cls += ' opt-dim';
            }
            opts.push({
                letter: letter,
                text: q.options[i],
                tokens: textTokens(q.options[i], this.savedMap),
                cls: cls
            });
        }
        var answered = 0;
        for (var k = 0; k < this.answerList.length; k++) if (this.answerList[k]) answered += 1;
        this.explainSeq += 1;   // 切题后作废上一个 AI 讲解请求
        this.setData({
            current: {
                no: q.no,
                stem: q.stem,
                stemTokens: textTokens(q.stem, this.savedMap),
                options: opts,
                index: this.qIndex + 1,
                total: this.questions.length,
                judged: judged,
                picked: picked,
                right: !!this.correctList[this.qIndex],
                answer: q.answer
            },
            qIndex: this.qIndex,
            answeredCount: answered,
            progressPercent: Math.round(answered * 100 / this.questions.length),
            explainData: null,
            explainOffline: false,
            explainLoading: false
        });
    },

    switchTab: function (e) {
        var t = e.currentTarget.dataset.tab;
        if (!t) return;
        this.setData({ tab: t });
        wx.pageScrollTo({ scrollTop: 0, duration: 200 });
    },

    switchPractice: function () {
        if (this.data.answeredCount > 0) {
            wx.showToast({ title: '已开始作答，本轮不能切换模式', icon: 'none' });
            return;
        }
        var next = !this.data.practiceMode;
        this.setData({ practiceMode: next });
        wx.showToast({
            title: next ? '练习模式 · 即时看解析' : '考试模式 · 交卷后统一判分',
            icon: 'none', duration: 1600
        });
    },

    chooseOption: function (e) {
        var self = this;
        var letter = e.currentTarget.dataset.letter;
        if (!letter || this.data.finished) return;
        var q = this.questions[this.qIndex];
        if (this.data.practiceMode && this.judgedList[this.qIndex]) return;
        this.answerList[this.qIndex] = letter;
        var right = letter === q.answer;
        if (this.data.practiceMode) {
            this.judgedList[this.qIndex] = true;
            this.correctList[this.qIndex] = right;
            if (right) exam.clearWrong(this.paper.id, q.no);
            else exam.recordWrong(this.paper.id, q.no, letter);
        }
        this.saveDraft();
        this.buildQuestionView();
        if (this.data.practiceMode && !right) this.loadExplain();
        if (this.data.practiceMode && right) {
            wx.showToast({ title: '答对了', icon: 'none', duration: 900 });
        }
    },

    prevQuestion: function () {
        if (this.qIndex <= 0) return;
        this.qIndex -= 1;
        this.buildQuestionView();
        wx.pageScrollTo({ scrollTop: 0, duration: 180 });
    },

    nextQuestion: function () {
        if (this.qIndex >= this.questions.length - 1) return;
        this.qIndex += 1;
        this.buildQuestionView();
        wx.pageScrollTo({ scrollTop: 0, duration: 180 });
    },

    saveDraft: function () {
        var answers = {};
        for (var i = 0; i < this.questions.length; i++) {
            if (this.answerList[i]) answers[String(this.questions[i].no)] = this.answerList[i];
        }
        exam.saveProgress(this.paper.id, {
            answers: answers,
            finished: false,
            practice: this.data.practiceMode,
            total: this.questions.length,
            correct: 0,
            seconds: Math.floor((Date.now() - this.startAt) / 1000)
        });
    },

    submit: function () {
        var self = this;
        var correct = 0;
        var rows = [];
        for (var i = 0; i < this.questions.length; i++) {
            var q = this.questions[i];
            var picked = this.answerList[i] || '—';
            var right = picked === q.answer;
            if (right) correct += 1;
            if (!this.data.practiceMode) {
                if (right) exam.clearWrong(this.paper.id, q.no);
                else exam.recordWrong(this.paper.id, q.no, picked);
            }
            rows.push({
                no: q.no,
                picked: picked,
                answer: q.answer,
                right: right,
                cls: right ? 'res-right' : 'res-wrong',
                stem: q.stem
            });
        }
        var seconds = Math.floor((Date.now() - this.startAt) / 1000);
        exam.saveProgress(this.paper.id, {
            answers: (function () {
                var a = {};
                for (var j = 0; j < self.questions.length; j++) {
                    a[String(self.questions[j].no)] = self.answerList[j] || '';
                }
                return a;
            })(),
            finished: true,
            total: this.questions.length,
            correct: correct,
            seconds: seconds
        });
        progressUtil.markRead(this.paper.id);
        if (this.timer) clearInterval(this.timer);
        this.setData({
            finished: true,
            tab: 'question',
            result: {
                correct: correct,
                total: this.questions.length,
                percent: Math.round(correct * 100 / this.questions.length),
                seconds: clockText(seconds),
                rows: rows,
                comment: this.resultComment(correct, this.questions.length)
            }
        });
        wx.pageScrollTo({ scrollTop: 0, duration: 200 });
    },

    resultComment: function (correct, total) {
        var p = correct / total;
        if (p === 1) return '全对，这篇可以吃透了，试试下一年。';
        if (p >= 0.8) return '很稳，重点看看错的那道题的定位句。';
        if (p >= 0.6) return '及格线附近，建议回原文逐题核对同义改写。';
        return '先别急着刷下一篇，把这篇的原文和错题解析过一遍。';
    },

    loadExplain: function () {
        var self = this;
        var q = this.questions[this.qIndex];
        if (!q) return;
        var seq = ++this.explainSeq;
        this.setData({ explainLoading: true, explainData: null, explainOffline: false });
        exam.explain(this.paper, q).then(function (res) {
            if (seq !== self.explainSeq) return;
            self.setData({ explainLoading: false, explainData: res.data, explainOffline: false });
        }).catch(function () {
            if (seq !== self.explainSeq) return;
            self.setData({
                explainLoading: false,
                explainData: exam.offlineExplain(q),
                explainOffline: true
            });
        });
    },

    translationComplete: function (list) {
        if (!list || list.length !== this.paper.paragraphs.length) return false;
        for (var i = 0; i < list.length; i++) if (!list[i]) return false;
        return true;
    },

    toggleTranslation: function () {
        if (this.data.showZh) {
            this.setData({ showZh: false });
            return;
        }
        // 生成还在后台跑时，再点只是展开，不重复发起请求。
        if (this.data.translating) {
            this.setData({ showZh: true });
            return;
        }
        if (this.translationComplete(this.zhCache)) {
            this.applyTranslation(this.zhCache);
            return;
        }
        this.startTranslation(null);
    },

    // 分段并行生成：每组完成立刻回填，用户不必等整篇译文。
    startTranslation: function (only) {
        var self = this;
        if (this.data.translating) return;
        var total = this.paper.paragraphs.length;
        var base = (this.zhCache && this.zhCache.length === total) ? this.zhCache.slice() : null;
        var filled = 0;
        if (base) {
            for (var b = 0; b < base.length; b++) if (base[b]) filled += 1;
        }
        this.setData({
            showZh: true,
            translating: true,
            zhDone: filled,
            zhTotal: total,
            zhMissing: [],
            zhMissingCount: 0,
            zhShowRetry: false
        });
        exam.translate(this.paper, function (partial, done) {
            if (!self.pageAlive) return;
            self.zhCache = partial.slice();
            var patch = { zhDone: done };
            for (var i = 0; i < total; i++) {
                patch['paragraphs[' + i + '].zh'] = partial[i] || '';
            }
            self.setData(patch);
        }, { base: base, only: only || null }).then(function (res) {
            if (!self.pageAlive) return;
            self.zhCache = res.data.slice();
            self.setData({
                translating: false,
                zhDone: total - res.missing.length,
                zhMissing: res.missing,
                zhMissingCount: res.missing.length,
                zhShowRetry: res.missing.length > 0
            });
            if (!res.missing.length && !res.cached) {
                wx.showToast({ title: '全文译文已就绪', icon: 'none', duration: 1200 });
            }
        }).catch(function () {
            if (!self.pageAlive) return;
            var miss = [];
            for (var i = 0; i < total; i++) {
                if (!self.data.paragraphs[i].zh) miss.push(i);
            }
            self.setData({
                translating: false,
                zhMissing: miss,
                zhMissingCount: miss.length,
                zhShowRetry: miss.length > 0
            });
            wx.showToast({ title: '译文生成失败，点重试再试一次', icon: 'none', duration: 1800 });
        });
    },

    retryTranslation: function () {
        if (!this.data.zhMissing.length || this.data.translating) return;
        this.startTranslation(this.data.zhMissing);
    },

    applyTranslation: function (list) {
        var patch = {
            showZh: true, translating: false, zhDone: list.length,
            zhMissing: [], zhMissingCount: 0, zhShowRetry: false
        };
        for (var i = 0; i < this.paper.paragraphs.length; i++) {
            patch['paragraphs[' + i + '].zh'] = list[i] || '';
        }
        this.setData(patch);
    },

    // ---------- 点词词卡 ----------
    onTokenTap: function (e) {
        var p = Number(e.currentTarget.dataset.p);
        var t = Number(e.currentTarget.dataset.t);
        var token = this.data.paragraphs[p] && this.data.paragraphs[p].tokens[t];
        if (!token || token.type !== 'word') return;
        // 按下不再涂色（先看手势方向），所以勾画模式下点词可以安全地
        // toggle 单个词，横向划过才是连续勾画；两者不会互相抵消。
        if (this.data.markMode) {
            this.toggleWordMark(p, t);
            return;
        }
        this.openWordSheet(token.lower);
    },

    // 题干里的单词：直接点开词卡（题干本身没有点击行为，不影响作答）。
    onQuestionTokenTap: function (e) {
        var w = e.currentTarget.dataset.w;
        if (w) this.openWordSheet(w);
    },

    // 选项里的单词：改用长按查词，单击仍然冒泡到 .opt 正常选答案。
    onQuestionLongPress: function (e) {
        var w = e.currentTarget.dataset.w;
        if (!w) return;
        try { wx.vibrateShort({ type: 'light' }); } catch (err) { /* 降级 */ }
        this.openWordSheet(w);
    },

    openWordSheet: function (word) {
        var gloss = articleUtil.lookupWord(word);
        this.setData({
            sheetShow: true,
            sheetWord: word,
            sheetPhonetic: gloss ? gloss.phonetic : '',
            sheetMeaning: gloss ? gloss.meaning : '这个词正在补充释义，可先加入生词本。',
            sheetHasGloss: !!gloss,
            sheetSaved: store.isSaved(word)
        });
    },

    closeSheet: function () {
        this.setData({ sheetShow: false });
    },

    toggleSave: function () {
        var w = this.data.sheetWord;
        if (!w) return;
        var gloss = articleUtil.lookupWord(w);
        var res = store.toggleWord(w, {
            phonetic: gloss ? gloss.phonetic : '',
            meaning: gloss ? gloss.meaning : '',
            sourceId: this.paper.id,
            sourceTitle: this.paper.titleZh
        });
        this.savedMap = store.getMap();
        this.setData({ sheetSaved: res.saved });
        this.applySavedMap();
        wx.showToast({ title: res.saved ? '已加入生词本' : '已移出生词本', icon: 'none', duration: 1200 });
    },

    speakSheetWord: function () {
        if (this.speech && this.data.sheetWord) this.speech.speakWord(this.data.sheetWord);
    },

    findArticlesForWord: function () {
        var app = getApp();
        app.globalData.pendingSearchWord = this.data.sheetWord;
        this.setData({ sheetShow: false });
        wx.switchTab({ url: '/pages/search/search' });
    },

    // ---------- 朗读 ----------
    toggleRead: function () {
        var self = this;
        var state = this.speech.getState();
        if (state === 'playing') { this.speech.pause(); return; }
        if (state === 'paused') { this.speech.resume(); return; }
        var queue = articleUtil.buildReadingQueue({ paragraphs: this.paper.paragraphs });
        this.speech.setRate(RATES[this.rateIndex].value);
        this.speech.start(queue, {
            onChange: function (item, index, total) {
                if (!item) return;
                var patch = {
                    currentSentence: item.text,
                    speechIndex: index + 1,
                    speechTotal: total,
                    playingParagraph: item.paragraph
                };
                self.setData(patch);
                self.highlightParagraph(item.paragraph);
            },
            onWord: function () {},
            onMode: function (label, degraded) {
                self.setData({ speechMode: label });
                if (degraded) wx.showToast({ title: '整句朗读暂不可用，已切换逐词', icon: 'none' });
            },
            onState: function (s) {
                self.setData({ speechState: s });
                if (s === 'idle') self.highlightParagraph(-1);
            },
            onError: function (msg) {
                self.setData({ speechState: 'idle' });
                wx.showModal({ title: '朗读失败', content: String(msg || '音频加载失败'), showCancel: false });
            },
            onFinish: function () {
                self.setData({ speechState: 'idle', currentSentence: '' });
                self.highlightParagraph(-1);
            }
        });
    },

    highlightParagraph: function (p) {
        var patch = {};
        var paras = this.data.paragraphs;
        for (var i = 0; i < paras.length; i++) {
            var on = i === p;
            if (paras[i].reading !== on) patch['paragraphs[' + i + '].reading'] = on;
        }
        if (Object.keys(patch).length) this.setData(patch);
    },

    stopRead: function () {
        if (this.speech) this.speech.stop();
        this.setData({ speechState: 'idle', currentSentence: '' });
        this.highlightParagraph(-1);
    },

    changeRate: function () {
        this.rateIndex = (this.rateIndex + 1) % RATES.length;
        if (this.speech) this.speech.setRate(RATES[this.rateIndex].value);
        this.setData({ rateLabel: RATES[this.rateIndex].label });
        wx.showToast({ title: '语速 ' + RATES[this.rateIndex].label, icon: 'none', duration: 900 });
    },

    // ---------- 结算后动作 ----------
    retry: function () {
        this.answerList = this.questions.map(function () { return ''; });
        this.judgedList = this.questions.map(function () { return false; });
        this.correctList = this.questions.map(function () { return false; });
        this.qIndex = 0;
        this.startAt = Date.now();
        var self = this;
        if (this.timer) clearInterval(this.timer);
        this.timer = setInterval(function () {
            self.setData({ elapsed: clockText((Date.now() - self.startAt) / 1000) });
        }, 1000);
        exam.saveProgress(this.paper.id, { answers: {}, finished: false, total: this.questions.length, correct: 0, seconds: 0 });
        this.setData({ finished: false, result: null, tab: 'passage', elapsed: '00:00' });
        this.buildQuestionView();
        wx.pageScrollTo({ scrollTop: 0, duration: 200 });
    },

    nextPaper: function () {
        var rec = exam.recommend();
        var suffix = this.bank === 'cet4' ? '&bank=cet4' : '';
        if (this.bank === 'cet6') suffix = '&bank=cet6';
        if (rec && rec.paper && rec.paper.id !== this.paper.id) {
            wx.redirectTo({ url: '/pages/quiz/quiz?id=' + rec.paper.id + suffix });
            return;
        }
        var all = exam.papers;
        var idx = -1;
        for (var i = 0; i < all.length; i++) if (all[i].id === this.paper.id) { idx = i; break; }
        var next = all[(idx + 1) % all.length];
        wx.redirectTo({ url: '/pages/quiz/quiz?id=' + next.id + suffix });
    },

    goExamHome: function () {
        var home = this.bank === 'cet4' ? '/pages/cet4/cet4' : '/pages/exam/exam';
        if (this.bank === 'cet6') home = '/cet6Data/pages/cet6/cet6';
        wx.navigateBack({ fail: function () { wx.navigateTo({ url: home }); } });
    }
});

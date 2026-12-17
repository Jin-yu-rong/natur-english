// 单词书页 v3：考试大纲全量词书 / 8 档真题频次 / 斩词 / 按书包按需加载。
// 一个 tabBar 页面内四种视图（书架 / 背诵 / 快复 / 读文章）；页内不再放第二条 bar，
// 改由「系统头像吉祥物」全屏拖动 + 点开四功能菜单切换，避免与原生 tabBar 叠在一起。
// 释义、音标、例句全部来自构建期真值源；本页不生成任何知识内容。
// 原有生词本（pages/words + utils/store.js）完全不改；快速复习只读它的到期队列。
var packUtil = require('../../utils/pack.js');
var wb = require('../../utils/wordbook.js');
var speechUtil = require('../../utils/speech.js');
var articleUtil = require('../../utils/article.js');
var daily = require('../../utils/daily.js');

var PET_SIZE = 56;      // px，与 wordbook.wxss 的 .wb-pet 一致
var MENU_W = 176;       // px，与 .wb-pet-menu 一致
var MENU_H = 306;       // px，IDE 实测菜单高约 300.2px，留 6px 余量用于避免越界

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// 例句切成 [前文 / 命中词 / 后文]，三段拼回必须逐字等于原句。
function highlight(sentence, forms) {
    if (!forms || !forms.length) return [{ t: sentence, hit: false }];
    var re = new RegExp('(^|[^A-Za-z])(' + forms.map(escapeRe).join('|') + ')(?=$|[^A-Za-z])', 'i');
    var m = re.exec(sentence);
    if (!m) return [{ t: sentence, hit: false }];
    var at = m.index + m[1].length;
    var end = at + m[2].length;
    return [
        { t: sentence.slice(0, at), hit: false },
        { t: sentence.slice(at, end), hit: true },
        { t: sentence.slice(end), hit: false }
    ];
}

Page({
    data: {
        view: 'shelf',
        ready: false,
        loadFailed: false,
        books: [],
        bookCount: 0,
        activeBook: '',
        activeName: '',
        activeColor: '#5b6cff',
        activeTint: '#e9edff',
        todayCount: 0,
        todayPercent: 0,
        goal: 10,
        streak: 0,
        learnedTotal: 0,
        levelTip: '',
        // 8 档筛选
        levels: [],
        levelFilter: 'all',
        levelName: '全部',
        // 斩词
        choppedCount: 0,
        choppedList: [],
        showChopped: false,
        // 背诵
        word: '',
        phoneticText: '',
        meaning: '',
        facts: '',
        wfsLines: [],
        hasWfs: false,
        cardLevel: '',
        cardLevelName: '',
        cardHits: 0,
        cardSource: '',
        examples: [],
        exCount: 0,
        cardIndex: 0,
        cardTotal: 0,
        percent: 0,
        showBack: false,
        cardDone: false,
        reviewRound: false,
        roundText: '',
        // 快复 / 读文章
        quickList: [],
        quickCount: 0,
        quickBooks: 0,
        quickNotebook: 0,
        reviewList: [],
        reviewCount: 0,
        tabs: [
            { id: 'shelf', icon: '书', label: '书架' },
            { id: 'recite', icon: '背', label: '背诵' },
            { id: 'quick', icon: '快', label: '快复' },
            { id: 'article', icon: '读', label: '读文章' }
        ],
        // 可全屏拖动的吉祥物 + 点开的四功能菜单
        petX: 0,
        petY: 0,
        petOpen: false,
        petMenuX: 0,
        petMenuY: 0,
        showInfo: false,
        // 单词书专属配色：只改 --wb-* 局部变量，不与做题页主题重合
        theme: 'sky',
        themes: [
            { id: 'sky', name: '晴空', swatch: 'linear-gradient(135deg,#5b6cff,#7b6bff)' },
            { id: 'mint', name: '薄荷', swatch: 'linear-gradient(135deg,#18a98c,#46c9a3)' },
            { id: 'peach', name: '暖杏', swatch: 'linear-gradient(135deg,#ef7a54,#f5a06c)' },
            { id: 'violet', name: '暮紫', swatch: 'linear-gradient(135deg,#8163e8,#a785f2)' }
        ]
    },

    onLoad: function () {
        this.speech = speechUtil.createSpeech();
        this.initPet();                     // 复用既有进度 key 内的 ui 字段
        this.renderShelf();                 // 主包元数据同步可读，首屏不等分包
        var self = this;
        this.ensurePack().then(function () {
            self.setData({ ready: true, loadFailed: false });
            self.renderShelf();
            return self.ensureBook(self.data.activeBook);
        }).catch(function () {
            self.setData({ loadFailed: true });
        });
    },

    onShow: function () {
        if (!wb.ready()) return;
        this.renderShelf();
        if (this.data.view === 'quick') this.renderQuick();
        if (this.data.view === 'article') this.renderReview();
    },

    onUnload: function () {
        if (this.speech) this.speech.destroy();
    },

    // ---------- 吉祥物：全屏拖动 + 四功能菜单（替换原页内 bar） ----------
    windowBox: function () {
        var sys = {};
        try { sys = wx.getSystemInfoSync() || {}; } catch (e) { /* 降级 */ }
        return { w: sys.windowWidth || 390, h: sys.windowHeight || 671 };
    },

    initPet: function () {
        var box = this.windowBox();
        var ui = wb.uiState() || {};
        var saved = ui.pet;
        var x = saved && typeof saved.x === 'number' ? saved.x : box.w - PET_SIZE - 18;
        var y = saved && typeof saved.y === 'number' ? saved.y : box.h - PET_SIZE - 132;
        x = Math.max(8, Math.min(box.w - PET_SIZE - 8, x));
        y = Math.max(8, Math.min(box.h - PET_SIZE - 8, y));
        this.setData({ petX: x, petY: y, theme: ui.theme || 'sky' });
    },

    computePetMenu: function () {
        var box = this.windowBox();
        var x = this.data.petX > box.w / 2
            ? this.data.petX - MENU_W - 8
            : this.data.petX + PET_SIZE + 8;
        x = Math.max(8, Math.min(box.w - MENU_W - 8, x));
        var y = this.data.petY > box.h / 2
            ? this.data.petY - MENU_H + PET_SIZE
            : this.data.petY;
        y = Math.max(8, Math.min(box.h - MENU_H - 8, y));
        return { x: x, y: y };
    },

    onPetStart: function (event) {
        if (!event.touches || !event.touches[0]) return;
        var t = event.touches[0];
        this.petDrag = {
            sx: t.clientX, sy: t.clientY,
            ox: this.data.petX, oy: this.data.petY,
            moved: false
        };
        if (this.data.petOpen) this.setData({ petOpen: false, showInfo: false });
    },

    onPetMove: function (event) {
        var d = this.petDrag;
        if (!d || !event.touches || !event.touches[0]) return;
        var t = event.touches[0];
        var dx = t.clientX - d.sx, dy = t.clientY - d.sy;
        if (!d.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
        d.moved = true;
        var box = this.windowBox();
        this.setData({
            petX: Math.max(8, Math.min(box.w - PET_SIZE - 8, d.ox + dx)),
            petY: Math.max(8, Math.min(box.h - PET_SIZE - 8, d.oy + dy))
        });
    },

    onPetEnd: function () {
        var d = this.petDrag;
        if (!d) return;
        this.petDrag = null;
        if (!d.moved) return;               // 轻点交给 bindtap 开菜单
        wb.saveUi({ pet: { x: this.data.petX, y: this.data.petY } });
    },

    onPetTap: function () {
        if (this.petDrag && this.petDrag.moved) return;
        if (this.data.petOpen) { this.setData({ petOpen: false }); return; }
        var p = this.computePetMenu();
        this.setData({ petOpen: true, petMenuX: p.x, petMenuY: p.y, showInfo: false });
    },

    closePet: function () { this.setData({ petOpen: false }); },

    onPetTab: function (event) {
        var id = event.currentTarget.dataset.id;
        this.setData({ petOpen: false, showInfo: false });
        this.switchByView(id);
    },

    onTheme: function (event) {
        var id = event.currentTarget.dataset.id;
        var ok = this.data.themes.some(function (t) { return t.id === id; });
        if (!ok || id === this.data.theme) return;
        this.setData({ theme: id });
        wb.saveUi({ theme: id });
    },

    openInfo: function () { this.setData({ showInfo: true, petOpen: false }); },
    closeInfo: function () { this.setData({ showInfo: false }); },

    // 词书数据分 3 片并发拉取；书本元数据在主包，首屏不等这里。
    ensurePack: function () {
        return packUtil.ensureWordbook().then(function () {
            if (!wb.ready()) throw new Error('词书数据未注入');
            return true;
        });
    },

    // 单本书完整词卡在独立分包，选中哪本才加载哪本。
    ensureBook: function (bookId) {
        var id = bookId || this.data.activeBook || (wb.catalog()[0] || {}).id;
        if (!id) return Promise.resolve(0);
        return packUtil.ensureBook(id);
    },

    retryPack: function () {
        var self = this;
        this.setData({ loadFailed: false });
        this.ensurePack().then(function () {
            self.setData({ ready: true });
            return self.ensureBook(self.data.activeBook);
        }).then(function () {
            self.renderShelf();
            self.renderLevels();
            self.switchByView(self.data.view);
        }).catch(function () {
            self.setData({ loadFailed: true });
            wx.showToast({ title: '资料包还没就绪，请稍后再试', icon: 'none' });
        });
    },

    // ---------- 书架 ----------
    renderShelf: function () {
        var prog = wb.readProgress();
        var books = wb.catalog().map(function (b) {
            var st = wb.statOf(b.id, prog);
            var lv = b.levels || {};
            return {
                id: b.id, name: b.name, en: b.en, icon: b.icon, glyph: b.glyph,
                color: b.color, tint: b.tint, desc: b.desc, criteria: b.criteria,
                learned: st.learned, total: st.total, percent: st.percent,
                chopped: st.chopped, streak: st.streak, done: st.done,
                levelSummary: b.levelSummary || ''
            };
        });
        var active = prog.activeBook || (books[0] && books[0].id) || '';
        var learned = wb.learnedSet(prog), chopped = prog.chopped || {};
        Object.keys(chopped).forEach(function (w) { delete learned[w]; });
        var learnedTotal = Object.keys(learned).length;
        var st = active ? wb.statOf(active, prog) : { streak: 0 };
        this.setData({
            books: books,
            bookCount: books.length,
            activeBook: active,
            goal: wb.DAILY_GOAL,
            todayCount: prog.today.count || 0,
            todayPercent: Math.min(100, Math.round((prog.today.count || 0) * 100 / wb.DAILY_GOAL)),
            streak: st.streak || 0,
            learnedTotal: learnedTotal,
            choppedCount: Object.keys(chopped).length
        });
    },

    // 8 档 chips：全部 + 8 档，数量取自主包元数据（构建期算好）。
    renderLevels: function () {
        var defs = wb.levelDefs();
        var stat = wb.levelStatOf(this.data.activeBook);
        var list = [{ id: 'all', name: '全部', count: 0 }];
        var total = 0;
        for (var i = 0; i < defs.length; i++) {
            var n = stat[defs[i].id] || 0;
            total += n;
            list.push({ id: defs[i].id, name: defs[i].name, count: n });
        }
        list[0].count = total;
        this.setData({ levels: list });
    },

    chooseBook: function (event) {
        var id = event.currentTarget.dataset.id;
        if (!id) return;
        var self = this;
        wx.showLoading({ title: '词书加载中', mask: false });
        this.ensurePack().then(function () { return self.ensureBook(id); }).then(function () {
            wx.hideLoading();
            var b = wb.bookById(id);
            var prog = wb.readProgress();
            prog.activeBook = id;
            wb.writeProgress(prog);
            self.setData({
                activeBook: id,
                activeName: b ? b.name : '',
                activeColor: b ? b.color : '#5b6cff',
                activeTint: b ? b.tint : '#e9edff',
                view: 'recite', levelFilter: 'all', levelName: '全部'
            });
            self.renderLevels();
            self.renderShelf();
            self.renderCard(wb.nextWord(id, prog, '', 'all'), prog);
        }).catch(function () {
            wx.hideLoading();
            wx.showToast({ title: '词书资料加载中，稍等一下再点', icon: 'none' });
        });
    },

    // ---------- 背诵：先只看词，想起后再翻面 ----------
    renderCard: function (word, prog) {
        var p = prog || wb.readProgress();
        var bookId = this.data.activeBook;
        var level = this.data.levelFilter;
        var words = wb.bookWords(bookId, level);
        var chopped = wb.choppedSet(p);
        if (!word || chopped[word] || !wb.card(word)) {
            this.setData({ cardDone: true, word: '', examples: [], exCount: 0 });
            return;
        }
        var c = wb.card(word);
        // 权威词典词形表（逐字），与用于例句高亮的语料命中词形是两回事，不能混用。
        var wfsLines = (c.wfs || []).map(function (x, i) {
            return { id: i, name: x.name, value: x.value };
        });
        // 例句按当前词书对应的考试类型选取，未在该类型真题出现的词只给有道例句。
        var examples = wb.examplesOf(bookId, word, 2).map(function (e, i) {
            return {
                idx: i, d: e.d || '', t: e.t || '', pi: e.pi || 0,
                kind: e.kind || '', bank: e.bank || '',
                cn: e.c || '', src: e.src || '',
                canGo: !!e.d,
                short: (e.t || e.src || '').length > 34 ? (e.t || e.src || '').slice(0, 34) + '…' : (e.t || e.src || ''),
                parts: highlight(e.s, c.forms),
                sentence: e.s
            };
        });
        var idx = words.indexOf(word);
        var lv = wb.levelOf(bookId, word);
        var lvName = '';
        var defs = wb.levelDefs();
        for (var k = 0; k < defs.length; k++) if (defs[k].id === lv) lvName = defs[k].name;
        var hc = wb.hitsOf(bookId, c);
        var hasReal = examples.some(function (x) { return !!x.d; });
        var realName = bookId === 'kaoyan' ? '考研英语一真题'
            : (bookId === 'cet4' ? 'CET-4 真题' : 'CET-6 真题');
        var cardSource;
        if (bookId === 'cet6') {
            cardSource = '词书频次按冻结语料统计，故记「未出现」；CET-6 的 140 篇真题在首页「六级真题」专题单独练习；释义 / 音标与例句取自有道词典';
        } else if (hasReal) {
            cardSource = '释义 / 音标：有道词典（内置）｜例句：' + realName + '原文 + 有道双语例句';
        } else if (examples.length) {
            cardSource = '该词未在' + realName + '中出现；释义 / 音标：有道词典，例句：有道双语例句';
        } else {
            cardSource = '词典未收录该词例句，页面明示不编造；释义取自内置词典';
        }
        var learned = (p.books[bookId] || {}).learned || {};
        var doneN = 0;
        for (var j = 0; j < words.length; j++) if (!chopped[words[j]] && !learned[words[j]]) doneN++;
        var pos = idx >= 0 ? idx + 1 : 1;
        var review = doneN === 0;   // 该档已无待学词 → 自动进入可循环的复习轮
        this.setData({
            cardDone: false,
            word: word,
            phoneticText: c.ph ? c.ph : '音标暂缺',
            meaning: c.mean || '词典未收录该词释义',
            facts: (hc ? '在对应真题中出现 ' + hc + ' 次' : '对应考试真题中未出现'),
            wfsLines: wfsLines,
            hasWfs: wfsLines.length > 0,
            cardLevel: lv,
            cardLevelName: lvName || '未分级',
            cardHits: hc,
            cardSource: cardSource,
            examples: examples,
            exCount: examples.length,
            cardIndex: pos,
            cardTotal: words.length,
            percent: words.length ? Math.round((words.length - doneN) * 100 / words.length) : 0,
            reviewRound: review,
            roundText: review
                ? '复习轮 · 已过完一轮，可一直循环'
                : '第 ' + pos + ' / ' + words.length + ' 词',
            showBack: false
        });
    },

    flipCard: function () { this.setData({ showBack: !this.data.showBack }); },

    // 手动翻词：相邻词不受已学状态影响，可回看学过的词；评分按钮仍走 nextWord 自动推进。
    moveCard: function (delta) {
        var prog = wb.readProgress();
        var word = wb.stepWord(this.data.activeBook, prog, this.data.word, delta, this.data.levelFilter);
        if (!word) {
            wx.showToast({ title: '这一档没有可翻的词了', icon: 'none' });
            return;
        }
        this.renderCard(word, prog);
    },
    prevCard: function () { this.moveCard(-1); },
    nextCard: function () { this.moveCard(1); },
    noop: function () {},

    speakWord: function (event) {
        var word = event.currentTarget.dataset.word || this.data.word;
        if (this.speech && word) this.speech.speakWord(word);
    },

    grade: function (event) {
        var level = event.currentTarget.dataset.level;
        var word = this.data.word;
        if (!word || !level) return;
        var bookId = this.data.activeBook;
        var prog = wb.grade(bookId, word, level);
        this.renderCard(wb.nextWord(bookId, prog, word, this.data.levelFilter), prog);
        this.setData({
            todayCount: prog.today.count || 0,
            todayPercent: Math.min(100, Math.round((prog.today.count || 0) * 100 / wb.DAILY_GOAL)),
            streak: (wb.statOf(bookId, prog)).streak || 0
        });
        this.renderShelf();
    },

    // 斩：非常熟的词永久退出背诵 / 快复 / 进度分母 / 文章命中统计。
    chopWord: function () {
        var word = this.data.word;
        if (!word) return;
        var prog = wb.chop(word);
        var self = this;
        wx.showToast({ title: '已斩掉 ' + word, icon: 'none', duration: 1200 });
        this.renderCard(wb.nextWord(this.data.activeBook, prog, word, this.data.levelFilter), prog);
        this.setData({
            choppedCount: Object.keys(prog.chopped || {}).length,
            choppedList: wb.choppedList(prog)
        });
        this.renderShelf();
        this.renderLevels();
    },

    toggleChopped: function () {
        var show = !this.data.showChopped;
        this.setData({ showChopped: show, choppedList: show ? wb.choppedList() : [] });
    },

    restoreWord: function (event) {
        var word = event.currentTarget.dataset.word;
        if (!word) return;
        var prog = wb.restore(word);
        this.setData({
            choppedCount: Object.keys(prog.chopped || {}).length,
            choppedList: wb.choppedList(prog)
        });
        this.renderShelf();
        this.renderLevels();
        wx.showToast({ title: '已放回 ' + word, icon: 'none', duration: 1200 });
    },

    onLevel: function (event) {
        var id = event.currentTarget.dataset.id || 'all';
        var defs = wb.levelDefs(), name = '全部';
        for (var i = 0; i < defs.length; i++) if (defs[i].id === id) name = defs[i].name;
        var self = this;
        this.setData({ levelFilter: id, levelName: name });
        this.ensureBook(this.data.activeBook).then(function () {
            var prog = wb.readProgress();
            self.renderCard(wb.nextWord(self.data.activeBook, prog, '', id), prog);
        }).catch(function () {
            wx.showToast({ title: '词书资料加载中', icon: 'none' });
        });
    },

    // ---------- 快速复习 ----------
    renderQuick: function () {
        var q = wb.quickList(null, 30);
        var list = q.list.map(function (x) { x.open = false; return x; });
        this.setData({
            quickList: list, quickCount: list.length,
            quickBooks: q.wordbookCount, quickNotebook: q.notebookCount
        });
    },

    toggleQuick: function (event) {
        var idx = event.currentTarget.dataset.idx;
        var item = this.data.quickList[idx];
        if (!item) return;
        var patch = {};
        patch['quickList[' + idx + '].open'] = !item.open;
        this.setData(patch);
    },

    // ---------- 读文章：命中集合已排除斩词 ----------
    renderReview: function () {
        var prog = wb.readProgress();
        var learned = wb.learnedSet(prog), chopped = wb.choppedSet(prog);
        Object.keys(chopped).forEach(function (w) { delete learned[w]; });
        var list = wb.recommend(prog, 12);
        this.setData({
            reviewList: list, reviewCount: list.length,
            learnedTotal: Object.keys(learned).length,
            choppedCount: Object.keys(chopped).length
        });
    },

    goArticle: function (event) {
        var ds = event.currentTarget.dataset;
        var id = ds.id, kind = ds.kind, bank = ds.bank;
        if (!id) return;
        if (kind === 'exam') {
            wx.navigateTo({ url: '/pages/quiz/quiz?id=' + id + (bank ? '&bank=' + bank : '') });
            return;
        }
        if (id.indexOf('cloud-') === 0) {
            daily.restoreCached();
            if (!articleUtil.getArticleById(id)) {
                wx.showToast({ title: '这篇云端文章的本地缓存已清理，回首页同步后再读', icon: 'none' });
                return;
            }
        }
        wx.navigateTo({ url: '/pages/reader/reader?id=' + id });
    },

    goExampleArticle: function (event) {
        var idx = event.currentTarget.dataset.idx;
        var ex = this.data.examples[idx];
        if (!ex || !ex.canGo) return;
        this.goArticle({ currentTarget: { dataset: { id: ex.d, kind: ex.kind, bank: ex.bank } } });
    },

    // ---------- 视图切换 ----------
    onTab: function (event) { this.switchByView(event.currentTarget.dataset.id); },

    switchByView: function (view) {
        var self = this;
        if (view === 'shelf') {
            this.setData({ view: 'shelf' });
            this.renderShelf();
            return;
        }
        if (view === 'article') {
            this.ensurePack().then(function () {
                self.setData({ view: 'article' });
                self.renderReview();
            }).catch(function () {
                wx.showToast({ title: '资料包加载中', icon: 'none' });
            });
            return;
        }
        this.ensurePack().then(function () { return self.ensureBook(self.data.activeBook); }).then(function () {
            var prog = wb.readProgress();
            var bookId = prog.activeBook || self.data.activeBook || (wb.catalog()[0] || {}).id;
            var b = wb.bookById(bookId);
            self.setData({
                activeBook: bookId, activeName: b ? b.name : '',
                activeColor: b ? b.color : '#5b6cff', activeTint: b ? b.tint : '#e9edff'
            });
            self.renderLevels();
            if (view === 'recite') {
                self.setData({ view: 'recite' });
                if (!self.data.word || self.data.cardDone) {
                    self.renderCard(wb.nextWord(bookId, prog, '', self.data.levelFilter), prog);
                }
            } else {
                self.setData({ view: 'quick' });
                self.renderQuick();
            }
        }).catch(function () {
            self.setData({ view: 'shelf', loadFailed: true });
            wx.showToast({ title: '词书资料包加载中，请稍后再试', icon: 'none' });
        });
    },

    goShelf: function () { this.switchByView('shelf'); },
    goRecite: function () { this.switchByView('recite'); },
    goQuick: function () { this.switchByView('quick'); },
    goArticleView: function () { this.switchByView('article'); },
    goHome: function () { wx.switchTab({ url: '/pages/index/index' }); }
});

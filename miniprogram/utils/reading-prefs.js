// 阅读偏好：护眼背景 / 字体 / 字号 / 行距。
// 全站共用一份设置（精读页与真题页同步生效），本地持久化，运行时零网络请求。

var KEY = 'reading_prefs_v1';

// 主题色板：page 页面底、card 卡片、soft 次级块、ink 正文、sub 次要文字、
// line 分隔线、accent 强调色、dark 是否深色（决定导航栏文字色）。
var THEMES = [
    {
        id: 'default', name: '清爽白', desc: '明亮通透',
        page: '#f4f7fc', card: '#ffffff', soft: '#eef3ff',
        ink: '#2b3445', sub: '#7c879b', line: '#e8edf5', accent: '#4a76e8', dark: false
    },
    {
        id: 'sepia', name: '羊皮纸', desc: '暖色低反光',
        page: '#f2e9d7', card: '#fcf6e9', soft: '#efe2c6',
        ink: '#4a3c2a', sub: '#8d7a5c', line: '#e3d3b3', accent: '#a4762f', dark: false
    },
    {
        id: 'green', name: '豆沙绿', desc: '经典护眼',
        page: '#e7efe4', card: '#f6fbf3', soft: '#dcebd7',
        ink: '#2e4434', sub: '#718a74', line: '#d0e2cb', accent: '#3f8b5b', dark: false
    },
    {
        id: 'gray', name: '柔雾灰', desc: '中性柔和',
        page: '#eceef2', card: '#f8f9fb', soft: '#e0e4ec',
        ink: '#38414f', sub: '#77808f', line: '#d8dde6', accent: '#5b6c91', dark: false
    },
    {
        id: 'dark', name: '夜间', desc: '暗光阅读',
        page: '#1b2130', card: '#252d40', soft: '#313b52',
        ink: '#e7ecf6', sub: '#9aa7bd', line: '#3a465e', accent: '#8fb0ff', dark: true
    }
];

// 字体族：英文阅读差异最明显，中文由系统字体兜底。
var FONTS = [
    {
        id: 'sans', name: '清晰黑体',
        css: "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    },
    {
        id: 'serif', name: '经典衬线',
        css: "Georgia, 'Times New Roman', 'Songti SC', serif"
    },
    {
        id: 'mono', name: '等宽对齐',
        css: "'Courier New', Consolas, 'PingFang SC', monospace"
    }
];

var LINE_OPTIONS = [
    { label: '紧凑', value: 1.6 },
    { label: '标准', value: 1.8 },
    { label: '宽松', value: 1.95 },
    { label: '超宽', value: 2.2 }
];

var FONT_MIN = 24;
// 42 → 48：做题页正文有换行保护后还能再放大三档；横屏按短边缩回，不会溢出。
var FONT_MAX = 48;
var FONT_STEP = 2;

var DEFAULTS = {
    theme: 'default',
    font: 'sans',
    fontSize: 28,
    lineIndex: 2
};

function storageGet() {
    try {
        var v = wx.getStorageSync(KEY);
        return v && typeof v === 'object' ? v : {};
    } catch (e) { return {}; }
}

function storageSet(v) {
    try { wx.setStorageSync(KEY, v); } catch (e) { /* 存储满时静默降级 */ }
}

function clamp(n, min, max) {
    n = Number(n);
    if (isNaN(n)) return min;
    return Math.max(min, Math.min(max, n));
}

function get() {
    var saved = storageGet();
    var out = {
        theme: saved.theme || DEFAULTS.theme,
        font: saved.font || DEFAULTS.font,
        fontSize: clamp(saved.fontSize || DEFAULTS.fontSize, FONT_MIN, FONT_MAX),
        lineIndex: clamp(saved.lineIndex === 0 ? 0 : (saved.lineIndex || DEFAULTS.lineIndex), 0, LINE_OPTIONS.length - 1)
    };
    if (!themeOf(out.theme)) out.theme = DEFAULTS.theme;
    if (!fontOf(out.font)) out.font = DEFAULTS.font;
    return out;
}

function themeOf(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return null;
}

function fontOf(id) {
    for (var i = 0; i < FONTS.length; i++) if (FONTS[i].id === id) return FONTS[i];
    return null;
}

function update(patch) {
    var next = get();
    if (patch && typeof patch === 'object') {
        for (var k in patch) {
            if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
            next[k] = patch[k];
        }
    }
    if (!themeOf(next.theme)) next.theme = DEFAULTS.theme;
    if (!fontOf(next.font)) next.font = DEFAULTS.font;
    next.fontSize = clamp(next.fontSize, FONT_MIN, FONT_MAX);
    next.lineIndex = clamp(next.lineIndex, 0, LINE_OPTIONS.length - 1);
    storageSet(next);
    return view();
}

function reset() {
    storageSet({
        theme: DEFAULTS.theme,
        font: DEFAULTS.font,
        fontSize: DEFAULTS.fontSize,
        lineIndex: DEFAULTS.lineIndex
    });
    return view();
}

// 一次性摊平成页面可直接 setData 的字段。
function view() {
    var p = get();
    var t = themeOf(p.theme);
    var f = fontOf(p.font);
    return {
        theme: p.theme,
        themeName: t.name,
        themeClass: 'theme-' + p.theme,
        themeAlt: p.theme === 'default' ? '' : 'theme-alt',
        dark: t.dark,
        pageBg: t.page,
        cardBg: t.card,
        softBg: t.soft,
        textColor: t.ink,
        subColor: t.sub,
        lineColor: t.line,
        accentColor: t.accent,
        navBg: t.dark ? t.page : '#ffffff',
        font: p.font,
        fontName: f.name,
        fontCss: f.css,
        fontSize: p.fontSize,
        // 精读页原本比真题页大 4rpx，沿用这个视觉基线。
        readerFontSize: p.fontSize + 4,
        questionFontSize: p.fontSize,
        optionFontSize: p.fontSize - 2,
        lineHeight: LINE_OPTIONS[p.lineIndex].value,
        lineIndex: p.lineIndex,
        lineOptions: LINE_OPTIONS,
        themes: THEMES,
        fonts: FONTS
    };
}

module.exports = {
    THEMES: THEMES,
    FONTS: FONTS,
    LINE_OPTIONS: LINE_OPTIONS,
    FONT_MIN: FONT_MIN,
    FONT_MAX: FONT_MAX,
    FONT_STEP: FONT_STEP,
    get: get,
    view: view,
    update: update,
    reset: reset,
    themeOf: themeOf,
    fontOf: fontOf
};

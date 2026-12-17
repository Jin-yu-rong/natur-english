// 每日联网文章：云端按日期共享一篇，缺失时用大模型生成并写回云端。
// 任何一步失败都自动回退到本地内置 10 篇，保证离线可读。
var articleUtil = require('./article.js');

var TABLE = 'daily_articles';
var CACHE_PREFIX = 'daily_cloud_v1_';
var ATTEMPT_PREFIX = 'daily_gen_attempt_v1_';
var HISTORY_LIMIT = 8;
var MAX_ATTEMPTS = 2;
var GENERATE_TIMEOUT = 60000;
var GLOSS_TIMEOUT = 30000;
var GLOSS_CACHE_KEY = 'daily_gap_gloss_v1';
var GAP_ATTEMPT_PREFIX = 'daily_gap_attempt_v1_';

var TOPIC_SEEDS = [
    'urban green space and mental health',
    'how algorithms shape what we read',
    'the economics of repairing instead of replacing',
    'why bilingual people switch between selves',
    'the hidden cost of instant delivery',
    'what long-term fieldwork teaches scientists',
    'how public libraries reinvent themselves',
    'noise pollution and concentration',
    'the rise of slow journalism',
    'why adults return to handwriting',
    'small museums and local memory',
    'how drought changes daily routines',
    'the psychology of waiting in line',
    'what makes a city walkable'
];

var SYSTEM_PROMPT = [
    'You are the editor of a daily English reading column for Chinese postgraduate entrance exam (KaoYan English I) candidates.',
    'Write ONE original short essay in the style of a serious English-language magazine: academic but readable,',
    '220-280 words, exactly 4 paragraphs, with 2-3 genuinely long complex sentences containing relative clauses or adverbial clauses.',
    'Pick a fresh non-fiction topic from science, society, technology, culture, environment, psychology or education.',
    'For EACH paragraph provide an accurate, natural Simplified Chinese translation.',
    'Also provide "glossary": a JSON object whose keys are EVERY distinct English word form appearing in the four English paragraphs',
    '(lowercase, including plurals, past tense, -ing forms, function words and proper nouns), and whose values are short',
    'Simplified Chinese definitions WITH part of speech, e.g. "n. 修复，修理" or "v. 使减弱", at most 30 Chinese characters each.',
    'Do not skip common words such as the, of, and, is. If you are unsure about one word, still give a brief best-effort definition.',
    'Reply with STRICT JSON only. No markdown fences, no commentary. Exact shape:',
    '{"title":"English title","title_zh":"Chinese title","topic":"two-character Chinese topic","level":"jinjie","paragraphs":[{"en":"...","zh":"..."},{"en":"...","zh":"..."},{"en":"...","zh":"..."},{"en":"...","zh":"..."}],"glossary":{"word":"n. 中文释义"}}'
].join(' ');

// 二次补词：只翻译生成时漏掉的词形，输出量小、成功率高。
var GLOSS_SYSTEM_PROMPT = [
    'You are a bilingual dictionary editor for Chinese learners of English.',
    'The user gives a JSON array of lowercase English word forms. For EVERY word, give its part of speech and a short',
    'Simplified Chinese definition that fits general reading context (at most 30 Chinese characters).',
    'Reply with STRICT JSON only, an object mapping each EXACT input word to its definition string, e.g.',
    '{"repairing":"v. 修理，修复（repair 的现在分词）"}. No markdown fences, no commentary, no extra keys.'
].join(' ');

function pad(n) { return n < 10 ? '0' + n : '' + n; }

function keyOf(date) {
    var d = date || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function dayNumberOf(key) {
    var p = String(key).split('-');
    return Math.floor(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) / 86400000);
}

function storageGet(key, fallback) {
    try {
        var v = wx.getStorageSync(key);
        return v === '' || v === undefined || v === null ? fallback : v;
    } catch (e) { return fallback; }
}

function storageSet(key, value) {
    try { wx.setStorageSync(key, value); } catch (e) { /* 存储满时静默降级 */ }
}

function clearAttempts(key) {
    try { wx.removeStorageSync(ATTEMPT_PREFIX + key); } catch (e) { /* 清不掉也不影响重试 */ }
}

function shortText(value, limit) {
    var s = String(value || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    return s.length > limit ? s.slice(0, limit) + '…' : s;
}

function messageOf(err) {
    if (!err) return '未知错误';
    if (err.error && err.error.message) return shortText(err.error.message, 260);
    if (err.message) return shortText(err.message, 260);
    if (err.errMsg) return shortText(err.errMsg, 260);
    if (err.error_description) return shortText(err.error_description, 260);
    return shortText(String(err), 260);
}

function codeOf(err) {
    if (!err) return '';
    if (err.error && err.error.code !== undefined) return String(err.error.code);
    if (err.code !== undefined) return String(err.code);
    return '';
}

function statusOf(err) {
    if (!err) return 0;
    return Number(err.status || err.statusCode || 0) || 0;
}

function gatewayOf(endpoint) {
    var m = String(endpoint || '').match(/^(https?:\/\/[^/]+)/i);
    return m ? m[1] : '云服务网关地址';
}

// 平台模型目录会动态调整（2026-11 起首位 auto / hy4 均为 onlyReasoning）。
// 生成「严格 JSON 的短文」不需要推理链：优先选普通文本模型，避免 reasoning
// 模型强制思考带来的 temperature 拒绝、正文被 thinking 挤掉或 JSON 解析失败。
// 只有目录里全是 reasoning 模型时才退回第一个可用项，向后兼容。
function pickTextModel(models) {
    var list = Array.isArray(models) ? models : ((models && models.data) || []);
    var fallback = null;
    for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (!m || m.disabled === true || m.enabled === false || !m.id) continue;
        if (!fallback) fallback = m;
        if (m.onlyReasoning !== true) return m;
    }
    return fallback;
}

// 真机现场信息：用于确认用户打开的是哪个 AppID、哪种版本、请求的是哪个网关。
function runtimeMeta(key, endpoint) {
    var appid = '未知';
    var envVersion = '未知';
    try {
        var info = wx.getAccountInfoSync && wx.getAccountInfoSync();
        var mp = info && info.miniProgram;
        if (mp) {
            appid = mp.appId || appid;
            envVersion = mp.envVersion || envVersion;
        }
    } catch (e) { /* 基础库不支持时保留未知 */ }
    return {
        day: key,
        appid: appid,
        envVersion: envVersion,
        gateway: gatewayOf(endpoint)
    };
}

function diagnoseError(err, endpoint) {
    var raw = messageOf(err);
    var code = codeOf(err);
    var status = statusOf(err);
    var detail = raw;
    if (code && detail.indexOf(code) === -1) detail += '（code: ' + code + '）';
    if (status && detail.indexOf(String(status)) === -1) detail += '（HTTP ' + status + '）';
    var lower = (detail + ' ' + code).toLowerCase();
    var gateway = gatewayOf(endpoint);
    var consoleTip = '可打开真机调试 vConsole，查看 [WorkBuddy Cloud] request failed 日志。';
    var retryTip = '本地文章仍可正常阅读，修好后点击「重试云端同步」。';

    if (lower.indexOf('url not in domain list') >= 0 ||
        lower.indexOf('not in domain list') >= 0 ||
        lower.indexOf('domain list') >= 0 ||
        lower.indexOf('合法域名') >= 0) {
        return {
            title: '真机域名未放行',
            detail: detail,
            fix: '请在微信公众平台「开发管理 → 开发设置 → 服务器域名」把 ' + gateway +
                ' 加入 request 合法域名；保存后删除手机旧预览，重新扫码。' + retryTip
        };
    }
    if (status === 401 || status === 403 || lower.indexOf('auth_') >= 0 ||
        lower.indexOf('origin') >= 0 || lower.indexOf('publishablekey') >= 0) {
        return {
            title: '云服务鉴权被拒',
            detail: detail,
            fix: '请确认扫码的是最新预览包、AppID 配置正确，且云服务未切换应用环境。' + consoleTip + retryTip
        };
    }
    if (lower.indexOf('42p01') >= 0) {
        return {
            title: '云数据表未就绪',
            detail: detail,
            fix: '云端 daily_articles 表不存在或当前环境不对。确认云服务复用的是「每日英语阅读」应用后重试。' + retryTip
        };
    }
    if (lower.indexOf('42501') >= 0 || lower.indexOf('permission denied') >= 0) {
        return {
            title: '云数据库权限被拒',
            detail: detail,
            fix: '请检查 daily_articles 表的 GRANT 与 RLS 读/插入策略是否仍然生效。' + consoleTip + retryTip
        };
    }
    if (lower.indexOf('quota_') >= 0 || lower.indexOf('rate_limited') >= 0 ||
        lower.indexOf('frequency') >= 0 || lower.indexOf('429') >= 0) {
        return {
            title: '云端配额或限流',
            detail: detail,
            fix: '请稍后再点「重试云端同步」；若持续出现，需要在 WorkBuddy 云服务面板确认配额。' + retryTip
        };
    }
    if (lower.indexOf('timeout') >= 0 || lower.indexOf('timed out') >= 0 || lower.indexOf('超时') >= 0) {
        return {
            title: '云端请求超时',
            detail: detail,
            fix: '请确认手机网络可访问 HTTPS 服务，稍后点击「重试云端同步」。' + consoleTip + retryTip
        };
    }
    if (lower.indexOf('model_') >= 0 || lower.indexOf('gateway_') >= 0 ||
        lower.indexOf('request_') >= 0 || lower.indexOf('暂无可用模型') >= 0 ||
        lower.indexOf('生成内容格式') >= 0 || lower.indexOf('流式返回') >= 0) {
        return {
            title: '今日文章生成失败',
            detail: detail,
            fix: '云端模型或返回格式临时异常；点击「重试云端同步」可再试一次，本地文章仍可阅读。' + consoleTip
        };
    }
    if (lower.indexOf('request:fail') >= 0 || lower.indexOf('network') >= 0 ||
        lower.indexOf('econn') >= 0 || lower.indexOf('offline') >= 0 ||
        lower.indexOf('fail interrupted') >= 0 || lower.indexOf('dns') >= 0) {
        return {
            title: '手机网络请求失败',
            detail: detail,
            fix: '请确认手机联网、微信有网络权限，且未切到后台后立即锁屏。' + consoleTip + retryTip
        };
    }
    if (lower.indexOf('module') >= 0 &&
        (lower.indexOf('is not defined') >= 0 || lower.indexOf('not found') >= 0 ||
         lower.indexOf('cannot find') >= 0)) {
        return {
            title: '云端模块未加载',
            detail: detail,
            fix: '预览包缺少云 SDK 或 npm 构建产物。请在开发者工具执行「构建 npm」后重新生成预览，再删除手机旧包重新扫码。' + retryTip
        };
    }
    return {
        title: '云端同步失败',
        detail: detail,
        fix: retryTip + consoleTip
    };
}

function cleanParagraphs(raw) {
    var ps = raw;
    if (typeof ps === 'string') {
        try { ps = JSON.parse(ps); } catch (e) { return null; }
    }
    if (!ps || !ps.length) return null;
    var out = [];
    var words = 0;
    for (var i = 0; i < ps.length; i++) {
        var en = String(ps[i].en || '').trim();
        var zh = String(ps[i].zh || '').trim();
        if (!en || !zh) return null;
        words += (en.match(/[A-Za-z]+/g) || []).length;
        // 词汇表随文章存在 paragraphs[0].g，避免改动云数据库表结构。
        var item = { en: en, zh: zh };
        if (i === 0 && ps[i].g && typeof ps[i].g === 'object') item.g = ps[i].g;
        out.push(item);
    }
    if (words < 120) return null;
    return out;
}

function normalizeRow(row) {
    if (!row || !row.day_key || !row.title) return null;
    var ps = cleanParagraphs(row.paragraphs);
    if (!ps) return null;
    return {
        id: 'cloud-' + row.day_key,
        title: row.title,
        titleZh: row.title_zh || row.title,
        topic: row.topic || '每日',
        level: row.level || '进阶',
        emojiText: '新',
        color: row.color || '#5B8DEF',
        paragraphs: ps,
        publishDay: dayNumberOf(row.day_key),
        dayKey: row.day_key,
        source: 'cloud',
        glossary: (ps[0].g && typeof ps[0].g === 'object') ? ps[0].g : null
    };
}

function toRow(key, obj) {
    var ps = [];
    for (var i = 0; i < obj.paragraphs.length; i++) {
        ps.push({ en: obj.paragraphs[i].en, zh: obj.paragraphs[i].zh });
    }
    if (obj.glossary) ps[0].g = obj.glossary;
    return {
        day_key: key,
        title: obj.title,
        title_zh: obj.title_zh,
        topic: obj.topic || '每日',
        level: '进阶',
        color: '#5B8DEF',
        paragraphs: ps
    };
}

function register(rows) {
    var list = [];
    var seen = {};
    for (var i = 0; i < (rows || []).length; i++) {
        var src = rows[i];
        if (!src) continue;
        // 数据库原始行带 day_key（且自带数字主键 id，不能据此判断已标准化）；
        // 本地缓存里存的是已标准化对象，带 dayKey。
        var a = src.day_key ? normalizeRow(src) : src;
        if (!a || !a.id || !a.paragraphs || !a.paragraphs.length || seen[a.id]) continue;
        seen[a.id] = true;
        list.push(a);
    }
    list.sort(function (x, y) { return y.publishDay - x.publishDay; });
    storageSet(CACHE_PREFIX + 'recent', list.slice(0, HISTORY_LIMIT));
    return articleUtil.registerRemoteArticles(list.slice(0, HISTORY_LIMIT));
}

function readCachedRecent() {
    var cached = storageGet(CACHE_PREFIX + 'recent', []);
    if (cached && cached.length) register(cached);
    // 之前后台补过的词永久复用，断网时新文章的释义也还在。
    var extra = storageGet(GLOSS_CACHE_KEY, null);
    if (extra) articleUtil.registerGlossary(extra);
}

// 兜底：任何云端文章（含旧数据、生成时补词失败的文章）里仍有词查不到释义时，
// 后台用一次轻量大模型请求批量补齐，注册进运行时词典并本地持久化。
function fillGapsForRegistered(cloud) {
    var pending = [];
    var seen = {};
    var list = articleUtil.articles;
    for (var i = 0; i < list.length && i < HISTORY_LIMIT + 4; i++) {
        var a = list[i];
        if (!articleUtil.isRemote(a)) continue;
        var miss = articleUtil.missingWords(a);
        for (var j = 0; j < miss.length; j++) {
            if (!seen[miss[j]]) { seen[miss[j]] = true; pending.push(miss[j]); }
        }
    }
    if (!pending.length) return;
    var attemptKey = GAP_ATTEMPT_PREFIX + keyOf();
    var tried = Number(storageGet(attemptKey, 0)) || 0;
    if (tried >= 2) return;
    storageSet(attemptKey, tried + 1);

    var asked = pending.slice(0, 160);
    Promise.resolve(cloud.llm.models.list()).then(function (r) {
        var model = pickTextModel(r);
        if (!model || !model.id) return null;
        return withTimeout(collectText(cloud.llm.chat.completions.create({
            model: model.id,
            messages: [
                { role: 'system', content: GLOSS_SYSTEM_PROMPT },
                { role: 'user', content: JSON.stringify(asked) }
            ],
            stream: true,
            temperature: 0.2
        })), GLOSS_TIMEOUT);
    }).then(function (text) {
        var extra = text ? cleanGlossary(parseJsonObject(text)) : null;
        if (!extra) return;
        var all = storageGet(GLOSS_CACHE_KEY, {}) || {};
        for (var k in extra) {
            if (!Object.prototype.hasOwnProperty.call(extra, k)) continue;
            if (asked.indexOf(k) !== -1 || !all[k]) all[k] = extra[k];
        }
        storageSet(GLOSS_CACHE_KEY, all);
        articleUtil.registerGlossary(extra);
    }).catch(function () {
        // 静默降级：内置全量词典仍覆盖绝大多数词，下次启动会再试一次。
    });
}

// 宽松解析大模型返回：允许前后有多余说明文字，只取最外层 JSON 对象。
function parseJsonObject(text) {
    var s = String(text || '').trim();
    var first = s.indexOf('{');
    var last = s.lastIndexOf('}');
    if (first === -1 || last <= first) return null;
    try { return JSON.parse(s.slice(first, last + 1)); } catch (e) { return null; }
}

// 清洗词汇表：只保留合法小写词形与纯文本短释义，挡住大模型输出噪声。
function cleanGlossary(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var out = {};
    var n = 0;
    for (var k in raw) {
        if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
        var w = String(k).toLowerCase().trim();
        if (!/^[a-z]+(?:[''\-][a-z]+)*$/.test(w)) continue;
        var v = raw[k];
        if (typeof v === 'object' && v && v.meaning) v = v.meaning;
        if (typeof v !== 'string') continue;
        v = String(v).replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!v) continue;
        out[w] = v;
        n += 1;
        if (n >= 400) break;
    }
    return n ? out : null;
}

function parseGenerated(text) {
    var obj = parseJsonObject(text);
    if (!obj || !obj.title || !obj.paragraphs) return null;
    var ps = cleanParagraphs(obj.paragraphs);
    if (!ps) return null;
    return {
        title: String(obj.title).slice(0, 120),
        title_zh: String(obj.title_zh || obj.title).slice(0, 120),
        topic: String(obj.topic || '每日').slice(0, 8),
        paragraphs: ps,
        glossary: cleanGlossary(obj.glossary)
    };
}

// 不依赖 async/await 语法，直接消费流式返回的异步迭代器，兼容性最好。
function collectText(stream) {
    return new Promise(function (resolve, reject) {
        var text = '';
        var reasoningText = '';
        var iterator;
        try {
            if (typeof Symbol !== 'undefined' && Symbol.asyncIterator && typeof stream[Symbol.asyncIterator] === 'function') {
                iterator = stream[Symbol.asyncIterator]();
            } else {
                iterator = stream;
            }
        } catch (e) { reject(e); return; }
        if (!iterator || typeof iterator.next !== 'function') {
            reject(new Error('流式返回不可消费'));
            return;
        }
        function pump() {
            Promise.resolve(iterator.next()).then(function (r) {
                if (r.done) {
                    // reasoning 模型偶尔把正文塞进 reasoning_content：只有 content
                    // 完全为空时才拿它兜底，正常情况绝不把思考过程混进正文。
                    resolve(text || reasoningText);
                    return;
                }
                var chunk = r.value || {};
                var choice = chunk.choices && chunk.choices[0];
                var delta = choice && choice.delta;
                if (delta && delta.content) text += delta.content;
                if (delta && delta.reasoning_content) reasoningText += delta.reasoning_content;
                pump();
            }).catch(reject);
        }
        pump();
    });
}

function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
        var settled = false;
        var timer = setTimeout(function () {
            if (settled) return;
            settled = true;
            reject(new Error('生成超时，已切换为内置文章'));
        }, ms);
        Promise.resolve(promise).then(function (v) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(v);
        }, function (e) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(e);
        });
    });
}

function buildPrompt(key) {
    var seed = TOPIC_SEEDS[((dayNumberOf(key) % TOPIC_SEEDS.length) + TOPIC_SEEDS.length) % TOPIC_SEEDS.length];
    return 'Today is ' + key + '. Write a completely NEW essay around this theme: ' + seed +
        '. Make every sentence original; vary the structure and avoid repeating earlier columns. ' +
        'Remember: exactly 4 paragraphs, 220-280 words, and a COMPLETE glossary covering every distinct word form. ' +
        'Strict JSON only.';
}

// 找出正文里内置词典和本篇 glossary 都覆盖不到的词形。
function glossaryGaps(paragraphs, glossary) {
    var seen = {};
    var gaps = [];
    for (var p = 0; p < paragraphs.length; p++) {
        var found = String(paragraphs[p].en || '').match(/[A-Za-z]+(?:[''\-][A-Za-z]+)*/g) || [];
        for (var i = 0; i < found.length; i++) {
            var w = found[i].toLowerCase();
            if (seen[w]) continue;
            seen[w] = true;
            if (glossary && glossary[w]) continue;
            if (articleUtil.lookupWord(w)) continue;
            gaps.push(w);
        }
    }
    return gaps;
}

// 大模型偶尔会漏词：单独用一次轻量请求把这些词补齐，合并后再写库，所有设备共享完整词条。
function fillGlossaryGaps(cloud, model, obj) {
    var gaps = glossaryGaps(obj.paragraphs, obj.glossary);
    if (!gaps.length || !model || !model.id) return Promise.resolve(obj);
    var asked = gaps.slice(0, 160);
    obj.glossary = obj.glossary || {};
    return withTimeout(collectText(cloud.llm.chat.completions.create({
        model: model.id,
        messages: [
            { role: 'system', content: GLOSS_SYSTEM_PROMPT },
            { role: 'user', content: JSON.stringify(asked) }
        ],
        stream: true,
        temperature: 0.2
    })), GLOSS_TIMEOUT).then(function (text) {
        var extra = cleanGlossary(parseJsonObject(text));
        if (extra) {
            for (var k in extra) {
                if (!Object.prototype.hasOwnProperty.call(extra, k)) continue;
                if (asked.indexOf(k) !== -1 || !obj.glossary[k]) obj.glossary[k] = extra[k];
            }
        }
        return obj;
    }).catch(function () {
        // 补词失败不影响文章本身，内置全量词典仍覆盖绝大多数常见词。
        return obj;
    });
}

function generateAndSave(cloud, key) {
    var attempts = Number(storageGet(ATTEMPT_PREFIX + key, 0)) || 0;
    if (attempts >= MAX_ATTEMPTS) {
        return Promise.reject(new Error('今日自动生成已达上限，已使用内置文章'));
    }
    storageSet(ATTEMPT_PREFIX + key, attempts + 1);

    return Promise.resolve(cloud.llm.models.list()).then(function (r) {
        var model = pickTextModel(r);
        if (!model || !model.id) throw new Error('暂无可用模型，已使用内置文章');
        // response_format 让模型直接产出合法 JSON，避免散文式前后缀破坏解析。
        return withTimeout(collectText(cloud.llm.chat.completions.create({
            model: model.id,
            messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: buildPrompt(key) }
            ],
            stream: true,
            temperature: 0.85,
            response_format: { type: 'json_object' }
        })), GENERATE_TIMEOUT).then(function (text) { return { text: text, model: model }; });
    }).then(function (gen) {
        var obj = parseGenerated(gen.text);
        if (!obj) throw new Error('生成内容格式不合格，已使用内置文章');
        return fillGlossaryGaps(cloud, gen.model, obj).then(function (filled) {
            return Promise.resolve(cloud.database.from(TABLE).insert(toRow(key, filled)).select())
                .then(function (w) {
                    if (w && w.error) {
                        // 并发下别的设备已生成同一天，直接读取即可。
                        if (w.error.code === '23505') {
                            return Promise.resolve(cloud.database.from(TABLE).select('*').eq('day_key', key).maybeSingle())
                                .then(function (q) { return { data: q && q.data, error: q && q.error }; });
                        }
                        throw w.error;
                    }
                    return { data: (w && w.data && w.data[0]) || toRow(key, filled) };
                });
        });
    }).then(function (res) {
        if (res && res.error) throw res.error;
        clearAttempts(key);
        return { row: res && res.data, generated: true };
    });
}

function fetchHistory(cloud, todayRow) {
    return Promise.resolve(
        cloud.database.from(TABLE).select('*').order('day_key', { ascending: false }).limit(HISTORY_LIMIT)
    ).then(function (h) {
        var rows = [];
        var raw = (h && h.data) || [];
        if (todayRow) rows.push(todayRow);
        for (var i = 0; i < raw.length; i++) rows.push(raw[i]);
        return register(rows);
    }).catch(function () {
        // 历史拉取失败不影响今日文章
        if (todayRow) register([todayRow]);
        return 0;
    });
}

var syncPromise = null;

function run() {
    var key = keyOf();
    var cloud;
    var endpoint = '';
    try {
        var cloudModule = require('./cloud.js');
        cloud = cloudModule.cloud;
        if (!cloud) return Promise.resolve({state:'local'});
        endpoint = cloudModule.publicConfig && cloudModule.publicConfig.endpoint;
    } catch (e) {
        readCachedRecent();
        return Promise.resolve({
            state: 'local',
            error: messageOf(e),
            diagnosis: diagnoseError(e, endpoint),
            meta: runtimeMeta(key, endpoint)
        });
    }

    readCachedRecent();

    return Promise.resolve(
        cloud.database.from(TABLE).select('*').eq('day_key', key).maybeSingle()
    ).then(function (res) {
        if (res && res.error) throw res.error;
        if (res && res.data) {
            clearAttempts(key);
            return { row: res.data, generated: false };
        }
        return generateAndSave(cloud, key);
    }).then(function (r) {
        return fetchHistory(cloud, r.row).then(function (count) {
            // 不阻塞页面返回，后台补齐任何漏网的词。
            fillGapsForRegistered(cloud);
            return { state: r.generated ? 'new' : 'cloud', count: count };
        });
    }).catch(function (err) {
        readCachedRecent();
        return {
            state: 'local',
            error: messageOf(err),
            diagnosis: diagnoseError(err, endpoint),
            meta: runtimeMeta(key, endpoint)
        };
    });
}

// 同一时刻只发起一次同步；页面可重复调用，拿到的是同一个 Promise。
function ensureToday() {
    if (syncPromise) return syncPromise;
    syncPromise = run().then(function (v) {
        syncPromise = null;
        return v;
    }, function (e) {
        syncPromise = null;
        throw e;
    });
    return syncPromise;
}

// 用户修好域名、网络或配置后，手动清掉今日尝试次数并强制重新同步。
function retryToday() {
    syncPromise = null;
    clearAttempts(keyOf());
    return ensureToday();
}

module.exports = {
    ensureToday: ensureToday,
    retryToday: retryToday,
    keyOf: keyOf,
    normalizeRow: normalizeRow,
    // 搜索页等次级入口可能先于首页打开，先把本地缓存的云端文章注册回文章库，
    // 保证 cloud-<day_key> 这种 id 在任何入口都能被 getArticleById 找到。
    restoreCached: readCachedRecent
};


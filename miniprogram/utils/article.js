// 文章工具：每日轮换、正文分词、词义查询、按单词筛选、朗读分句。

var articles = require('../data/articles.js').articles;
var glossary = require('../data/glossary.js').glossary;

var TINTS = {
  '#5B8DEF': '#eaf1ff',
  '#4CAF93': '#e5f5ef',
  '#8A7BE0': '#f0ecff',
  '#E39A5B': '#fff0e0'
};

var WORD_RE = /([A-Za-z]+(?:[''\-][A-Za-z]+)*)/g;
var WORD_ONLY = /^[A-Za-z]+(?:[''\-][A-Za-z]+)*$/;

function dayNumber(date) {
  var d = date || new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

function dateFromDay(day) {
  return new Date(day * 86400000);
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatDay(day) {
  var d = dateFromDay(day);
  return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
}

function formatShort(day) {
  var d = dateFromDay(day);
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

function wordCount(article) {
  var n = 0;
  for (var i = 0; i < article.paragraphs.length; i++) {
    var found = article.paragraphs[i].en.match(/[A-Za-z]+(?:[''\-][A-Za-z]+)*/g);
    if (found) n += found.length;
  }
  return n;
}

function plainText(article) {
  var parts = [];
  for (var i = 0; i < article.paragraphs.length; i++) {
    parts.push(article.paragraphs[i].en);
  }
  return parts.join(' ');
}

// 云端每日文章：原地并入 articles，保证 module.exports.articles 等引用始终指向同一数组。
var REMOTE_PREFIX = 'cloud-';

// 每日联网文章自带 vocabulary glossary，运行时注册到这里，
// 让新文章里没被内置词典收录的词也能点开就看到释义。
var dynamicGlossary = {};

function isRemote(article) {
  return !!article && String(article.id).indexOf(REMOTE_PREFIX) === 0;
}

// map 形如 { "word": "n. 中文释义", ... }，也兼容 { "word": { phonetic, meaning } }。
function registerGlossary(map) {
  if (!map || typeof map !== 'object') return 0;
  var n = 0;
  for (var k in map) {
    if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
    var w = String(k).toLowerCase().trim();
    if (!/^[a-z]+(?:[''\-][a-z]+)*$/.test(w)) continue;
    var v = map[k];
    var item = null;
    if (typeof v === 'string' && v.trim()) {
      item = { phonetic: '', meaning: v.trim().slice(0, 80) };
    } else if (v && typeof v === 'object' && v.meaning) {
      item = { phonetic: String(v.phonetic || '').slice(0, 40), meaning: String(v.meaning).slice(0, 80) };
    }
    if (item && !dynamicGlossary[w]) {
      dynamicGlossary[w] = item;
      n += 1;
    }
  }
  return n;
}

// 四级高频缺失词形放在主包，冷启动就能同步查到，不必等分包。
// examData 分包就绪后 utils/pack.js 会注入完整补充表；
// registerGlossary 不覆盖已有键，且核心表是完整表的子集，两者释义完全一致。
registerGlossary(require('../data/cet4-core-gloss.js'));

// 找出某篇文章里内置词典和动态词典都查不到的词形，供云端补词使用。
function missingWords(article) {
  var seen = {};
  var out = [];
  if (!article || !article.paragraphs) return out;
  for (var p = 0; p < article.paragraphs.length; p++) {
    var found = String(article.paragraphs[p].en || '').match(WORD_RE) || [];
    for (var i = 0; i < found.length; i++) {
      var w = found[i].toLowerCase();
      if (seen[w] || lookupWord(w)) continue;
      seen[w] = true;
      out.push(w);
    }
  }
  return out;
}

// rows 是标准文章结构数组，需带 publishDay（dayNumber）；按最新在前传入。
function registerRemoteArticles(rows) {
  var i;
  for (i = articles.length - 1; i >= 0; i--) {
    if (isRemote(articles[i])) articles.splice(i, 1);
  }
  var incoming = [];
  for (i = 0; i < (rows || []).length; i++) {
    var a = rows[i];
    if (a && a.id && a.title && a.paragraphs && a.paragraphs.length) {
      if (a.glossary) registerGlossary(a.glossary);
      incoming.push(a);
    }
  }
  if (incoming.length) Array.prototype.unshift.apply(articles, incoming);
  return incoming.length;
}

function metaOf(article, daysAgo, publishDay) {
  var words = wordCount(article);
  return {
    id: article.id,
    title: article.title,
    titleZh: article.titleZh,
    topic: article.topic,
    level: article.level,
    tagText: article.emojiText,
    color: article.color,
    tint: TINTS[article.color] || '#eef3ff',
    paragraphCount: article.paragraphs.length,
    wordCount: words,
    readMinutes: Math.max(2, Math.round(words / 90)),
    daysAgo: daysAgo,
    date: formatDay(publishDay),
    dateShort: formatShort(publishDay),
    isToday: daysAgo === 0,
    isCloud: isRemote(article),
    excerpt: article.paragraphs[0].en.slice(0, 96)
  };
}

// 云端每日文章优先占据「今日」位置，本地 10 篇作为内置精选顺延进往期列表。
function decorate(day) {
  var today = typeof day === 'number' ? day : dayNumber();
  var local = [];
  var list = [];
  var i;
  for (i = 0; i < articles.length; i++) {
    if (!isRemote(articles[i])) local.push(articles[i]);
  }
  var total = local.length || 1;
  var todayIndex = ((today % total) + total) % total;

  var hasCloudToday = false;
  for (i = 0; i < articles.length; i++) {
    var ra = articles[i];
    if (!isRemote(ra)) continue;
    var ago = today - (typeof ra.publishDay === 'number' ? ra.publishDay : today);
    if (ago < 0 || ago > 366) continue;
    if (ago === 0) hasCloudToday = true;
    list.push(metaOf(ra, ago, today - ago));
  }

  for (i = 0; i < local.length; i++) {
    var daysAgo = ((todayIndex - i) % total + total) % total;
    if (hasCloudToday && daysAgo === 0) daysAgo = 1;
    list.push(metaOf(local[i], daysAgo, today - daysAgo));
  }
  list.sort(function (a, b) { return a.daysAgo - b.daysAgo; });
  return list;
}

function getArticleById(id) {
  for (var i = 0; i < articles.length; i++) {
    if (articles[i].id === id) return articles[i];
  }
  return null;
}

function getTodayArticle(day) {
  var list = decorate(day);
  return list.length ? list[0] : null;
}

// 把一段英文拆成可点击的单词 token 与普通文本 token。
function tokenize(text) {
  var parts = text.split(WORD_RE);
  var tokens = [];
  for (var i = 0; i < parts.length; i++) {
    var part = parts[i];
    if (!part) continue;
    var isWord = WORD_ONLY.test(part);
    tokens.push({
      type: isWord ? 'word' : 'plain',
      text: part,
      lower: isWord ? part.toLowerCase() : '',
      saved: false,
      hasGloss: isWord ? !!lookupWord(part.toLowerCase()) : false,
      hit: false
    });
  }
  return tokens;
}

// 简单词形还原，让过去式、复数、进行时也能查到释义。
function lookupWord(word) {
  var w = String(word || '').toLowerCase();
  if (!w) return null;
  var tries = [w];
  if (/ies$/.test(w)) tries.push(w.slice(0, -3) + 'y');
  if (/s$/.test(w) && !/ss$/.test(w)) tries.push(w.slice(0, -1));
  if (/es$/.test(w)) tries.push(w.slice(0, -2));
  if (/ed$/.test(w)) {
    tries.push(w.slice(0, -2));
    tries.push(w.slice(0, -1));
  }
  if (/ing$/.test(w)) {
    tries.push(w.slice(0, -3));
    tries.push(w.slice(0, -3) + 'e');
  }
  if (/ly$/.test(w)) tries.push(w.slice(0, -2));
  for (var i = 0; i < tries.length; i++) {
    var item = glossary[tries[i]];
    if (item) {
      return { phonetic: item.phonetic, meaning: item.meaning, base: tries[i] };
    }
  }
  // 云端每日文章自带的词汇表作为最后一道补充。
  for (var j = 0; j < tries.length; j++) {
    var dyn = dynamicGlossary[tries[j]];
    if (dyn) {
      return { phonetic: dyn.phonetic, meaning: dyn.meaning, base: tries[j] };
    }
  }
  return null;
}

// 词形还原与全文检索统一由 utils/word-family.js 的构建期词族索引负责。
// 旧的「拼后缀」启发式（+s/+ed/+ing/+ly/+al）已废弃删除，避免两套口径并存。

// 把正文切成适合逐句朗读的短句。
function splitIntoChunks(text, maxLen) {
  var limit = maxLen || 150;
  var sentences = text.match(/[^.!?]+[.!?]*/g) || [text];
  var chunks = [];
  for (var i = 0; i < sentences.length; i++) {
    var s = sentences[i].trim();
    if (!s) continue;
    if (s.length <= limit) {
      chunks.push(s);
      continue;
    }
    var pieces = s.split(/([,;:])/);
    var buffer = '';
    for (var j = 0; j < pieces.length; j++) {
      var piece = pieces[j];
      if ((buffer + piece).length > limit && buffer) {
        chunks.push(buffer.trim());
        buffer = '';
      }
      buffer += piece;
    }
    if (buffer.trim()) chunks.push(buffer.trim());
  }
  var final = [];
  for (var k = 0; k < chunks.length; k++) {
    var c = chunks[k].replace(/^[,;:\s]+/, '').trim();
    if (c) final.push(c);
  }
  return final;
}

function buildReadingQueue(article) {
  var queue = [];
  if (!article) return queue;
  for (var p = 0; p < article.paragraphs.length; p++) {
    var chunks = splitIntoChunks(article.paragraphs[p].en);
    for (var i = 0; i < chunks.length; i++) {
      queue.push({ text: chunks[i], paragraph: p });
    }
  }
  return queue;
}

module.exports = {
  articles: articles,
  registerRemoteArticles: registerRemoteArticles,
  registerGlossary: registerGlossary,
  missingWords: missingWords,
  isRemote: isRemote,
  dayNumber: dayNumber,
  formatDay: formatDay,
  formatShort: formatShort,
  decorate: decorate,
  getArticleById: getArticleById,
  getTodayArticle: getTodayArticle,
  plainText: plainText,
  wordCount: wordCount,
  tokenize: tokenize,
  lookupWord: lookupWord,
  buildReadingQueue: buildReadingQueue
};

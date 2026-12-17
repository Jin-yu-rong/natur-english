// 主题专题：把内置精选与云端每日文章统一归入固定专题。
// 云端文章的 topic 是 LLM 生成的两字中文标签，会漂移，所以先按中文关键词、
// 再按英文标题/首段关键词归类，实在归不进去的落到「每日新知」。

var articleUtil = require('./article.js');
var progress = require('./progress.js');

var TOPICS = [
  {
    id: 'growth', name: '成长与习惯', en: 'GROWTH & HABITS', icon: '习',
    color: '#5B8DEF', tint: '#eaf1ff',
    desc: '从微习惯到长期主义，看清改变是怎么一点点发生的。',
    keys: ['成长', '习惯', '自律', '坚持', '改变', '自我', '目标'],
    ekw: ['habit', 'habits', 'routine', 'discipline', 'growth', 'small', 'goals', 'practice']
  },
  {
    id: 'mind', name: '心理与大脑', en: 'MIND & BRAIN', icon: '心',
    color: '#8A7BE0', tint: '#f0ecff',
    desc: '注意力、记忆、情绪与关系，用研究解释日常。',
    keys: ['心理', '大脑', '记忆', '情绪', '关系', '睡眠', '认知', '留白', '等待'],
    ekw: ['brain', 'memory', 'sleep', 'attention', 'emotion', 'mind', 'psychology', 'meal', 'sharing', 'nothing', 'boredom', 'waiting']
  },
  {
    id: 'tech', name: '科技与 AI', en: 'TECH & AI', icon: '科',
    color: '#4C7BE8', tint: '#eaf1ff',
    desc: '算法、机器写作与自动化，正在怎样改写我们的判断。',
    keys: ['科技', 'AI', '技术', '算法', '机器', '数字', '人工智能', '即时'],
    ekw: ['algorithm', 'algorithms', 'machine', 'machines', 'writing', 'automation', 'delivery', 'digital', 'data', 'instant']
  },
  {
    id: 'nature', name: '环境与自然', en: 'NATURE & CITY', icon: '林',
    color: '#4CAF93', tint: '#e5f5ef',
    desc: '城市树木、珊瑚礁与气候，读人与自然的相处方式。',
    keys: ['环境', '自然', '城市', '海洋', '气候', '生态', '绿化', '树', '珊瑚', '污染', '干旱', '噪音'],
    ekw: ['tree', 'trees', 'urban', 'coral', 'reef', 'climate', 'environment', 'green', 'drought', 'pollution', 'city', 'noise', 'walkable']
  },
  {
    id: 'culture', name: '文化与阅读', en: 'CULTURE & READING', icon: '书',
    color: '#E39A5B', tint: '#fff0e0',
    desc: '图书馆、慢新闻、博物馆，关于我们如何保存记忆。',
    keys: ['文化', '阅读', '图书', '博物', '书写', '新闻', '文学', '记忆'],
    ekw: ['library', 'libraries', 'museum', 'museums', 'reading', 'journalism', 'handwriting', 'books', 'culture', 'local memory']
  },
  {
    id: 'learn', name: '学习与语言', en: 'LEARNING', icon: '学',
    color: '#7B6FD6', tint: '#f0ecff',
    desc: '成年人如何学语言、双语如何切换，把方法读成常识。',
    keys: ['学习', '语言', '双语', '教育', '写字', '成人'],
    ekw: ['language', 'bilingual', 'adult', 'learning', 'study', 'education', 'handwriting', 'words']
  },
  {
    id: 'life', name: '生活与旅行', en: 'LIFESTYLE', icon: '行',
    color: '#3FA98C', tint: '#e5f5ef',
    desc: '慢一点的旅途、一起吃的饭，日常也值得细读。',
    keys: ['生活', '旅行', '旅途', '慢', '饮食', '修理', '消费', '排队'],
    ekw: ['travel', 'slower', 'slow', 'food', 'meal', 'repairing', 'replacing', 'economics', 'waiting', 'daily routines']
  },
  {
    id: 'science', name: '科学发现', en: 'SCIENCE', icon: '知',
    color: '#5B8DEF', tint: '#eaf1ff',
    desc: '田野调查、长期观测与实验，看结论是怎么得出来的。',
    keys: ['科学', '研究', '实验', '观测', '田野', '发现'],
    ekw: ['research', 'fieldwork', 'scientists', 'science', 'study', 'experiments', 'long-term', 'evidence']
  },
  {
    id: 'daily', name: '每日新知', en: 'DAILY FINDINGS', icon: '新',
    color: '#8896AD', tint: '#eef2f8',
    desc: '今天新鲜出炉、还没归进固定专题的文章，先放这里。',
    keys: ['每日', '新知', '杂谈'], ekw: []
  }
];

// 内置 10 篇的 topic 是固定的，直接映射最稳。
var LOCAL_MAP = {
  '成长': 'growth',
  '心理': 'mind',
  '科技': 'tech',
  '环境': 'nature',
  '自然': 'nature',
  '文化': 'culture',
  '学习': 'learn',
  '生活': 'life',
  '科学': 'science'
};

function classify(article) {
  var a = article || {};
  var label = String(a.topic || '').trim();
  if (LOCAL_MAP[label]) return LOCAL_MAP[label];

  var i, j;
  for (i = 0; i < TOPICS.length; i++) {
    for (j = 0; j < TOPICS[i].keys.length; j++) {
      var key = TOPICS[i].keys[j];
      if (label && (label.indexOf(key) >= 0 || (label.length >= 2 && key.indexOf(label) >= 0))) {
        return TOPICS[i].id;
      }
    }
  }

  var head = (a.paragraphs && a.paragraphs[0] && a.paragraphs[0].en) || '';
  var hay = (' ' + String(a.title || '') + ' ' + String(a.titleZh || '') + ' ' + head + ' ').toLowerCase();
  var best = 'daily';
  var bestScore = 0;
  for (i = 0; i < TOPICS.length; i++) {
    var score = 0;
    for (j = 0; j < TOPICS[i].ekw.length; j++) {
      if (hay.indexOf(TOPICS[i].ekw[j]) >= 0) score += 1;
    }
    if (score > bestScore) { bestScore = score; best = TOPICS[i].id; }
  }
  return best;
}

function topicOf(id) {
  return classify(articleUtil.getArticleById(id));
}

function decorateTopic(t, articles) {
  var count = articles.length;
  var readCount = 0;
  var levels = {};
  for (var i = 0; i < count; i++) {
    if (articles[i].read) readCount += 1;
    levels[articles[i].level] = (levels[articles[i].level] || 0) + 1;
  }
  return {
    id: t.id, name: t.name, en: t.en, icon: t.icon,
    color: t.color, tint: t.tint, desc: t.desc,
    count: count,
    readCount: readCount,
    percent: count ? Math.round(readCount * 100 / count) : 0,
    latest: count ? articles[0].title : '',
    latestZh: count ? articles[0].titleZh : '',
    cloudCount: articles.filter(function (a) { return a.isCloud; }).length,
    levelText: levels['挑战'] ? '含挑战篇' : (levels['进阶'] ? '含进阶篇' : '适中为主'),
    articles: articles
  };
}

// day 传 dayNumber 可复现某天的往期日期；不传就用今天。
function list(day) {
  var metas = articleUtil.decorate(day);
  var buckets = {};
  for (var i = 0; i < TOPICS.length; i++) buckets[TOPICS[i].id] = [];
  for (var j = 0; j < metas.length; j++) {
    var m = metas[j];
    var tid = topicOf(m.id);
    buckets[tid].push({
      id: m.id,
      title: m.title,
      titleZh: m.titleZh,
      topic: m.topic,
      level: m.level,
      tagText: m.tagText,
      color: m.color,
      tint: m.tint,
      wordCount: m.wordCount,
      readMinutes: m.readMinutes,
      paragraphCount: m.paragraphCount,
      date: m.date,
      dateShort: m.dateShort,
      daysAgo: m.daysAgo,
      isToday: m.isToday,
      isCloud: m.isCloud,
      excerpt: m.excerpt,
      read: progress.isRead(m.id)
    });
  }
  var out = [];
  var totalRead = 0;
  var activeTopics = 0;
  for (var k = 0; k < TOPICS.length; k++) {
    var arr = buckets[TOPICS[k].id];
    arr.sort(function (a, b) { return a.daysAgo - b.daysAgo; });
    var t = decorateTopic(TOPICS[k], arr);
    totalRead += t.readCount;
    if (t.count) activeTopics += 1;
    out.push(t);
  }
  return {
    topics: out,
    totalArticles: metas.length,
    totalRead: totalRead,
    totalTopics: activeTopics
  };
}

function detail(id, day) {
  var all = list(day);
  for (var i = 0; i < all.topics.length; i++) {
    if (all.topics[i].id === id) {
      var t = all.topics[i];
      t.goalCount = Math.min(3, t.count);
      t.goalText = t.count
        ? '先读完 ' + t.goalCount + ' 篇，把这个方向串成一条线'
        : '这个专题还在攒文章，明天再来看看';
      return t;
    }
  }
  return null;
}

// 首页往期列表的横向筛选 chips
function chips(day) {
  var all = list(day);
  var out = [{ id: 'all', name: '全部', count: all.totalArticles, color: '#4a76e8' }];
  for (var i = 0; i < all.topics.length; i++) {
    var t = all.topics[i];
    if (t.count) out.push({ id: t.id, name: t.name.split('与')[0].replace('发现', ''), count: t.count, color: t.color });
  }
  return out;
}

module.exports = {
  TOPICS: TOPICS,
  classify: classify,
  topicOf: topicOf,
  list: list,
  detail: detail,
  chips: chips
};

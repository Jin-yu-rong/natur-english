// 生词本 + 间隔复习调度：使用本地 storage 持久化，无需登录、无需联网。
// 老版本数据没有复习字段时会自动补默认值，升级不会丢词。

var STORAGE_KEY = 'reading_wordbook_v1';
var INTERVAL_DAYS = [0, 1, 2, 4, 7, 15, 30];
var DAY = 86400000;

function readAll() {
  try {
    var list = wx.getStorageSync(STORAGE_KEY);
    return Object.prototype.toString.call(list) === '[object Array]' ? list : [];
  } catch (err) {
    return [];
  }
}

function writeAll(list) {
  try {
    wx.setStorageSync(STORAGE_KEY, list);
    return true;
  } catch (err) {
    return false;
  }
}

function normalize(word) {
  return String(word || '').trim().toLowerCase();
}

function withReviewDefaults(item) {
  var src = item || {};
  var added = typeof src.addedAt === 'number' ? src.addedAt : Date.now();
  return {
    word: src.word || '',
    phonetic: src.phonetic || '',
    meaning: src.meaning || '',
    sourceId: src.sourceId || '',
    sourceTitle: src.sourceTitle || '',
    addedAt: added,
    level: typeof src.level === 'number' ? src.level : 0,
    dueAt: typeof src.dueAt === 'number' ? src.dueAt : added,
    reviewCount: src.reviewCount || 0,
    lastReviewAt: src.lastReviewAt || 0,
    lapses: src.lapses || 0
  };
}

function getWords() {
  var list = readAll().slice();
  list.sort(function (a, b) {
    return (b.addedAt || 0) - (a.addedAt || 0);
  });
  return list;
}

function getMap() {
  var map = {};
  var list = readAll();
  for (var i = 0; i < list.length; i++) {
    map[normalize(list[i].word)] = true;
  }
  return map;
}

function isSaved(word) {
  return !!getMap()[normalize(word)];
}

function addWord(word, extra) {
  var lower = normalize(word);
  if (!lower) return { data: getWords(), saved: false };
  var list = readAll();
  for (var i = 0; i < list.length; i++) {
    if (normalize(list[i].word) === lower) {
      return { data: getWords(), saved: true, exists: true };
    }
  }
  var info = extra || {};
  list.push(withReviewDefaults({
    word: lower,
    phonetic: info.phonetic || '',
    meaning: info.meaning || '',
    sourceId: info.sourceId || '',
    sourceTitle: info.sourceTitle || '',
    addedAt: Date.now(),
    level: 0,
    dueAt: Date.now()
  }));
  writeAll(list);
  return { data: getWords(), saved: true, exists: false };
}

function removeWord(word) {
  var lower = normalize(word);
  var list = readAll();
  var next = [];
  for (var i = 0; i < list.length; i++) {
    if (normalize(list[i].word) !== lower) next.push(list[i]);
  }
  writeAll(next);
  return { data: getWords(), saved: false };
}

function toggleWord(word, extra) {
  return isSaved(word) ? removeWord(word) : addWord(word, extra);
}

// ---------- 间隔复习 ----------

function nextReviewText(dueAt, now) {
  var base = now === undefined ? Date.now() : now;
  var diff = dueAt - base;
  if (diff <= 0) return '该复习了';
  var mins = Math.round(diff / 60000);
  if (mins < 60) return mins + ' 分钟后';
  var hours = Math.round(diff / 3600000);
  if (hours < 24) return hours + ' 小时后';
  return Math.round(diff / DAY) + ' 天后';
}

// 到期的词排在前面；不足 limit 时用未到期的补齐，保证随时都能练。
function getReviewQueue(limit) {
  var list = readAll().map(withReviewDefaults);
  var now = Date.now();
  list.sort(function (a, b) {
    return (a.dueAt - b.dueAt) || (a.addedAt - b.addedAt);
  });
  var due = [];
  var later = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].dueAt <= now) due.push(list[i]);
    else later.push(list[i]);
  }
  return due.concat(later).slice(0, limit || 10);
}

// 记住了：熟练度 +1，按 [0,1,2,4,7,15,30] 天拉长间隔；没记住：归零，10 分钟后再来。
function gradeWord(word, remembered) {
  var lower = normalize(word);
  var list = readAll().map(withReviewDefaults);
  var now = Date.now();
  for (var i = 0; i < list.length; i++) {
    if (normalize(list[i].word) === lower) {
      var item = list[i];
      item.reviewCount += 1;
      item.lastReviewAt = now;
      if (remembered) {
        item.level = Math.min(INTERVAL_DAYS.length - 1, item.level + 1);
        item.dueAt = now + INTERVAL_DAYS[item.level] * DAY;
      } else {
        item.lapses += 1;
        item.level = 0;
        item.dueAt = now + 10 * 60 * 1000;
      }
      list[i] = item;
      writeAll(list);
      return {
        word: lower,
        level: item.level,
        dueAt: item.dueAt,
        nextText: nextReviewText(item.dueAt, now)
      };
    }
  }
  return null;
}

function reviewStats() {
  var list = readAll().map(withReviewDefaults);
  var now = Date.now();
  var due = 0;
  var mastered = 0;
  var fresh = 0;
  for (var i = 0; i < list.length; i++) {
    if (list[i].dueAt <= now) due++;
    if (list[i].level >= 3) mastered++;
    if (!list[i].reviewCount) fresh++;
  }
  return { total: list.length, due: due, mastered: mastered, fresh: fresh };
}

// 生词本列表用：附带熟练度与下次复习时间的可直接渲染字段。
function getWordList() {
  var now = Date.now();
  return getWords().map(function (item) {
    var d = withReviewDefaults(item);
    d.levelText = d.level >= 4 ? '熟练' : (d.level >= 2 ? '熟悉' : (d.level >= 1 ? '初识' : '新词'));
    d.dueText = nextReviewText(d.dueAt, now);
    d.dueSoon = d.dueAt <= now;
    d.reviewText = d.reviewCount ? ('已复习 ' + d.reviewCount + ' 次') : '还没复习过';
    return d;
  });
}

module.exports = {
  STORAGE_KEY: STORAGE_KEY,
  getWords: getWords,
  getWordList: getWordList,
  getMap: getMap,
  isSaved: isSaved,
  addWord: addWord,
  removeWord: removeWord,
  toggleWord: toggleWord,
  getReviewQueue: getReviewQueue,
  gradeWord: gradeWord,
  reviewStats: reviewStats,
  nextReviewText: nextReviewText
};

// 学习进度：阅读打卡、连续天数与复习计数。
// 本地 storage 持久化，结构与生词本相互独立，升级老数据不会丢内容。

var KEY = 'reading_progress_v1';
var DAY = 86400000;

function dayKey(ts) {
  var d = new Date(ts === undefined ? Date.now() : ts);
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

function offsetKey(offset) {
  return dayKey(Date.now() + offset * DAY);
}

function read() {
  var empty = { readIds: {}, readDays: {}, reviewDone: 0 };
  try {
    var d = wx.getStorageSync(KEY);
    if (d && typeof d === 'object') {
      return {
        readIds: d.readIds || {},
        readDays: d.readDays || {},
        reviewDone: d.reviewDone || 0
      };
    }
  } catch (err) {
    return empty;
  }
  return empty;
}

function write(d) {
  try {
    wx.setStorageSync(KEY, d);
    return true;
  } catch (err) {
    return false;
  }
}

// 连续天数：今天已读就从今天往前数；今天还没读则从昨天往前数，保留昨天的连击。
function streakOf(d) {
  var start = d.readDays[dayKey()] ? 0 : -1;
  var n = 0;
  for (var i = start; i > -400; i--) {
    if (d.readDays[offsetKey(i)]) n++;
    else break;
  }
  return n;
}

function stats() {
  var d = read();
  return {
    streak: streakOf(d),
    readCount: Object.keys(d.readIds).length,
    readToday: !!d.readDays[dayKey()],
    reviewDone: d.reviewDone
  };
}

function isRead(id) {
  if (!id) return false;
  return !!read().readIds[id];
}

function markRead(id) {
  if (!id) return stats();
  var d = read();
  d.readIds[id] = true;
  d.readDays[dayKey()] = true;
  write(d);
  return stats();
}

// 阅读或复习都算当天学习，连续天数因此不会因为「今天只复习没读新文」而断掉。
function addReview(count) {
  var d = read();
  d.reviewDone += (count || 1);
  d.readDays[dayKey()] = true;
  write(d);
  return stats();
}

module.exports = {
  KEY: KEY,
  dayKey: dayKey,
  stats: stats,
  isRead: isRead,
  markRead: markRead,
  addReview: addReview
};

var WORD_TTS_BASE = 'https://dict.youdao.com/dictvoice?type=2&audio=';
var SENTENCE_TTS_BASE = '';
var WORD_RE = /[A-Za-z]+(?:[''\-][A-Za-z]+)*/g;
// 240 是实测上限：≤240 字符百度返回纯 MP3 帧，再长会带 ID3 标签（部分安卓机型不稳）。
var SEGMENT_LIMIT = 240;
var SEGMENT_PREFETCH = 2;      // 整句模式提前下载后面 2 个片段，消除网络等待
var PREFETCH_AHEAD = 3;        // 逐词模式提前下载后面 3 个单词
var MAX_CONSECUTIVE_FAILURES = 5;

function buildUrl(text) {
  return WORD_TTS_BASE + encodeURIComponent(String(text || '').trim());
}

function buildSentenceUrl(text) {
  return SENTENCE_TTS_BASE + encodeURIComponent(String(text || '').trim());
}

// 从一句英文里取出可发音的单词，标点、数字、破折号都跳过。
function wordsOf(text) {
  var found = String(text || '').match(WORD_RE);
  return found || [];
}

// 按词边界把过长的句子切成片段，避免把一个单词劈成两半。
// 百度接口对整句没有严格长度限制，240 只是防止极端长句 / ID3 标签的保护值。
function splitForTts(text, limit) {
  var max = limit || SEGMENT_LIMIT;
  var s = String(text || '').trim();
  if (!s) return [];
  if (s.length <= max) return [s];
  var tokens = s.split(/\s+/);
  var out = [];
  var buf = '';
  for (var i = 0; i < tokens.length; i++) {
    var t = tokens[i];
    if (!buf) {
      buf = t;
    } else if ((buf + ' ' + t).length <= max) {
      buf += ' ' + t;
    } else {
      out.push(buf);
      buf = t;
    }
    if (buf.length > max) {
      out.push(buf.slice(0, max));
      buf = '';
    }
  }
  if (buf) out.push(buf);
  return out;
}

// 把同一段落里相邻的短句合并成一个合成片段。
// 每少一次音频切换，就少一次网络等待 + 一段 TTS 自带的尾部静音，
// 句子之间改由 TTS 自然连读，听感明显更连贯。段落之间不合并，保留正常停顿。
function mergeQueue(queue, limit) {
  var max = limit || SEGMENT_LIMIT;
  var out = [];
  for (var i = 0; i < queue.length; i++) {
    var item = queue[i];
    var pieces = splitForTts(item.text, max);
    for (var j = 0; j < pieces.length; j++) {
      var piece = pieces[j];
      var last = out.length ? out[out.length - 1] : null;
      if (last && last.paragraph === item.paragraph &&
          (last.text.length + 1 + piece.length) <= max) {
        last.text += ' ' + piece;
      } else {
        out.push({ text: piece, sentenceIndex: i, paragraph: item.paragraph });
      }
    }
  }
  return out;
}

function shortError(value, limit) {
  var s = String(value || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > limit ? s.slice(0, limit) + '…' : s;
}

function rawOf(res) {
  if (!res) return '';
  return String(res.errMsg || res.err_msg || res.msg ||
    (res.error && res.error.message) || res.message || '').trim();
}

function isHttp500(raw) {
  var s = String(raw || '').toLowerCase();
  return s.indexOf('http 500') >= 0 || s.indexOf('statuscode 500') >= 0 || s.indexOf(':500') >= 0;
}

function hasDomainError(raw) {
  // 微信真实域名错误的文案是 "downloadFile:fail url not in domain list"。
  // 不能只匹配 "downloadfile"：所有 wx.downloadFile 失败都带这个前缀，会把超时误判成域名问题。
  var s = String(raw || '').toLowerCase();
  return s.indexOf('domain list') >= 0 || s.indexOf('not in domain') >= 0 ||
    s.indexOf('url not in') >= 0 || s.indexOf('合法域名') >= 0;
}

function describeAudioError(res) {
  var raw = rawOf(res) || '未知音频错误';
  console.error('[speech] audio error', shortError(raw, 200));
  var lower = raw.toLowerCase();
  if (hasDomainError(raw)) {
    return '朗读域名未放行：请在小程序后台把 https://dict.youdao.com 加入「downloadFile 合法域名」（不是 request），保存后删除手机旧预览重新打开。\n原始错误：' + shortError(raw, 160);
  }
  if (lower.indexOf('timeout') >= 0 || lower.indexOf('超时') >= 0 || lower.indexOf('timed out') >= 0) {
    return '朗读音频请求超时，请检查手机网络后重试。\n原始错误：' + shortError(raw, 160);
  }
  if (lower.indexOf('format') >= 0 || lower.indexOf('decode') >= 0 || lower.indexOf('10004') >= 0) {
    return '音频格式不被当前机型支持，可先试试点单词发音。\n原始错误：' + shortError(raw, 160);
  }
  if (isHttp500(raw)) {
    return '单词发音源暂时不可用（HTTP 500），已自动跳过部分单词。\n原始错误：' + shortError(raw, 160);
  }
  return '朗读失败：' + shortError(raw, 160) +
    '\n请确认已把 https://dict.youdao.com 加入「downloadFile 合法域名」。';
}

// 整句下载失败时的提示：域名没配是最常见原因，直接给出可执行指引。
function describeSentenceError(res) {
  var raw = rawOf(res) || '未知错误';
  console.error('[speech] sentence tts error', shortError(raw, 200));
  if (hasDomainError(raw)) {
    return '整句朗读需要放行域名：请在小程序后台把 你的语音服务域名 加入「downloadFile 合法域名」，保存后删除手机旧预览重新打开。\n不配置也不影响使用，会自动切换为逐词发音。\n原始错误：' + shortError(raw, 140);
  }
  if (raw.indexOf('HTTP 403') >= 0) {
    return '朗读服务返回 403（访问码可能已失效），已自动切换为逐词发音。\n原始错误：' + shortError(raw, 140);
  }
  return '整句朗读暂不可用' + (raw ? '（' + shortError(raw, 80) + '）' : '') +
    '，已自动切换为逐词发音。';
}

function showAudioError(res) {
  wx.showModal({
    title: '发音失败',
    content: describeAudioError(res),
    showCancel: false,
    confirmText: '知道了'
  });
}

function createSpeech() {
  var ctx = null;
  var queue = [];      // 原始句子队列，仅用于 UI 显示当前句 / 段落高亮
  var segments = [];   // 整句朗读：按 240 字符保护值切好的片段
  var flat = [];       // 逐词朗读：扁平单词队列
  var index = 0;       // flat 下标
  var segIndex = 0;    // segments 下标
  var mode = 'segment';
  var state = 'idle';
  var rate = 1;
  var seq = 0;
  var handlers = {};
  var fileCache = {};       // 小写单词 -> tempFilePath
  var sentenceCache = {};   // 片段文本 -> tempFilePath
  var pending = {};
  var waiters = {};
  var sentencePending = {};
  var sentenceWaiters = {};
  var skipWords = {};
  var sentenceDisabled = !SENTENCE_TTS_BASE;  // 本次页面内整句不可用，就不再反复浪费请求
  var lastSentenceIndex = -1;
  var hasPlayed = false;
  var consecutiveFailures = 0;
  var lastError = '';

  function emit(name, a, b, c) {
    if (handlers[name]) handlers[name](a, b, c);
  }

  // 同一个词只发一次请求；预取与当前播放共享在途请求。
  function downloadWord(key, done) {
    if (fileCache[key]) {
      done(null, fileCache[key]);
      return;
    }
    if (!waiters[key]) waiters[key] = [];
    waiters[key].push(done);
    if (pending[key]) return;
    pending[key] = true;
    try {
      wx.downloadFile({
        url: buildUrl(key),
        success: function (res) {
          pending[key] = false;
          var ok = !!(res && res.statusCode === 200 && res.tempFilePath);
          if (ok) {
            fileCache[key] = res.tempFilePath;
          } else if (res && res.statusCode === 500) {
            skipWords[key] = true;
          }
          var err = ok ? null : { errMsg: '音频下载失败 HTTP ' + (res ? res.statusCode : '?') };
          var list = waiters[key] || [];
          waiters[key] = [];
          for (var i = 0; i < list.length; i++) {
            list[i](err, ok ? fileCache[key] : '');
          }
        },
        fail: function (e) {
          pending[key] = false;
          var list = waiters[key] || [];
          waiters[key] = [];
          for (var i = 0; i < list.length; i++) list[i](e, '');
        }
      });
    } catch (e2) {
      pending[key] = false;
      var list2 = waiters[key] || [];
      waiters[key] = [];
      for (var j = 0; j < list2.length; j++) list2[j](e2, '');
    }
  }

  // 整句音频：同一片段只下一次，播放当前片段时预取下一片段，句间几乎无等待。
  function downloadSentence(text, done) {
    if (sentenceCache[text]) {
      done(null, sentenceCache[text]);
      return;
    }
    if (!sentenceWaiters[text]) sentenceWaiters[text] = [];
    sentenceWaiters[text].push(done);
    if (sentencePending[text]) return;
    sentencePending[text] = true;
    try {
      wx.downloadFile({
        url: buildSentenceUrl(text),
        success: function (res) {
          sentencePending[text] = false;
          var ok = !!(res && res.statusCode === 200 && res.tempFilePath);
          if (ok) sentenceCache[text] = res.tempFilePath;
          var err = ok ? null : { errMsg: '整句音频下载失败 HTTP ' + (res ? res.statusCode : '?') };
          var list = sentenceWaiters[text] || [];
          sentenceWaiters[text] = [];
          for (var i = 0; i < list.length; i++) {
            list[i](err, ok ? sentenceCache[text] : '');
          }
        },
        fail: function (e) {
          sentencePending[text] = false;
          var list = sentenceWaiters[text] || [];
          sentenceWaiters[text] = [];
          for (var i = 0; i < list.length; i++) list[i](e, '');
        }
      });
    } catch (e2) {
      sentencePending[text] = false;
      var list2 = sentenceWaiters[text] || [];
      sentenceWaiters[text] = [];
      for (var j = 0; j < list2.length; j++) list2[j](e2, '');
    }
  }

  function prefetchSegmentsAhead() {
    if (sentenceDisabled || mode !== 'segment') return;  // 已降级就别再发无效请求
    for (var k = 1; k <= SEGMENT_PREFETCH; k++) {
      var next = segments[segIndex + k];
      if (!next || sentenceCache[next.text] || sentencePending[next.text]) continue;
      downloadSentence(next.text, function () {});
    }
  }

  function prefetchAhead() {
    for (var k = 1; k <= PREFETCH_AHEAD; k++) {
      var next = flat[index + k];
      if (!next) continue;
      var key = next.word.toLowerCase();
      if (fileCache[key] || pending[key] || skipWords[key]) continue;
      downloadWord(key, function () {});
    }
  }

  function finishPlaying() {
    var total = queue.length;
    state = 'idle';
    emit('onState', state);
    emit('onChange', null, total, total);
    emit('onWord', '', total, total);
    if (!hasPlayed) {
      emit('onError', lastError || '没有取到任何发音，请检查网络与朗读域名配置');
    } else {
      emit('onFinish');
    }
  }

  function markSentence(sentenceIndex, paragraph, fallbackText) {
    var sentence = queue[sentenceIndex] || { text: fallbackText, paragraph: paragraph };
    if (lastSentenceIndex !== sentenceIndex) {
      lastSentenceIndex = sentenceIndex;
      emit('onChange', sentence, sentenceIndex, queue.length);
    }
  }

  // ---- 逐词兜底 ----

  function onWordFail(err, mySeq) {
    if (state !== 'playing' || mySeq !== seq) return;
    var raw = rawOf(err);
    if (!isHttp500(raw)) {
      consecutiveFailures += 1;
      lastError = describeAudioError(err);
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        stop();
        emit('onError', lastError);
        return;
      }
    } else if (!lastError) {
      lastError = describeAudioError(err);
    }
    index += 1;
    playCurrent();
  }

  function playWordCurrent() {
    while (index < flat.length && skipWords[flat[index].word.toLowerCase()]) {
      index += 1;
    }
    if (index >= flat.length) {
      finishPlaying();
      return;
    }
    var audio = ensureCtx();
    try { audio.stop(); } catch (err) { /* 首次播放 stop 可能无效 */ }
    var cur = flat[index];
    var mySeq = ++seq;
    markSentence(cur.sentenceIndex, cur.paragraph, cur.word);
    emit('onWord', cur.word, index, flat.length);
    try { audio.playbackRate = rate; } catch (err2) { /* 忽略变速失败 */ }
    var key = cur.word.toLowerCase();
    downloadWord(key, function (err, path) {
      if (state !== 'playing' || mySeq !== seq) return;
      if (err || !path) { onWordFail(err, mySeq); return; }
      playFile(path, mySeq);
    });
    prefetchAhead();
  }

  // ---- 整句朗读 ----

  function fallbackToWords(mySeq) {
    if (state !== 'playing' || mySeq !== seq) return;
    mode = 'word';
    sentenceDisabled = true;
    consecutiveFailures = 0;
    lastError = '';   // 整句的错误信息不该盖掉后续逐词失败的真正原因
    emit('onMode', '逐词', true);   // degraded=true，页面给一次轻提示
    flat = [];
    for (var i = segIndex; i < segments.length; i++) {
      var ws = wordsOf(segments[i].text);
      for (var j = 0; j < ws.length; j++) {
        flat.push({
          word: ws[j],
          sentenceIndex: segments[i].sentenceIndex,
          paragraph: segments[i].paragraph
        });
      }
    }
    index = 0;
    playCurrent();
  }

  function onSegmentFail(err, mySeq) {
    if (state !== 'playing' || mySeq !== seq) return;
    var raw = rawOf(err);
    consecutiveFailures += 1;
    lastError = describeSentenceError(err);
    // 域名未放行属于确定性失败，没必要重试；连续两次失败则判定整句整体不可用。
    if (consecutiveFailures >= 2 || hasDomainError(raw)) {
      // 从「当前片段」开始降级为逐词，不跳过任何还没读过的句子。
      fallbackToWords(mySeq);
      return;
    }
    // 偶发网络抖动：原地重试当前片段，绝不推进 segIndex，否则会丢掉整句内容。
    playCurrent();
  }

  function playSegmentCurrent() {
    if (segIndex >= segments.length) {
      finishPlaying();
      return;
    }
    var audio = ensureCtx();
    try { audio.stop(); } catch (err) { /* 忽略 */ }
    var seg = segments[segIndex];
    var mySeq = ++seq;
    // 合并片段可能含多句，直接展示当前音频实际在读的内容（朗读条自带两行截断）。
    emit('onChange', { text: seg.text, paragraph: seg.paragraph }, segIndex, segments.length);
    emit('onWord', '', segIndex, segments.length);
    try { audio.playbackRate = rate; } catch (err2) { /* 忽略变速失败 */ }

    if (sentenceCache[seg.text]) {
      playFile(sentenceCache[seg.text], mySeq);
      prefetchSegmentsAhead();
      return;
    }
    downloadSentence(seg.text, function (err, path) {
      if (state !== 'playing' || mySeq !== seq) return;
      if (err || !path) { onSegmentFail(err, mySeq); return; }
      playFile(path, mySeq);
    });
    prefetchSegmentsAhead();
  }

  function playFile(path, mySeq) {
    try {
      var audio = ensureCtx();
      audio.src = path;
      audio.play();
      hasPlayed = true;
    } catch (e) {
      if (mode === 'segment') onSegmentFail(e, mySeq);
      else onWordFail(e, mySeq);
    }
  }

  function playCurrent() {
    if (state !== 'playing') return;
    if (mode === 'segment') playSegmentCurrent();
    else playWordCurrent();
  }

  function ensureCtx() {
    if (ctx) return ctx;
    ctx = wx.createInnerAudioContext();
    ctx.obeyMuteSwitch = false;
    try { ctx.playbackRate = rate; } catch (err) { /* 部分基础库不支持变速 */ }
    ctx.onEnded(function () {
      if (state !== 'playing') return;
      consecutiveFailures = 0;
      if (mode === 'segment') segIndex += 1;
      else index += 1;
      playCurrent();
    });
    ctx.onError(function (res) {
      if (state !== 'playing') return;
      if (mode === 'segment') onSegmentFail(res, seq);
      else onWordFail(res, seq);
    });
    return ctx;
  }

  function start(list, callbacks) {
    stop();
    handlers = callbacks || {};
    queue = list || [];
    // 同段落相邻短句合并后再合成，切换次数约减半，句间不再有下载等待和尾部静音。
    segments = mergeQueue(queue);
    flat = [];
    skipWords = {};
    for (var i = 0; i < queue.length; i++) {
      var ws = wordsOf(queue[i].text);
      for (var k = 0; k < ws.length; k++) {
        flat.push({ word: ws[k], sentenceIndex: i, paragraph: queue[i].paragraph });
      }
    }
    index = 0;
    segIndex = 0;
    mode = sentenceDisabled ? 'word' : 'segment';
    lastSentenceIndex = -1;
    hasPlayed = false;
    consecutiveFailures = 0;
    lastError = '';
    if (!segments.length && !flat.length) return;
    state = 'playing';
    emit('onMode', mode === 'segment' ? '整句' : '逐词', false);
    emit('onState', state);
    playCurrent();
  }

  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    seq += 1;
    if (ctx) {
      try { ctx.pause(); } catch (err) { /* 忽略 */ }
    }
    emit('onState', state);
  }

  function resume() {
    if (state !== 'paused') return;
    state = 'playing';
    emit('onState', state);
    playCurrent();
  }

  function stop() {
    state = 'idle';
    seq += 1;
    if (ctx) {
      try {
        ctx.stop();
        ctx.destroy();
      } catch (err) { /* 忽略销毁异常 */ }
      ctx = null;
    }
    emit('onState', state);
  }

  function setRate(next) {
    rate = next;
    if (ctx) {
      try { ctx.playbackRate = rate; } catch (err) { /* 忽略 */ }
    }
  }

  // 词卡发音始终走有道单词接口：单词发音准、无需等待整句合成。
  function speakWord(word) {
    if (!word) return;
    var key = String(word).toLowerCase();
    downloadWord(key, function (err, path) {
      if (err || !path) {
        showAudioError(err);
        return;
      }
      var audio = wx.createInnerAudioContext();
      audio.obeyMuteSwitch = false;
      audio.onEnded(function () { audio.destroy(); });
      audio.onError(function (e) {
        audio.destroy();
        showAudioError(e);
      });
      try {
        audio.src = path;
        audio.play();
      } catch (e2) {
        audio.destroy();
        showAudioError(e2);
      }
    });
  }

  function destroy() {
    handlers = {};
    stop();
  }

  return {
    start: start,
    pause: pause,
    resume: resume,
    stop: stop,
    setRate: setRate,
    speakWord: speakWord,
    destroy: destroy,
    getState: function () { return state; }
  };
}

module.exports = {
  createSpeech: createSpeech,
  buildUrl: buildUrl,
  buildSentenceUrl: buildSentenceUrl,
  wordsOf: wordsOf,
  splitForTts: splitForTts,
  mergeQueue: mergeQueue
};

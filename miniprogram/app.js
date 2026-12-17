var daily = require('./utils/daily.js');
var pack = require('./utils/pack.js');

App({
    globalData: {
        appName: '每日英语阅读',
        todayId: '',
        highlightWord: '',
        pendingSearchWord: '',
        dailyState: 'loading',
        packState: 'idle'
    },

    onLaunch: function () {
        // 分包数据预拉取：启动即静默加载 examData 并注入内存，绝不阻塞首屏。
        // 失败也只影响「做题页正文」，主包目录索引与高频核心词表仍可零等待使用。
        var self = this;
        pack.ensure().then(function () {
            self.globalData.packState = 'ready';
        }).catch(function () {
            self.globalData.packState = 'failed';
        });
        // 词书另三片（wbCards2 / wbCards3 / wbCards4）受 preloadRule 2MB 上限限制，改用启动后
        // 静默预拉取；延后 1.2s，避免与首屏 / examData 预下载抢带宽，失败不影响任何功能。
        setTimeout(function () { pack.preloadWordbook(); }, 1200);
        // 六级分包延后到词书之后（2.4s）静默预拉取，不与首屏、examData、词书抢带宽。
        // 拉取失败不会有任何提示，进入六级专题时 require.async 会再次按需下载。
        setTimeout(function () { pack.preloadCet6(); }, 2400);
        // 启动即同步今日云端文章；任何失败都由 daily.js 内部回退到内置文章，不阻塞启动。
        daily.ensureToday().then(function (res) {
            self.globalData.dailyState = res.state;
        }).catch(function () {
            self.globalData.dailyState = 'local';
        });
    }
});

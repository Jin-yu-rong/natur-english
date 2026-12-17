// wbCards3 是纯数据分包。微信 app.json 的 preloadRule 校验要求被预下载的分包
// 至少存在一个页面路径，否则报「分包未找到」。这个占位页永远不加入口、
// 不会被用户访问，只用于让分包预下载配置合法。
//
// 分包根目录的 loader.js 是纯数据模块，若没有任何静态引用，编译期不会把它
// 注册进该分包的模块表，主包 require.async('../wbCards3/loader.js') 会报
// "module 'wbCards3/loader.js' is not defined"。这里静态声明依赖；占位页永不
// 被用户访问，因此不会真的执行这条 require。
if (wx.__wordbookLoaderProbe__) { require('../../loader.js'); }
Page({});

// 纯数据分包占位页：让根目录散装 JS 在编译期注册进分包模块表，
// 主包 require.async 才能拿到。占位页永不访问，分支不会执行。
// 四个探针分别对应 loader / runtime / 全量题库 / 词汇表，缺一个就会
// 在真机上报 module 'xxx' is not defined。
if (wx.__cet6LoaderProbe__) { require('../../loader.js'); }
if (wx.__cet6RuntimeProbe__) { require('../../runtime.js'); }
if (wx.__cet6BankProbe__) { require('../../cet6-bank.js'); }
if (wx.__cet6GlossProbe__) { require('../../cet6-gloss.js'); }
Page({});

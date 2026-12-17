// CET-6 独立分包数据入口：同分包内可同步 require，由主包 utils/pack.js
// 通过 require.async('../cet6Data/loader.js') 异步取用（分包异步化）。
//
// 这里只做「取数 + 挂接」，不做任何解析或改写；三个文件都是各自构建链的产物，禁止手改。
// 全量题库 / 词汇表都留在本分包，主包只剩约 20KB 余量，绝不往主包塞语料。
'use strict';

module.exports = {
    runtime: require('./runtime.js'),
    bank: require('./cet6-bank.js'),
    gloss: require('./cet6-gloss.js')
};

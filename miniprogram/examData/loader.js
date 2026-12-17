// examData 分包的数据入口：同一分包内可同步 require，由主包 utils/pack.js
// 通过 require.async('../examData/loader.js') 异步取用（分包异步化）。
//
// 这里只做「取数」，不做解析、不改写题库；三个文件都是各自构建链的产物，禁止手改。
'use strict';

module.exports = {
    cet4Bank: require('./cet4-bank.js'),
    examBank: require('./exam-bank.js'),
    cet4Gloss: require('./cet4-gloss.js'),
    wordbooks: require('./wordbooks.js')
};

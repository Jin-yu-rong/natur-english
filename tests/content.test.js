const assert = require('node:assert/strict');
const test = require('node:test');
const load = name => require('../miniprogram/' + name);
test('双语文章、词典和文章索引随仓库提供', () => {
    const articles = load('data/articles').articles;
    assert.ok(articles.length >= 10);
    assert.equal(new Set(articles.map(a => a.id)).size, articles.length);
    assert.ok(articles.every(a => a.paragraphs.length && a.paragraphs.every(p => p.en && p.zh)));
    assert.ok(Object.keys(load('data/glossary').glossary).length >= 6756);
    assert.ok(Object.keys(load('wordIndex/postings').postings).length >= 4832);
});
test('三类题库和各自的目录均可读取', () => {
    const exam = load('examData/loader');
    for (const [bank, count] of [[exam.examBank, 68], [exam.cet4Bank, 140],
        [load('cet6Data/cet6-bank'), 140]]) {
        assert.ok(bank.papers.length >= count);
    }
    for (const key of ['exam-bank', 'cet4-bank']) {
        assert.equal(load('data/' + key).papers.length, load('examData/' + key).papers.length);
    }
});
test('合并四个分包后，每本词书均能逐词取卡', () => {
    const wb = load('utils/wordbook');
    const parts = ['wbBook', 'wbCards2', 'wbCards3', 'wbCards4'].map(dir => load(dir + '/loader'));
    assert.ok(wb.injectAll(parts) >= 6227);
    assert.ok(wb.catalog().length >= 3);
    for (const book of wb.catalog()) {
        const words = wb.bookWords(book.id);
        assert.equal(words.length, book.count);
        for (const word of words) assert.ok(wb.card(word), word);
    }
});

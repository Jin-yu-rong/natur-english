var index = {papers:[],years:[],sessions:[]};
var full = null;
function inject(bank) {
    if (!bank || !bank.papers || !bank.papers.length) return 0;
    full = bank;
    Array.prototype.splice.apply(index.papers, [0, index.papers.length].concat(bank.papers));
    Array.prototype.splice.apply(index.years, [0, index.years.length].concat(bank.years));
    return bank.papers.length;
}
function isReady() { return !!full; }
module.exports = index;
module.exports.inject = inject;
module.exports.isReady = isReady;

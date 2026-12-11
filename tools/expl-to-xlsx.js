// 解説（work/expl/out-*.json、キーは "<問題ID>:<記号>"）を Excel の N 列「解説」に書き込む
//   1問の解説は「(a) …」「① …」を1行ずつ並べたもの。既にある N 列の解説は記号ごとに上書き・追加する。
//   書き込む前に work/backup/ に元の Excel をコピーする。Excel を開いたままだと中断する（--force で無視）。
const fs = require('fs'), path = require('path');
const {XLSX, readZip, writeZip, readSheet, enc} = require('./xlsx');

const HEADER = '解説（AI作成・誤りを含む可能性あり）';
const lock = path.join(path.dirname(XLSX), '.~lock.' + path.basename(XLSX) + '#');
if (fs.existsSync(lock) && !process.argv.includes('--force')) {
  console.error('Excel が開かれています（' + path.basename(lock) + '）。閉じてから実行してください。');
  process.exit(1);
}

const ex = {};
const dir = path.join(__dirname, 'work/expl');
for (const f of fs.readdirSync(dir).filter(f => /^out-.*\.json$/.test(f)).sort())
  Object.assign(ex, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));

const buf = fs.readFileSync(XLSX);
const entries = readZip(buf);
const {rows, txt} = readSheet(entries);
const parseExpl = s => Object.fromEntries((s || '').split('\n').map(l => l.match(/^\s*(?:\(([a-eア-オ])\)|([①-⑤]))\s*(.*)$/)).filter(Boolean).map(m => [m[1] || m[2], m[3]]));
const ORDER = 'abcdeアイウエオ①②③④⑤';

// 問題ID → 行
const rowOf = {};
for (const [r, row] of Object.entries(rows)) {
  const e = (row.A || '').match(/第(\d+)回/);
  if (e && /^(一般|専門)$/.test(row.B) && /^\d+$/.test(row.C)) rowOf[`${e[1]}-${row.B === '一般' ? 'G' : 'S'}${row.C}`] = +r;
}
const perRow = {};
for (const [key, text] of Object.entries(ex)) {
  const i = key.lastIndexOf(':'), id = key.slice(0, i), label = key.slice(i + 1);
  const r = rowOf[id];
  if (!r) { console.warn('行が見つからない:', key); continue; }
  (perRow[r] ||= parseExpl(rows[r].N))[label] = text;
}
const cellText = m => Object.entries(m).sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b))
  .map(([l, t]) => (/[①-⑤]/.test(l) ? l : `(${l})`) + ' ' + t).join('\n');
const cell = (r, s, text) => `<c r="N${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${enc(text).replace(/\n/g, '&#10;')}</t></is></c>`;

let sheet = txt('xl/worksheets/sheet1.xml');
const put = (r, s, text) => {
  sheet = sheet.replace(new RegExp(`(<row r="${r}"[^>]*>)([\\s\\S]*?)(</row>)`), (_, open, body, close) =>
    open + body.replace(new RegExp(`<c r="N${r}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`), '') + cell(r, s, text) + close);
};
put(1, 2, HEADER);
for (const [r, m] of Object.entries(perRow)) put(r, 4, cellText(m));
sheet = sheet.replace(/<dimension ref="A1:[A-Z]+(\d+)"\/>/, '<dimension ref="A1:N$1"/>');
if (!/<col [^>]*min="14"/.test(sheet))
  sheet = sheet.replace('</cols>', '<col collapsed="false" customWidth="true" hidden="false" outlineLevel="0" max="14" min="14" style="0" width="60"/></cols>');

const backup = path.join(__dirname, 'work/backup');
fs.mkdirSync(backup, {recursive: true});
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '');
fs.copyFileSync(XLSX, path.join(backup, `${stamp}-${path.basename(XLSX)}`));
const out = writeZip(entries, {'xl/worksheets/sheet1.xml': Buffer.from(sheet, 'utf8')});
// 書いたものを読み戻して確かめてから置き換える
const check = readSheet(readZip(out)).rows;
const n = Object.keys(perRow).filter(r => check[r].N === cellText(perRow[r])).length;
if (n !== Object.keys(perRow).length || check[1].N !== HEADER) throw new Error('読み戻しが一致しません');
fs.writeFileSync(XLSX, out);
console.log('解説を書き込みました:', n, '問,', Object.values(perRow).reduce((a, m) => a + Object.keys(m).length, 0), '件（バックアップ: work/backup/）');

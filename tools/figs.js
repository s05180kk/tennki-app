// 学科過去問の Excel（図の列に画像が貼られたもの）から、問題ごとの図表画像を取り出す
//   入力: ../気象予報士試験_学科過去問_第50-66回.xlsx（著作物のためリポジトリには含めない）
//   出力: work/figs/<問題ID>-<番号>.<拡張子> と work/figs.json（{問題ID: [ファイル名, ...]}）
const fs = require('fs'), path = require('path');
const {XLSX: DEFAULT, readZip, readSheet} = require('./xlsx');

const XLSX = process.argv[2] || DEFAULT;
const OUT = path.join(__dirname, 'work/figs');

const entries = readZip(fs.readFileSync(XLSX));
const zip = Object.fromEntries(entries.map(e => [e.name, e]));
// セルの値（A: 試験回数, B: 一般or専門, C: 問数）
const {rows, txt} = readSheet(entries);

// 画像の位置（行）と実体
const rels = Object.fromEntries([...txt('xl/drawings/_rels/drawing1.xml.rels').matchAll(/Id="(rId\d+)"[^>]*Target="\.\.\/media\/([^"]+)"/g)].map(m => [m[1], m[2]]));
const byId = {};
for (const a of txt('xl/drawings/drawing1.xml').matchAll(/<xdr:(?:twoCellAnchor|oneCellAnchor)[\s\S]*?<\/xdr:(?:twoCellAnchor|oneCellAnchor)>/g)) {
  const from = a[0].match(/<xdr:from><xdr:col>\d+<\/xdr:col><xdr:colOff>\d+<\/xdr:colOff><xdr:row>(\d+)<\/xdr:row><xdr:rowOff>(\d+)/);
  const rid = (a[0].match(/r:embed="(rId\d+)"/) || [])[1];
  if (!from || !rid) continue;
  const r = rows[+from[1] + 1] || {};
  const e = (r.A || '').match(/第(\d+)回/), k = r.B === '一般' ? 'G' : r.B === '専門' ? 'S' : null;
  if (!e || !k || !/^\d+$/.test(r.C || '')) { console.warn('対応する問題が分からない画像:', rels[rid], '行', +from[1] + 1); continue; }
  (byId[`${e[1]}-${k}${r.C}`] ||= []).push({media: rels[rid], y: +from[2]});
}

fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(OUT, {recursive: true});
const manifest = {};
for (const [id, list] of Object.entries(byId)) {
  manifest[id] = list.sort((a, b) => a.y - b.y).map((x, i) => {
    const ext = path.extname(x.media).toLowerCase().replace('.jpeg', '.jpg');
    const name = `${id}-${i + 1}${ext}`;
    fs.writeFileSync(path.join(OUT, name), zip['xl/media/' + x.media].data);
    return name;
  });
}
fs.writeFileSync(path.join(__dirname, 'work/figs.json'), JSON.stringify(manifest, null, 1));
console.log('figures:', Object.keys(manifest).length, 'questions,', Object.values(manifest).flat().length, 'images');

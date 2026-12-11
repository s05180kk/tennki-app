// 学科過去問の Excel（図の列に画像が貼られたもの）から、問題ごとの図表画像を取り出す
//   入力: ../気象予報士試験_学科過去問_第50-66回.xlsx（著作物のためリポジトリには含めない）
//   出力: work/figs/<問題ID>-<番号>.<拡張子> と work/figs.json（{問題ID: [ファイル名, ...]}）
const fs = require('fs'), path = require('path'), zlib = require('zlib');

const XLSX = process.argv[2] || path.join(__dirname, '../気象予報士試験_学科過去問_第50-66回.xlsx');
const OUT = path.join(__dirname, 'work/figs');

// ---- 最小限の ZIP 読み取り（中央ディレクトリから各エントリを取り出す）----
function readZip(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('ZIP ではありません: ' + XLSX);
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    files[name] = method === 0 ? data : zlib.inflateRawSync(data);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#10;/g, '\n').replace(/&amp;/g, '&');
const zip = readZip(fs.readFileSync(XLSX));
const txt = n => { if (!zip[n]) throw new Error('見つかりません: ' + n); return zip[n].toString('utf8'); };

// セルの値（A: 試験回数, B: 一般or専門, C: 問数）
const ss = [...txt('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => dec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
const rows = {};
for (const m of txt('xl/worksheets/sheet1.xml').matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
  const v = (m[4] || '').match(/<v>([\s\S]*?)<\/v>/);
  (rows[m[2]] ||= {})[m[1]] = v ? (/t="s"/.test(m[3]) ? ss[+v[1]] : dec(v[1])) : '';
}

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
    fs.writeFileSync(path.join(OUT, name), zip['xl/media/' + x.media]);
    return name;
  });
}
fs.writeFileSync(path.join(__dirname, 'work/figs.json'), JSON.stringify(manifest, null, 1));
console.log('figures:', Object.keys(manifest).length, 'questions,', Object.values(manifest).flat().length, 'images');

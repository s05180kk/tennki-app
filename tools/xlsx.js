// 学科過去問の Excel を読み書きするための最小限の道具（外部ライブラリなし）
//   読み: readZip / readSheet（1枚目のシートを {行番号: {列: 値}} で返す）
//   書き: writeZip（変更したエントリだけ圧縮し直し、ほかは元のバイト列のまま書き戻す）
const fs = require('fs'), path = require('path'), zlib = require('zlib');

const XLSX = process.env.XLSX_PATH || path.join(__dirname, '../気象予報士試験_学科過去問_第50-66回.xlsx');

// 中央ディレクトリから各エントリを取り出す（raw は圧縮されたままのデータ）
function readZip(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('ZIP ではありません');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    entries.push({name, method, crc, csize, usize, raw, time: buf.readUInt16LE(p + 12), date: buf.readUInt16LE(p + 14),
      get data() { return method === 0 ? raw : zlib.inflateRawSync(raw); }});
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

// entries: readZip の結果。replace: {エントリ名: Buffer} を差し替えて ZIP を作り直す
function writeZip(entries, replace) {
  const parts = [], central = [];
  let off = 0;
  for (const e of entries) {
    let {method, crc, csize, usize, raw} = e;
    if (replace[e.name]) {
      const d = replace[e.name];
      raw = zlib.deflateRawSync(d); method = 8; crc = zlib.crc32(d) >>> 0; csize = raw.length; usize = d.length;
    }
    const name = Buffer.from(e.name, 'utf8');
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(e.time, 10); lh.writeUInt16LE(e.date, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(csize, 18); lh.writeUInt32LE(usize, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(e.time, 12); ch.writeUInt16LE(e.date, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(csize, 20); ch.writeUInt32LE(usize, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, name, raw); central.push(ch, name);
    off += 30 + name.length + raw.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#10;/g, '\n').replace(/&#13;/g, '').replace(/&amp;/g, '&');
const enc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function readSheet(entries) {
  const byName = Object.fromEntries(entries.map(e => [e.name, e]));
  const txt = n => { if (!byName[n]) throw new Error('見つかりません: ' + n); return byName[n].data.toString('utf8'); };
  const ss = byName['xl/sharedStrings.xml']
    ? [...txt('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => dec([...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''))) : [];
  const rows = {};
  for (const m of txt('xl/worksheets/sheet1.xml').matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const inner = m[4] || '';
    const v = inner.match(/<v>([\s\S]*?)<\/v>/);
    let val = '';
    if (/t="s"/.test(m[3]) && v) val = ss[+v[1]];
    else if (/t="inlineStr"/.test(m[3])) val = dec([...inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
    else if (v) val = dec(v[1]);
    (rows[+m[2]] ||= {})[m[1]] = val;
  }
  return {rows, txt};
}

module.exports = {XLSX, readZip, writeZip, readSheet, dec, enc};

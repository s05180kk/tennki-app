// work/q.json（parse-xlsx.js が Excel から作るもの）→ ../app/public/data.js
const fs = require('fs'), path = require('path');
const a = JSON.parse(fs.readFileSync(path.join(__dirname, 'work/q.json'), 'utf8'));
// 図表画像（figs.js で Excel から取り出したもの）。あればそれを正として「図表あり」を決める
const figFile = path.join(__dirname, 'work/figs.json');
const figs = fs.existsSync(figFile) ? JSON.parse(fs.readFileSync(figFile, 'utf8')) : null;
let exUsed = 0, exAll = 0;
const out = a.map(q => {
  const o = {id: q.id, e: q.exam, el: q.examLabel, k: q.kind === 'ippan' ? 'G' : 'S', q: q.q, ans: q.answer,
    ac: q.allCorrect || undefined, full: q.full, ch: q.choices || undefined, fig: (figs ? !!figs[q.id] : q.hasFigure) || undefined,
    img: figs?.[q.id], nb: q.note};
  if (q.tf) { o.tf = q.tf.map(t => [t.label, t.text, t.correct ? 1 : 0]); if (q.tfContext) o.ctx = 1; }
  if (q.tfChoice) o.tfc = q.tfChoice.map(t => [t.label, t.text, t.correct ? 1 : 0]);
  // 解説（Excel の N 列、AI 作成）。誤りの記述についてのものだけ使う
  exAll += Object.keys(q.expl || {}).length;
  for (const [label, , c] of [...(o.tf || []), ...(o.tfc || [])]) {
    const t = q.expl?.[label];
    if (t && !c) { (o.ex ||= {})[label] = t; exUsed++; }
  }
  return o;
});
fs.writeFileSync(path.join(__dirname, '../app/public/data.js'), 'window.QDATA=' + JSON.stringify(out) + ';\n');
console.log('wrote', out.length, 'questions,', exUsed, '/', exAll, 'explanations');

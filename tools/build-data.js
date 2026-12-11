// q.json -> ../app/public/data.js
const fs = require('fs'), path = require('path');
const a = JSON.parse(fs.readFileSync(path.join(__dirname, 'work/q.json'), 'utf8'));
// 図表画像（figs.js で Excel から取り出したもの）。あればそれを正として「図表あり」を決める
const figFile = path.join(__dirname, 'work/figs.json');
const figs = fs.existsSync(figFile) ? JSON.parse(fs.readFileSync(figFile, 'utf8')) : null;
const out = a.map(q => {
  const o = {id: q.id, e: q.exam, k: q.kind === 'ippan' ? 'G' : 'S', q: q.q, p: q.page, pdf: q.pdf, ans: q.answer,
    ac: q.allCorrect || undefined, full: q.full, ch: q.choices || undefined, fig: (figs ? !!figs[q.id] : q.hasFigure) || undefined,
    img: figs?.[q.id]};
  if (q.tf) { o.tf = q.tf.map(t => [t.label, t.text, t.correct ? 1 : 0]); if (q.tfContext) o.ctx = 1; }
  if (q.tfChoice) o.tfc = q.tfChoice.map(t => [t.label, t.text, t.correct ? 1 : 0]);
  return o;
});
fs.writeFileSync(path.join(__dirname, '../app/public/data.js'), 'window.QDATA=' + JSON.stringify(out) + ';\n');
console.log('wrote', out.length, 'questions');

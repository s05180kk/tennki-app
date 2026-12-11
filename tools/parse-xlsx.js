// 学科過去問の Excel → work/q.json（アプリ用データの元）
//   入力: ../気象予報士試験_学科過去問_第50-66回.xlsx（著作物のためリポジトリには含めない）
//   列: A 試験回数 / B 一般or専門 / C 問数 / D 問題分類 / E 図の有無 / F 図 / G 問題 / H 選択肢 /
//       I 答え / J 正解選択肢の内容 / K 正誤の内訳 / L 備考 / M 修正必要 / N 解説（AI作成）
const fs = require('fs'), path = require('path');
const {XLSX, readZip, readSheet} = require('./xlsx');

const CIRC = '①②③④⑤';
const LBL = '[a-eア-オ]';
const {rows} = readSheet(readZip(fs.readFileSync(process.argv[2] || XLSX)));

// 「(a) 本文」の行の集まりを {記号: 本文} にする（次の記号の行までを1つの記述とみなす）
function splitLabeled(text, re) {
  const out = {}; let cur = null; const head = [];
  for (const line of text.split('\n')) {
    const m = line.match(re);
    if (m) { cur = m[1] || m[2]; out[cur] = line.slice(m[0].length).trim(); }
    else if (cur) out[cur] += line.trim();
    else head.push(line);
  }
  return {head: head.join(''), items: out};
}

// 解説列：「(a) …」「① …」の行ごとに {記号: 解説}
function parseExpl(s) {
  return splitLabeled(s || '', new RegExp(`^\\s*(?:\\((${LBL})\\)|([①-⑤]))\\s*`)).items;
}

const all = [], stats = {tf: 0, ctx: 0, choice: 0, other: 0};
for (const [r, row] of Object.entries(rows)) {
  if (+r === 1) continue;
  const e = (row.A || '').match(/第(\d+)回（(.+?)）/);
  if (!e || !/^(一般|専門)$/.test(row.B) || !/^\d+$/.test(row.C)) { if (row.A) console.warn('読めない行', r); continue; }
  const exam = +e[1], kind = row.B === '一般' ? 'ippan' : 'senmon', q = +row.C;
  const G = (row.G || '').replace(/\r/g, '');
  // 問題文：記号で始まる行は改行を残し、それ以外の折り返しはつなげる
  const st = splitLabeled(G, new RegExp(`^\\s*\\((${LBL})\\)`));
  const statements = st.items;
  const full = G.split('\n').reduce((acc, line) => acc + (acc && new RegExp(`^\\s*\\(${LBL}\\)`).test(line) ? '\n' : '') + line.trim(), '');
  const choices = {};
  // 選択肢が図・表のもの（備考に記載）は文字にできないので番号だけにする
  if (!/選択肢が図・表/.test(row.L || ''))
    for (const m of (row.H || '').matchAll(/([①-⑤])[ \t　]*([\s\S]*?)(?=\n\s*[①-⑤]|$)/g)) choices[m[1]] = m[2].replace(/\n/g, '').trim();
  if (Object.keys(choices).length && Object.keys(choices).length !== 5) console.warn('選択肢が5つでない', `${exam}-${row.B}${q}`, Object.keys(choices).join(''));
  const allCorrect = /全員正解/.test(row.I || '');
  const answer = allCorrect ? [] : [...(row.I || '')].filter(c => CIRC.includes(c)).map(c => CIRC.indexOf(c) + 1);
  const item = {id: `${exam}-${kind === 'ippan' ? 'G' : 'S'}${q}`, exam, examLabel: `第${exam}回 ${e[2]}`, kind, q,
    category: row.D, answer, allCorrect, full, choices: Object.keys(choices).length ? choices : undefined,
    hasFigure: row.E === '有', note: row.L || undefined, row: +r, expl: parseExpl(row.N)};

  // 正誤の内訳 → 記述ごとの○×
  const k = [...(row.K || '').matchAll(new RegExp(`\\((${LBL})\\)\\s*([正誤])`, 'g'))];
  if (k.length) {
    const sep = k.every(([, l]) => statements[l]) && Object.keys(statements).length === k.length;
    item.tf = k.map(([, l, v]) => ({label: l, text: sep ? statements[l] : null, correct: v === '正'}));
    if (!sep) item.tfContext = full;   // 下線部・空欄型：本文の中で判断する
    stats[sep ? 'tf' : 'ctx']++;
  } else if (answer.length === 1 && !allCorrect && item.choices && !new RegExp(`\\(${LBL}\\)`).test(G)) {
    // 「誤っているもの／正しいものを1つ選べ」型：各選択肢を○×で出す
    const neg = /(誤っている|適切でない|不適切な|正しくない|誤りを含む|誤りのある)もの/.test(G);
    const pos = /(正しい|適切な)もの/.test(G) && !neg && !/最も/.test(G);
    const long = Object.values(choices).every(v => v.length >= 15);
    if ((neg || pos) && long && !/組み合わせ/.test(G)) {
      item.tfChoice = Object.entries(choices).map(([c, v]) => ({label: c, text: v,
        correct: neg ? CIRC.indexOf(c) + 1 !== answer[0] : CIRC.indexOf(c) + 1 === answer[0]}));
      stats.choice++;
    } else stats.other++;
  } else stats.other++;
  all.push(item);
}
fs.mkdirSync(path.join(__dirname, 'work'), {recursive: true});
fs.writeFileSync(path.join(__dirname, process.argv[3] || 'work/q.json'), JSON.stringify(all, null, 1));
console.log('questions:', all.length, stats, 'explanations:', all.reduce((n, q) => n + Object.keys(q.expl).length, 0));

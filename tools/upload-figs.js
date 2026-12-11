// work/figs の図表画像を KV（キー fig:<ファイル名>）にまとめて書き込む。bulk-put がある app/ の cf を使う
const fs = require('fs'), path = require('path'), {execFileSync} = require('child_process');
const NS = '3082396d801b4597b57d0d22eafcda52';
const dir = path.join(__dirname, 'work/figs');
const names = fs.readdirSync(dir).sort();
const BATCH = 40; // 1回の書き込みを数MBに抑える
for (let i = 0; i < names.length; i += BATCH) {
  const part = names.slice(i, i + BATCH).map(n => ({key: 'fig:' + n, value: fs.readFileSync(path.join(dir, n)).toString('base64'), base64: true}));
  const body = path.join(__dirname, 'work/figs-bulk.json');
  fs.writeFileSync(body, JSON.stringify(part));
  execFileSync('npx', ['cf', 'kv', 'keys', 'bulk-put', '--namespace-id', NS, '--body', '@' + body], {cwd: path.join(__dirname, '../app'), stdio: ['ignore', 'ignore', 'inherit'], shell: true});
  fs.rmSync(body);
  console.log(`uploaded ${Math.min(i + BATCH, names.length)} / ${names.length}`);
}

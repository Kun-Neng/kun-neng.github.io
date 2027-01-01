// 文章機械檢查：node check-post.mjs <文章.md>（只讀取，不修改）
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const file = process.argv[2];
if (!file || !existsSync(file)) {
  console.error(file ? `找不到檔案：${file}` : '用法：node check-post.mjs <文章.md>');
  process.exit(2);
}

// 疑似簡體字：收錄於 GB2312 但不在 Big5 常用字區的漢字。罕用的正體字可能誤判，「后、里、面」等共用字則不會列出
const hanzi = (encoding, lead, trails) => {
  const decoder = new TextDecoder(encoding);
  const chars = new Set();
  for (let hi = lead[0]; hi <= lead[1]; hi++)
    for (const [from, to] of trails)
      for (let lo = from; lo <= to; lo++) chars.add(decoder.decode(Uint8Array.of(hi, lo)));
  return chars;
};
const big5 = hanzi('big5', [0xa4, 0xc6], [[0x40, 0x7e], [0xa1, 0xfe]]);
const gb2312 = hanzi('gbk', [0xb0, 0xf7], [[0xa1, 0xfe]]);
const isSimplified = (c) => /\p{Script=Han}/u.test(c) && gb2312.has(c) && !big5.has(c);

const lines = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
const issues = [];
const add = (line, type, text) => issues.push({ line, type, text });

// Front Matter
let start = 0;
const end = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
if (end < 0) {
  add(1, 'Front Matter', '缺少或未關閉');
} else {
  const front = lines.slice(1, end);
  for (const key of ['title', 'date', 'tags', 'categories', 'description']) {
    const i = front.findIndex((l) => l.startsWith(`${key}:`));
    const empty = i >= 0 && !front[i].slice(key.length + 1).trim() && !/^\s*-\s*\S/.test(front[i + 1] ?? '');
    if (i < 0 || empty) add(1, 'Front Matter', `缺少 ${key}`);
  }
  start = end + 1;
}

let fence = null;
let lastLevel = 1;
const assetDir = file.replace(/\.md$/, '');

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  const no = i + 1;

  const simplified = [...new Set(line)].filter(isSimplified);
  if (simplified.length) add(no, '疑似簡體字', simplified.join(' '));
  if (i < start) continue;

  const mark = line.match(/^\s*(?:>\s*)*(`{3,}|~{3,})\s*(.*)$/);
  if (fence) {
    if (mark && mark[1][0] === fence.mark[0] && mark[1].length >= fence.mark.length && !mark[2]) fence = null;
    continue;
  }
  if (mark) {
    fence = { mark: mark[1], no };
    if (!mark[2]) add(no, '程式碼區塊', '未標註語言');
    continue;
  }

  if (/<!--\s*TODO/i.test(line)) add(no, 'TODO', line.trim());

  const heading = line.match(/^(#{1,6})\s/);
  if (heading) {
    const level = heading[1].length;
    if (level === 1) add(no, '標題層級', '內文不應使用 H1');
    else if (level > lastLevel + 1) add(no, '標題層級', `從 H${lastLevel} 跳到 H${level}`);
    lastLevel = level;
  }

  const repeated = line.match(/需要要|了了|的的|和和|是是|在在/);
  if (repeated) add(no, '重複字詞', repeated[0]);

  for (const [, name] of line.matchAll(/\{%\s*asset_img\s+(?:"([^"]+)"|\S+)/g)) {
    const image = name ?? line.match(/asset_img\s+(\S+)/)[1];
    if (!existsSync(join(assetDir, image))) add(no, '圖片遺失', image);
  }

  if (!/^\s*(\||>|[-*+]\s|\d+\.\s|#|\{%|<)/.test(line)) {
    const length = line.replace(/\]\([^)]*\)/g, ']').length;
    if (length > 200) add(no, '段落過長', `${length} 字`);
  }
}
if (fence) add(fence.no, '程式碼區塊', '未關閉');

for (const { line, type, text } of issues) console.log(`${file}:${line} [${type}] ${text}`);
console.log(`共 ${issues.length} 項`);

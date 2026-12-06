// 文档自查：只读 README.md、CHANGELOG.md、DAILY.md、design/README.md，零点几秒跑完。
// 用法：node tools/check-docs.mjs      （有错误退出码 1）
// 查什么：
//   1. README“各景点版本”表的版本号 = CHANGELOG 该景点最高版本
//   2. DAILY 里该景点出现过的最高版本 = README 版本号
//   3. design/README 目录表里写的“主地图 vN” = README 版本号
//   4. design/README 每节正文（<details> 外）最多三张图
//   5. 主地图到了 v2 以上的，design/README 那节放的图里有没有一张是主地图的（文件名带“主地图 / 主场景 / 3D大图 / vN / main”之类）——只是提醒
// 规则见 CLAUDE.md 第 11、13 条和 CHANGELOG 开头。
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const readme = read('README.md');
const changelog = read('CHANGELOG.md');
const daily = read('DAILY.md');
const design = read('design/README.md');

const errors = [];
const warns = [];
// 景点名取全角括号前面的部分，再去掉标点，方便几份文档之间对名字
const key = (name) => name.replace(/（.*$/, '').replace(/[“”"「」、，\s]/g, '').trim();
const sameName = (a, b) => a === b || a.startsWith(b) || b.startsWith(a);

// 1. README 版本表
const table = new Map(); // key -> {name, v}
for (const m of readme.matchAll(/^\| (.+?) \| \*\*v(\d+)\*\* \|/gm)) table.set(key(m[1]), { name: m[1], v: +m[2] });

// CHANGELOG：每个 "## 景点" 下 "### vN" 或 "- vN" 的最大值
const clMax = new Map();
for (const sec of changelog.split(/\n(?=## )/)) {
  const title = sec.match(/^## (.+)/)?.[1];
  if (!title) continue;
  let max = 0;
  for (const m of sec.matchAll(/^(?:### |- )v(\d+)/gm)) max = Math.max(max, +m[1]);
  if (max) clMax.set(key(title), max);
}
const findIn = (map, k) => {
  if (map.has(k)) return map.get(k);
  for (const [kk, v] of map) if (sameName(k, kk)) return v;
  return undefined;
};

for (const [k, { name, v }] of table) {
  const c = findIn(clMax, k);
  if (c === undefined) errors.push(`CHANGELOG 里找不到「${name}」这一节`);
  else if (c !== v) errors.push(`「${name}」README v${v}，CHANGELOG 最高 v${c}`);
}

// 2. DAILY：表格行 "| [景点](CHANGELOG.md#...) | v1–v5（5 版）|"，取每个景点出现过的最大版本
const dailyMax = new Map();
for (const m of daily.matchAll(/^\| \[([^\]]+)\]\([^)]*\) \| ([^|]+)\|/gm)) {
  const vs = [...m[2].matchAll(/v(\d+)/g)].map((x) => +x[1]);
  if (!vs.length) continue;
  const k = key(m[1]);
  dailyMax.set(k, Math.max(dailyMax.get(k) ?? 0, ...vs));
}
for (const [k, { name, v }] of table) {
  const d = findIn(dailyMax, k);
  if (d === undefined) warns.push(`DAILY 里没有「${name}」`);
  else if (d !== v) errors.push(`「${name}」README v${v}，DAILY 最高 v${d}`);
}

// 3. design/README 目录表的“主地图 vN”
for (const m of design.matchAll(/^\| ([^|]+?) \| [^|]+ \| ([^|]+) \|/gm)) {
  const mv = m[2].match(/主地图 v(\d+)/);
  if (!mv) continue;
  const t = findIn(table, key(m[1]));
  if (!t) continue;
  if (+mv[1] !== t.v) errors.push(`design/README 目录「${m[1].trim()}」写主地图 v${mv[1]}，README 是 v${t.v}`);
}

// 4、5. design/README 每节的图
const latestRe = /主地图|主场景|3D大图|main|-v\d|r\d+-/i;
for (const sec of design.split(/\n(?=## )/)) {
  const title = sec.match(/^## (.+)/)?.[1];
  if (!title || title === '目录') continue;
  const body = sec.replace(/<details>[\s\S]*?<\/details>/g, '');
  const imgs = [...body.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]);
  if (imgs.length > 3) errors.push(`design/README「${title}」正文放了 ${imgs.length} 张图（最多三张）`);
  const t = findIn(table, key(title));
  if (imgs.length && t && t.v >= 2 && !imgs.some((f) => latestRe.test(f)))
    warns.push(`design/README「${title}」主地图已到 v${t.v}，放的图看起来都是设计稿（${imgs.map((f) => f.split('/').pop()).join('、')}）`);
}

for (const e of errors) console.log(`✗ ${e}`);
for (const w of warns) console.log(`⚠ ${w}`);
console.log(`\n${table.size} 个景点；${errors.length} 个错误，${warns.length} 个提醒`);
process.exit(errors.length ? 1 : 0);

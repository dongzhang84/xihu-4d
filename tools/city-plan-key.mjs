// 杭州城布局记录（public/data/city-plan.json）的代码和数据指纹（2026-12-08 普通电脑优化 Part VI 第 9 节）。
// 管得宽：src/、data/、public/data/（不含记录本身）、index.html、package-lock.json 里任何一个文件变了，指纹就变，记录就不用（现算）。
// vite.config.ts 构建时算一遍编进程序（__CITY_PLAN_KEY__），tools/city-plan.mjs 拿它和记录里的比
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const PLAN_FILE = 'public/data/city-plan.json';

export function cityPlanKey(root) {
  // 按 git 列文件（已提交的 + 没被忽略的新文件）：和 GitHub 上构建时看到的一样，本地的临时文件（.gitignore 里的）不算
  let files;
  try { files = execFileSync('git', ['ls-files', '-z', '-co', '--exclude-standard', '--', 'src', 'data', 'public/data', 'index.html', 'package-lock.json'], { cwd: root, encoding: 'utf8' }).split('\0').filter((f) => f && existsSync(join(root, f)));
  } catch { return 'no-git'; } // 没有 git（不是从仓库构建）：指纹对不上任何记录，网页现算
  const h = createHash('sha256');
  for (const f of files.sort()) {
    if (f === PLAN_FILE || f.endsWith('.DS_Store')) continue;
    h.update(f); h.update('\0'); h.update(readFileSync(join(root, f))); h.update('\0');
  }
  return h.digest('hex').slice(0, 16);
}

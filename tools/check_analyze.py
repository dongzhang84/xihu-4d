"""tools/check.mjs 的像素分析部分（PIL + numpy）。

landmark <目录> <景点名>：屋顶颜色（只画屋顶的图减去只画天空的图 = 屋顶像素）；相机不在地下；写 report.md 和总览图。
global <目录> <基准文件> <是否更新基准>：参照点亮度和基准比。
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

# 屋顶：杭州一律黑瓦。阈值按第一阶段认可的屋顶定（平湖秋月门厅屋顶约 61/66/61）
ROOF_LUM_MAX = 105      # 屋面平均亮度超过就算"偏灰、偏白"
ROOF_BLUE_MAX = 14      # 蓝 − (红+绿)/2 超过就算"偏蓝"（天光照上去泛蓝）
ROOF_WHITE_SHARE = 0.03  # 屋面里亮度 > 170 的像素超过 3% 就算"有白块"
GLOBAL_TOL = 0.08       # 参照点亮度偏离基准超过 8% 就报


def cjk_font(size):
    """中文字体（PIL 默认字体没有中文，会显示成方块）"""
    from PIL import ImageFont
    for f in ('/System/Library/Fonts/STHeiti Medium.ttc', '/System/Library/Fonts/Hiragino Sans GB.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def load(p):
    return np.asarray(Image.open(p).convert('RGB')).astype(float)


def landmark(dirp: Path, name: str) -> int:
    views = json.loads((dirp / 'views.json').read_text())
    lines = [f'# 自查：{name}', '', '| 机位 | 屋顶像素 | 屋面平均 RGB | 结论 |', '|---|---|---|---|']
    problems = []
    for v in views:
        k = v['view']
        if k == '远看':
            lines.append(f'| {k} | — | — | 远处有雾，不查颜色（看拉远闪不闪） |')
            continue
        roof, sky, full = load(dirp / f'_roof_{k}.png'), load(dirp / f'_sky_{k}.png'), load(dirp / f'{k}.png')
        # 屋顶像素：只画屋顶的图和只画天空的图不同，并且正常画面里这里确实是屋顶（没被山、树、别的房子挡住）
        mask = (np.abs(roof - sky).max(axis=2) > 12) & (np.abs(full - roof).max(axis=2) < 10)
        n = int(mask.sum())
        if n < 300:
            lines.append(f'| {k} | {n} | — | 屋顶看不到，跳过 |')
            continue
        px = roof[mask]
        mean = px.mean(0)
        lum = px @ [0.299, 0.587, 0.114]
        verdict = []
        if lum.mean() > ROOF_LUM_MAX:
            verdict.append(f'偏灰偏白（平均亮度 {lum.mean():.0f} > {ROOF_LUM_MAX}）')
        if mean[2] - (mean[0] + mean[1]) / 2 > ROOF_BLUE_MAX:
            verdict.append('偏蓝')
        white = float((lum > 170).mean())
        if white > ROOF_WHITE_SHARE:
            verdict.append(f'有白块（亮像素 {white:.0%}）')
        if verdict:
            problems += [f'{k}：{x}' for x in verdict]
        lines.append(f'| {k} | {n} | {mean[0]:.0f}/{mean[1]:.0f}/{mean[2]:.0f} | {"；".join(verdict) or "通过"} |')
    for v in views:
        if v['camAboveGround'] < 1.0:
            problems.append(f"{v['view']}：相机离地只有 {v['camAboveGround']} 米（在地下或贴地）")
    lines += ['', '## 结论', '']
    lines += [f'- ❌ {p}' for p in problems] or ['- ✅ 自动检查全部通过（截图仍要自己看：贴合、镂空、闪烁、地形）']
    lines += ['', '## 截图', ''] + [f'### {v["view"]}\n\n![]({v["view"]}.png)\n' for v in views]
    (dirp / 'report.md').write_text('\n'.join(lines))
    # 总览图：所有机位拼一张
    ims = [Image.open(dirp / f'{v["view"]}.png').convert('RGB').resize((600, 400)) for v in views]
    cols = 4
    sheet = Image.new('RGB', (cols * 600, ((len(ims) + cols - 1) // cols) * 400), 'black')
    d = ImageDraw.Draw(sheet)
    font = cjk_font(18)
    for i, (im, v) in enumerate(zip(ims, views)):
        x, y = (i % cols) * 600, (i // cols) * 400
        sheet.paste(im, (x, y))
        d.rectangle((x, y, x + 76, y + 28), fill='black')
        d.text((x + 6, y + 4), v['view'], fill='yellow', font=font)
    sheet.save(dirp / '总览.jpg', quality=85)
    print('\n'.join(lines[: lines.index('## 截图')]))
    print(f'报告：{dirp / "report.md"}；总览：{dirp / "总览.jpg"}')
    return 1 if problems else 0


def global_(dirp: Path, basep: Path, update: bool) -> int:
    refs = json.loads((dirp / 'refs.json').read_text())
    cur = {}
    for r in refs:
        a = load(dirp / f"{r['key']}.png")
        x0, y0, x1, y1 = r['box']
        px = a[y0:y1, x0:x1].reshape(-1, 3)
        cur[r['key']] = [round(float(v), 1) for v in (np.median(px, 0) if r['stat'] == 'median' else px.mean(0))]
    if update or not basep.exists():
        basep.write_text(json.dumps(cur, ensure_ascii=False, indent=1))
        print('基准已写入', basep, cur)
        return 0
    base = json.loads(basep.read_text())
    bad = 0
    for k, v in cur.items():
        b = base.get(k)
        if not b:
            continue
        dv = (sum(v) / 3) / (sum(b) / 3) - 1
        flag = '❌' if abs(dv) > GLOBAL_TOL else '✅'
        bad += abs(dv) > GLOBAL_TOL
        print(f'{flag} {k}：现在 {v}，基准 {b}，亮度变化 {dv:+.0%}')
    return 1 if bad else 0


if __name__ == '__main__':
    mode = sys.argv[1]
    if mode == 'landmark':
        sys.exit(landmark(Path(sys.argv[2]), sys.argv[3]))
    else:
        sys.exit(global_(Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4] == '1'))

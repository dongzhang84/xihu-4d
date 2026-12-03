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
POKE_MAX = 25           # 屋面上细碎的"别的东西"（戳出屋面的墙顶、枋子）超过这么多像素就报
EAVE_FLICKER_MAX = 80  # 檐角近景：成块变化超过这么多算不过关（硬山房墀头叠面时 110–249，修好后 ≤ 11）
FLICKER_MAX = 150       # 镜头挪 2 厘米前后，成块变化的像素超过这么多就报（叠面闪烁）
ROOT = Path(__file__).resolve().parent.parent


def shift_and(m, n):
    """腐蚀：n 像素内全是 True 才保留（去掉细线、留下成块的）"""
    out = m.copy()
    for dy in range(-n, n + 1):
        for dx in range(-n, n + 1):
            out &= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def shift_or(m, n):
    """膨胀"""
    out = m.copy()
    for dy in range(-n, n + 1):
        for dx in range(-n, n + 1):
            out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def mark(base, mask, path):
    o = base.astype(np.uint8).copy()
    o[shift_or(mask, 1)] = [255, 0, 0]
    Image.fromarray(o).save(path)


def manual_items(kinds):
    """从 docs/踩坑清单.md 的表格里挑出"人看"、并且适用于这个景点里有的构件类型的条目"""
    p = ROOT / 'docs' / '踩坑清单.md'
    if not p.exists():
        return []
    out = []
    for line in p.read_text().splitlines():
        cols = [c.strip() for c in line.strip().strip('|').split('|')]
        if len(cols) != 9 or not cols[0][:1].isalpha() or not cols[0][1:].isdigit():
            continue
        code, prob, _, _, _, _, how, apply, img = cols
        tags = {t.strip() for t in apply.replace('，', ',').split(',')}
        if '人看' in how and ('通用' in tags or tags & set(kinds)):
            out.append((code, prob, img))
    return out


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
    problems, hints = [], []  # hints：屋面戳出、叠面闪烁、树穿房子三项还在试，只作提示、不算不过关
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
    # 屋面戳出：不画植被时，屋顶范围里（往里收 2 像素）出现细碎的别的颜色——墙顶、枋子从瓦面里露出来
    lines += ['', '| 机位 | 屋面戳出（细碎像素） | 叠面闪烁（成块变化像素） |', '|---|---|---|']
    for v in views:
        k = v['view']
        if k in ('远看', '俯视') or not (dirp / f'_nv_{k}.png').exists():  # 俯视：只画屋顶时没有别的东西投影，影子不同会误报
            continue
        roof, sky, nv = load(dirp / f'_roof_{k}.png'), load(dirp / f'_sky_{k}.png'), load(dirp / f'_nv_{k}.png')
        inner = shift_and(np.abs(roof - sky).max(axis=2) > 12, 2)
        other = inner & (np.abs(nv - roof).max(axis=2) > 30)
        thin = other & ~shift_or(shift_and(other, 2), 2)  # 只留细线、细点；成块的是挡在前面的别的房子，不算
        npoke = int(thin.sum())
        if npoke > POKE_MAX:
            hints.append(f'{k}：屋面上有 {npoke} 个细碎的别色像素（墙顶、枋子戳出屋面？）→ 看 _戳出_{k}.png')
            mark(nv, thin, dirp / f'_戳出_{k}.png')
        cell = f'{npoke}'
        if (dirp / f'_nv2_{k}.png').exists():
            nv2 = load(dirp / f'_nv2_{k}.png')
            blob = shift_and(np.abs(nv - nv2).max(axis=2) > 40, 1)  # 去掉 1 像素的轮廓视差，留成块的
            nfl = int(blob.sum())
            if nfl > FLICKER_MAX:
                hints.append(f'{k}：镜头挪 2 厘米有 {nfl} 个像素成块变化（两个面叠在一起闪？）→ 看 _闪烁_{k}.png')
                mark(nv, blob, dirp / f'_闪烁_{k}.png')
            lines.append(f'| {k} | {cell} | {nfl} |')
        else:
            lines.append(f'| {k} | {cell} | — |')
    sc_pre = json.loads((dirp / 'scene.json').read_text()) if (dirp / 'scene.json').exists() else {}
    # 檐角近景的叠面闪烁（2026-12-02：硬山房墀头和封檐板同平面，檐角一小块闪；固定机位太远查不出）
    eaves = json.loads((dirp / 'eaves.json').read_text()) if (dirp / 'eaves.json').exists() else []
    if eaves:
        lines += ['', '| 檐角 | 房子 | 叠面闪烁（成块变化像素） |', '|---|---|---|']
    for i, (nm, _c, _d) in enumerate(eaves):
        a, b = dirp / f'_nv_檐角{i}.png', dirp / f'_nv2_檐角{i}.png'
        if not (a.exists() and b.exists()):
            continue
        nv, nv2 = load(a), load(b)
        blob = shift_and(np.abs(nv - nv2).max(axis=2) > 40, 2)  # 近景视差大，收 2 像素去掉轮廓，只留成块闪的
        # 只看画面中间（檐角在中间）；远处的细柱、栏杆在镜头挪动时也会成块变，不算
        hh, ww = blob.shape
        win = np.zeros_like(blob); win[int(hh * 0.2):int(hh * 0.8), int(ww * 0.25):int(ww * 0.75)] = True
        blob = blob & win
        nfl = int(blob.sum())
        lines.append(f'| {i} | {nm} | {nfl} |')
        if nfl > EAVE_FLICKER_MAX:
            hints.append(f'檐角 {i}（{nm}）：镜头挪 2 厘米有 {nfl} 个像素成块变化（叠面闪？格子窗细纹也会变）→ 看 _闪烁_檐角{i}.png')
            mark(nv, blob, dirp / f'_闪烁_檐角{i}.png')
    # 页面加载时间（P01）：超过 20 秒报错（--gpu 下正常 5–8 秒）
    ls = sc_pre.get('loadSeconds')
    if ls is not None:
        lines += ['', f'页面加载 {ls} 秒']
        if ls > 20:
            problems.append(f'页面加载要 {ls} 秒（> 20 秒），用户会以为打不开（踩坑清单 P01）')
    # 叠面（Z01，几何检查）：同一平面上互相盖住的两个面
    for nm, npair, where, *_ in sc_pre.get('coplanar', []):
        hints.append(f'{nm}：有 {npair} 对三角形在同一平面上（或差不到 1 厘米）互相盖住，可能叠面闪烁（踩坑清单 Z01），一处在 {where}')
    for v in views:
        if v['camAboveGround'] < 1.0:
            problems.append(f"{v['view']}：相机离地只有 {v['camAboveGround']} 米（在地下或贴地）")
    sc = json.loads((dirp / 'scene.json').read_text()) if (dirp / 'scene.json').exists() else {'kinds': [], 'treeClash': []}
    # 桥端接没接上（踩坑清单 B01）：接亭的量到基座边，落岸的量到陆地；> 0.1 米报错
    for nm, end, gap in sc.get('bridgeJoints', []):
        if gap > 0.1:
            problems.append(f'桥端没接上：{nm}（{"起点" if end == "start" else "终点"}）离亭子基座 / 陆地 {gap} 米')
    # 栏杆两头离桥面端（接亭、落岸的一头）≤ 0.3 米（踩坑清单 B02）
    for nm, end, gap in sc.get('railJoints', []):
        if gap > 0.3:
            problems.append(f'栏杆没到头：{nm}（{"起点" if end == "start" else "终点"}）栏杆离桥面端 {gap} 米')
    # 驳岸、桥台、堤端墙下沿要低于湖面（踩坑清单 G07）
    for nm, y in sc.get('revetBottoms', []):
        if y > -0.5:
            problems.append(f'驳岸下沿没砌到水下：{nm} 下沿 {y} 米（应低于湖面 0.5 米以上）')
    # 桥头两侧驳岸砌到水下（踩坑清单 B03）：水下朝岸上打线没打到石头的点
    hc = sc.get('headCheck', [])
    if hc:
        problems.append(f'桥头驳岸有缝或没砌到水下：{len(hc)} 个点，例如 {hc[0][0]}（{"起点" if hc[0][1] == "start" else "终点"}）({hc[0][2]}, {hc[0][3]})')
    # 玉带桥桥头接岸（踩坑清单 B03）：桥脚一带向下打点有缝 / 露水，雁翅墙没砌到水下
    yc = sc.get('yudaiCheck', [])
    if yc:
        problems.append(f'玉带桥桥头接岸有问题：{len(yc)} 处，例如 {yc[0]}')
    for c in sc['treeClash']:
        hints.append(f'树冠穿进房子：房子中心 ({c[0]:.0f}, {c[1]:.0f})，树冠中心 ({c[2]}, {c[3]})、半径 {c[4]} 米')
    lines += ['', f'景点里有的构件类型：{"、".join(sc["kinds"]) or "（无）"}']
    lines += ['', '## 结论', '']
    lines += [f'- ❌ {p}' for p in problems] or ['- ✅ 自动检查全部通过']
    lines += [f'- ⚠️ 提示（可能误报，看图确认）：{h}' for h in hints]
    items = manual_items(sc['kinds'])
    lines += ['', '## 人工检查（踩坑清单里要人看、适用于这个景点的条目）', '']
    lines += [f'- [ ] {c} {pr} → 看 {img}.png' if img and img != '—' else f'- [ ] {c} {pr}' for c, pr, img in items] or ['- （无）']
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

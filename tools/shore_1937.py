"""1937 年地图 → “当年是陆地、今天是水面”的区域（底图提案第 2 步）。

输入：
  pictures/maps/1937_japan_20k_hangzhou_full.jpg  《二万分一杭州近傍圖》（Stanford jk583dp9826，不入库，见 pictures/index.csv）
  data/geo/gcp-1937.json   控制点（地图像素 ↔ 本地坐标），人工在放大图上读
  public/data/geo.json     今天的湖面（OSM），由 build_geo.py 生成
输出：
  data/geo/affine-1937.json      配准（仿射，global 全部点；west 苏堤六桥 + 西泠桥）
  data/geo/shore-1937-land.json  要改成陆地的区域（build_geo.py 读）
  data/geo/shore-1937-water.json 苏堤两侧 120 米内“1937 是水、今天是陆地”的区域（今天苏堤旁加出来的公园地块），改回水面
  --preview DIR：对照图 overlay.png（红=今天是水、1937 是陆地；蓝=反过来）和编号图 blobs.png

步骤：
  1. 仿射配准，误差约 40 米（全局）/ 27 米（西岸）。图本身有 2–3% 的局部变形，二次曲面反而更差。
  2. 1937 水面识别：地图上水面是间距约 11.4 像素的蓝色横线。对 (B−R) 做竖直方向的带通（10.8–12 像素），
     局部振幅 > 2.5 为水（水面约 6，陆地 < 1）。
  3. 今天是水、离 1937 水面 40 米（配准误差）以外的连通块，逐块人工判读，选中的写进 SELECTED。
     地图上的大字会遮住横线被误判为陆地，所以不能全自动。
  4. 选中块外扩 40 米的范围内：今天是水、1937 不是水 → 陆地；1937 图上本来是水的（河道、小塘）保留。
用法：python3 tools/shore_1937.py [--preview DIR]
"""
import json, sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "pictures" / "maps" / "1937_japan_20k_hangzhou_full.jpg"
GEO = ROOT / "data" / "geo"
RES = 2.5                                 # 对比网格，米
X0, X1, Z0, Z1 = -3000, 1000, -700, 3700  # 对比范围（本地坐标）
CROP = (2600, 8300, 8200, 14700)          # 地图上覆盖西湖的像素范围
HATCH_THRESHOLD = 2.5
BUFFER = 16                               # 40 米 / 2.5

# 逐块判读结果（块编号由本脚本的连通块标记顺序决定，改了参数要重新判读）
SELECTED = {47: "茅家埠", 52: "茅家埠", 64: "毛家埠", 37: "金沙港", 39: "唐庄（今曲院风荷）", 31: "金沙港北",
            124: "乌龟潭", 127: "乌龟潭", 133: "乌龟潭", 140: "浴鹄湾", 135: "花港观鱼池塘"}
NOT_CHANGED = "刘庄院内水池（#87，拿不准）；南湖边缘（#134、#143、#145）；孤山、断桥边（#1、#5、#15、#29、#32，地图文字遮挡误判）；东岸湖滨一带（在配准误差以内）"


def box_blur(m, r):
    k = 2 * r + 1
    p = np.pad(m, r, mode="edge")
    c = np.pad(np.cumsum(np.cumsum(p, 0, dtype=np.float64), 1), ((1, 0), (1, 0)))
    return ((c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / (k * k)).astype(np.float32)


def dilate(m, n):
    m = m.copy()
    for _ in range(n):
        g = m.copy()
        g[1:] |= m[:-1]; g[:-1] |= m[1:]; g[:, 1:] |= m[:, :-1]; g[:, :-1] |= m[:, 1:]
        m = g
    return m


def fit_affine():
    pts = json.loads((GEO / "gcp-1937.json").read_text())["points"]
    names = [p["name"] for p in pts]
    P = np.array([p["px"] for p in pts], float)
    L = np.array([p["local"] for p in pts], float)
    A = np.c_[P, np.ones(len(P))]

    def fit(idx):
        M = np.linalg.lstsq(A[idx], L[idx], rcond=None)[0]
        return M, float(np.sqrt(np.mean(np.sum((A[idx] @ M - L[idx]) ** 2, 1))))

    Mg, rg = fit(list(range(len(P))))
    Mw, rw = fit([names.index(k) for k in ("西泠桥", "跨虹桥", "东浦桥", "压堤桥", "望山桥", "锁澜桥", "映波桥")])
    print(f"  配准：全局 RMS {rg:.1f} 米，西岸 RMS {rw:.1f} 米")
    out = {"notes": "像素(全图) -> 本地(米)：local = [px, py, 1] @ M", "global": {"M": Mg.tolist(), "rms_m": round(rg, 1)},
           "west": {"M": Mw.tolist(), "rms_m": round(rw, 1)}}
    (GEO / "affine-1937.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))
    return Mg, Mw


def rasterize(rings, X, Z):
    from matplotlib.path import Path as MPath
    pts = np.c_[X.ravel(), Z.ravel()]
    w = np.zeros(X.shape, bool)
    for r in rings:
        w ^= MPath(np.array(r)).contains_points(pts).reshape(X.shape)
    return w


def main():
    Image.MAX_IMAGE_PIXELS = None
    Mg, Mw = fit_affine()
    full = np.asarray(Image.open(MAP).convert("RGB"))
    cx0, cy0, cx1, cy1 = CROP
    a = full[cy0:cy1, cx0:cx1].astype(np.float32)
    br = a[..., 2] - a[..., 0]
    br -= br.mean()
    y = np.arange(br.shape[0], dtype=np.float32)[:, None] + cy0
    amp = np.zeros_like(br)
    for per in (10.8, 11.4, 12.0):
        w = 2 * np.pi / per
        amp = np.maximum(amp, np.hypot(box_blur(br * np.cos(w * y), 24), box_blur(br * np.sin(w * y), 24)))
    del a, br
    amp = amp[::4, ::4]  # 每 4 像素取一个（判读时就是这样算的，块编号依赖它）

    xs = np.arange(X0, X1, RES) + RES / 2
    zs = np.arange(Z0, Z1, RES) + RES / 2
    X, Z = np.meshgrid(xs, zs)

    def inv(M):
        q = np.stack([X - M[2, 0], Z - M[2, 1]], -1) @ np.linalg.inv(M[:2].T).T
        return q[..., 0], q[..., 1]

    (gx, gy), (wx, wy) = inv(Mg), inv(Mw)
    t = np.clip((X + 1100) / 200, 0, 1)  # x < −1100 用西岸配准，−900 以东用全局，中间过渡
    px, py = wx * (1 - t) + gx * t, wy * (1 - t) + gy * t
    ix = np.clip(np.round((px - cx0) / 4).astype(int), 0, amp.shape[1] - 1)
    iy = np.clip(np.round((py - cy0) / 4).astype(int), 0, amp.shape[0] - 1)
    water1937 = amp[iy, ix] > HATCH_THRESHOLD

    geo = json.loads((ROOT / "public" / "data" / "geo.json").read_text())
    today = rasterize(geo["lake"]["outer"] + geo["lake"]["inner"], X, Z)
    # 已经扣过 1937 陆地的 geo.json 不影响：geo.json 的湖环是 OSM 原样

    lost = today & ~dilate(water1937, BUFFER)
    lab = np.zeros(lost.shape, int)
    n = 0
    H, W = lost.shape
    for i0, j0 in zip(*np.nonzero(lost)):
        if lab[i0, j0]:
            continue
        n += 1
        q = deque([(i0, j0)])
        lab[i0, j0] = n
        while q:
            i, j = q.popleft()
            for a_, b_ in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                if 0 <= a_ < H and 0 <= b_ < W and lost[a_, b_] and not lab[a_, b_]:
                    lab[a_, b_] = n
                    q.append((a_, b_))

    sel = np.isin(lab, list(SELECTED))
    land = today & dilate(sel, BUFFER) & ~water1937
    land = dilate(land, 1) & today
    ha = float(land.sum() * RES * RES / 1e4)
    print(f"  改成陆地：{ha:.1f} 公顷（{'、'.join(sorted(set(SELECTED.values())))}）")

    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    rings = []
    for seg in plt.contour(xs, zs, land.astype(float), levels=[0.5]).allsegs[0]:
        P = np.array(seg)
        if len(P) < 4 or 0.5 * abs(np.dot(P[:-1, 0], P[1:, 1]) - np.dot(P[1:, 0], P[:-1, 1])) < 200:
            continue
        if not np.allclose(P[0], P[-1]):
            P = np.vstack([P, P[:1]])
        rings.append(np.round(P, 1).tolist())
    (GEO / "shore-1937-land.json").write_text(json.dumps({
        "notes": "1937 年《二万分一杭州近傍圖》上是陆地、今天（OSM）是水面的区域，按用户决定做成陆地。由 tools/shore_1937.py 生成，"
                 "做法见该脚本说明。环按偶奇规则（洞是保留的水面）。本地坐标，米。",
        "date": "2026-11-30", "source": "pictures/maps/1937_japan_20k_hangzhou_full.jpg",
        "areas": sorted(set(SELECTED.values())), "hectares": round(ha, 1), "not_changed": NOT_CHANGED, "rings": rings,
    }, ensure_ascii=False))
    print(f"  写出 {len(rings)} 个环 → data/geo/shore-1937-land.json")

    # 苏堤两侧：1937 是水、今天是陆地 → 水（只取苏堤 120 米内；其余地方不动）
    sys.path.insert(0, str(ROOT / "tools"))
    from build_geo import dist_to_polyline
    sudi = [tuple(p) for p in geo["sudi"]]
    near = dist_to_polyline(sudi, xs, zs) < 120
    gain = water1937 & ~today & near
    gain = dilate(gain, 1) & near & ~today
    wrings = []
    for seg in plt.contour(xs, zs, gain.astype(float), levels=[0.5]).allsegs[0]:
        P = np.array(seg)
        if len(P) < 4 or 0.5 * abs(np.dot(P[:-1, 0], P[1:, 1]) - np.dot(P[1:, 0], P[:-1, 1])) < 150:
            continue
        if not np.allclose(P[0], P[-1]):
            P = np.vstack([P, P[:1]])
        wrings.append(np.round(P, 1).tolist())
    gha = float(gain.sum() * RES * RES / 1e4)
    (GEO / "shore-1937-water.json").write_text(json.dumps({
        "notes": "苏堤两侧 120 米内，1937 图上是水、今天（OSM）是陆地的区域——今天苏堤旁加出来的公园地块（苏堤 1927–1937 年才加宽）。build_geo.py 把它们改回水面。由 tools/shore_1937.py 生成。",
        "date": "2026-12-01", "hectares": round(gha, 1), "rings": wrings}, ensure_ascii=False))
    print(f"  苏堤两侧改回水面：{gha:.1f} 公顷，{len(wrings)} 个环 → data/geo/shore-1937-water.json")

    if "--preview" in sys.argv:
        d = Path(sys.argv[sys.argv.index("--preview") + 1])
        d.mkdir(parents=True, exist_ok=True)
        rgb = full[np.clip(np.round(py).astype(int), 0, full.shape[0] - 1),
                   np.clip(np.round(px).astype(int), 0, full.shape[1] - 1)].astype(float) * 0.75 + 64
        for mask, col in ((today & ~water1937, (230, 40, 40)), (water1937 & ~today, (30, 90, 235))):
            rgb[mask] = rgb[mask] * 0.35 + np.array(col) * 0.65
        img = Image.fromarray(rgb.astype(np.uint8))
        g = ImageDraw.Draw(img)
        for k in range(1, n + 1):
            ii, jj = np.nonzero(lab == k)
            if len(ii) * RES * RES / 1e4 < 0.3:
                continue
            g.rectangle([jj.min(), ii.min(), jj.max(), ii.max()], outline=(0, 0, 0) if k not in SELECTED else (0, 140, 0), width=3)
            g.text((jj.min() + 4, ii.min() + 4), f"#{k}", fill=(0, 0, 0))
        img.save(d / "overlay.png")
        print(f"  对照图 → {d / 'overlay.png'}（绿框=改成陆地，黑框=不改）")


if __name__ == "__main__":
    main()

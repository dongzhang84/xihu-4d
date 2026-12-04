"""钱塘江（杭州段）草图：从 1937 日本 1:20000《杭州近傍图》描江面 → 本地坐标 → data/features/qiantang.json（2026-12-03）。

用法：python3 -I tools/qiantang_1937.py      （需要 numpy、scipy、matplotlib、Pillow；pictures/ 里要有 1937 原图）
1. 原图缩到 1/6，按颜色挑江面（浅蓝灰：r−b < 9、g−r > −3、185 < r < 224），开闭运算，取江心一点所在的连通块，填洞。
2. 像素 → 本地：data/geo/affine-1937.json 的全图仿射（西湖一带准）+ 薄板样条修正——西湖一带修正为 0，
   六和塔（OSM way 159184108）、凤山门遗址（OSM way 464513223）两点对准（原仿射在这两点偏 210 / 160 米）。
3. 轮廓（matplotlib contour）→ Douglas-Peucker 8 米 → 裁到模型地形范围。
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.interpolate import RBFInterpolator
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parents[1]
Image.MAX_IMAGE_PIXELS = None
SRC = ROOT / 'pictures/maps/1937_japan_20k_hangzhou_full.jpg'
OLA, OLO, RE = 30.2609005, 120.1470305, 6371000
C = math.cos(math.radians(OLA))
def loc(lat, lon): return np.array([math.radians(lon - OLO) * RE * C, -math.radians(lat - OLA) * RE])

full = Image.open(SRC); W0 = full.width
im = full.resize((full.width // 6, full.height // 6)); sc = W0 / im.width
a = np.asarray(im.convert('RGB')).astype(int); r, g, b = a[..., 0], a[..., 1], a[..., 2]
water = ((r - b) < 9) & ((g - r) > -3) & (r < 224) & (r > 185)
water = nd.binary_closing(nd.binary_opening(water, iterations=1), iterations=4)
lab, _ = nd.label(water)
river = nd.binary_fill_holes(nd.binary_closing(lab == lab[2366, 1690], iterations=6))  # 江心一点（1/6 图像素）

G = np.array(json.load(open(ROOT / 'data/geo/affine-1937.json'))['global']['M'])
gaff = lambda P: np.c_[P, np.ones(len(P))] @ G
Ai = np.linalg.inv(G[:2])
anch = [(-1500, -500), (500, -500), (-1500, 1500), (500, 1500), (-500, 500), (800, 2300), (-2500, 500), (1000, 1000), (-3000, -1500), (1500, -1500)]
cp_px = [(np.array(l) - G[2]) @ Ai for l in anch]; cp_d = [np.zeros(2) for _ in anch]
CTRL = {'六和塔': ((4025, 18118), loc(30.19833, 120.12661)), '凤山门': ((8490, 13825), loc(30.2272, 120.16639))}  # 原图像素（塔符号 / 城门转角）
for p, l in CTRL.values(): cp_px.append(np.array(p, float)); cp_d.append(l - gaff(np.array([p], float))[0])
rbf = RBFInterpolator(np.array(cp_px), np.array(cp_d), kernel='thin_plate_spline')
f = lambda P: gaff(P) + rbf(P)

def dp(pts, eps):
    if len(pts) < 3: return pts
    A, B = pts[0], pts[-1]; ab = B - A; n = np.hypot(*ab) or 1
    d = np.abs(ab[0] * (pts[:, 1] - A[1]) - ab[1] * (pts[:, 0] - A[0])) / n; i = d.argmax()
    return np.vstack([dp(pts[:i + 1], eps)[:-1], dp(pts[i:], eps)]) if d[i] > eps else np.array([A, B])
seg = max(plt.contour(river.astype(float), levels=[0.5]).allsegs[0], key=len)
L = f(seg * sc); k = len(L) // 2; L = np.vstack([dp(L[:k + 1], 8)[:-1], dp(L[k:], 8)])

X0, X1, Z0, Z1 = -7000, 3990, -3000, 7990  # 模型地形范围（public/data/terrain.json）
def clip(poly, inside, inter):
    out = []
    for i in range(len(poly)):
        p, q = poly[i - 1], poly[i]
        if inside(q):
            if not inside(p): out.append(inter(p, q))
            out.append(q)
        elif inside(p): out.append(inter(p, q))
    return out
ix = lambda x0: (lambda p, q: [x0, p[1] + (q[1] - p[1]) * (x0 - p[0]) / (q[0] - p[0])])
iz = lambda z0: (lambda p, q: [p[0] + (q[0] - p[0]) * (z0 - p[1]) / (q[1] - p[1]), z0])
P = L.tolist()
P = clip(P, lambda q: q[0] >= X0, ix(X0)); P = clip(P, lambda q: q[0] <= X1, ix(X1))
P = clip(P, lambda q: q[1] >= Z0, iz(Z0)); P = clip(P, lambda q: q[1] <= Z1, iz(Z1))
labels_px = {'六和塔': (4025, 18118), '闸口（江墅铁路闸口站）': (5880, 17190), '白塔': (5585, 17495), '南星桥': (9120, 14850), '海潮寺': (9915, 13435), '之江学校（1911 年迁来）': (3210, 18360)}
out = ROOT / 'data/features/qiantang.json'
d = json.load(open(out)) if out.exists() else {}
d['rings'] = [[[round(x, 1), round(z, 1)] for x, z in P]]
d['labels'] = {k: f(np.array([v], float))[0].round(1).tolist() for k, v in labels_px.items()}
json.dump(d, open(out, 'w'), ensure_ascii=False, indent=1)
print('江面轮廓', len(P), '点 →', out)

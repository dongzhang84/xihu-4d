"""1915 年杭州城骨架：老地图对齐、描图换算、对照图。

C 类背景（杭州老城）建模第 ② 步。城墙、城门、河道、街道这些“1915 年有什么”只取 1910 年代的老图，
坐标靠今天还在的同一实物定（OSM：断桥、凤山水门、钱塘门遗址、清泰门遗址、中河、东河、
建在城墙基上的环城北/西/东路、新市场的老路口）。1937 图不用来取内容。

输入：
  data/geo/gcp-1915-maps.json   每张老图的控制点（像素 ↔ 本地米）和线约束
  data/geo/osm-city-ref.json    今天的河道、道路（OSM 2026-12-02），只作对齐约束和对照
  data/geo/city-1915-trace.json 描图原始数据（老图像素）
  public/data/geo.json、terrain.json/bin  模型湖面和地形（画底图）
  pictures/杭州老城/*.jpg        老图（不进库；只有 render 的老图叠加要用）
输出：
  data/geo/city-1915.json                     骨架（本地坐标，米）+ 各图对齐残差 + 城市范围
  design/杭州城/city-1915-overlay.jpg         模型平面底图 + 骨架 + 景点
  design/杭州城/city-1915-oldmap-overlay.jpg  对齐后的老地图_2 半透明叠底图 + 骨架

拟合：二次多项式（线约束迭代投影 8 次）+ 薄板样条残差修正（scipy RBFInterpolator，smoothing 30000）。
残差报告里 quad = 只用二次多项式；tps = 加样条修正后；loo = 去掉该点重拟合后的预测误差（更接近真实精度）。

本地坐标：断桥原点，x 向东、z 向南，米（同 tools/build_geo.py）。
用法：/usr/local/bin/python3 tools/city_1915.py [fit|build|render|all]
"""
import json, math, sys
from pathlib import Path

import numpy as np
from scipy.interpolate import RBFInterpolator, griddata

ROOT = Path(__file__).resolve().parent.parent
GEO = ROOT / "data" / "geo"
ORIGIN_LAT, ORIGIN_LON = 30.2609005, 120.1470305
R = 6378137.0
COSLAT = math.cos(math.radians(ORIGIN_LAT))


def from_local(x, z):
    lat = ORIGIN_LAT - math.degrees(z / R)
    lon = ORIGIN_LON + math.degrees(x / (R * COSLAT))
    return lat, lon


# ---------------------------------------------------------------- 拟合

def _design(P, order):
    x, y = P[:, 0], P[:, 1]
    cols = [np.ones_like(x), x, y]
    if order >= 2:
        cols += [x * x, x * y, y * y]
    return np.stack(cols, 1)


def poly_fit(px, loc, order, w):
    px = np.asarray(px, float); loc = np.asarray(loc, float); w = np.asarray(w, float)
    s = px.mean(0); sc = px.std()
    A = _design((px - s) / sc, order)
    C, *_ = np.linalg.lstsq(A * w[:, None], loc * w[:, None], rcond=None)
    return lambda q: _design((np.atleast_2d(np.asarray(q, float)) - s) / sc, order) @ C


REF = None


def ref_segments(name, zr, xr=None):
    global REF
    if REF is None:
        REF = json.loads((GEO / "osm-city-ref.json").read_text())
    S = []
    for k in ("canals", "roads"):
        for w in REF[k]:
            if w["name"] != name:
                continue
            p = w["pts"]
            for a, b in zip(p[:-1], p[1:]):
                if zr[0] <= a[1] <= zr[1] and zr[0] <= b[1] <= zr[1] and (xr is None or xr[0] <= a[0] <= xr[1]):
                    S.append((a, b))
    return np.array(S, float)


def nearest_on(S, q):
    A = S[:, 0]; B = S[:, 1]; AB = B - A
    t = np.clip(((q - A) * AB).sum(1) / np.maximum((AB * AB).sum(1), 1e-9), 0, 1)
    P = A + t[:, None] * AB
    d = np.linalg.norm(P - q, axis=1); i = d.argmin()
    return P[i], d[i]


class MapTransform:
    def __init__(self, mid, cfg):
        self.id = mid; self.cfg = cfg
        pts = [p for p in cfg["points"] if not p.get("skip")]
        self.gcp = pts
        gpx = [p["px"] for p in pts]; gloc = [p["local"] for p in pts]; gw = [p.get("w", 1) for p in pts]
        order = cfg.get("order", 2)
        f = poly_fit(gpx, gloc, 1, gw)
        for _ in range(8):
            px, loc, w, tag = list(gpx), list(gloc), list(gw), ["gcp"] * len(gpx)
            for l in cfg.get("lines", []):
                S = ref_segments(l["canal"], l["zrange"], l.get("xrange"))
                for q in l["px"]:
                    P, _ = nearest_on(S, f(q)[0])
                    px.append(q); loc.append(P.tolist()); w.append(l.get("w", 0.5)); tag.append(l["canal"])
            f = poly_fit(px, loc, order, w)
        self.quad = f
        self.px = np.array(px, float); self.loc = np.array(loc, float); self.w = np.array(w, float); self.tag = tag
        self.order = order; self.smooth = cfg.get("smoothing", 30000)
        self.rbf = self._rbf(self.px, self.loc, self.w, f)

    def _rbf(self, px, loc, w, f):
        return RBFInterpolator(px, loc - f(px), kernel="thin_plate_spline",
                               smoothing=self.smooth / np.maximum(w, 0.1), degree=1)

    def __call__(self, q):
        q = np.atleast_2d(np.asarray(q, float))
        return self.quad(q) + self.rbf(q)

    def report(self):
        rq = np.linalg.norm(self.quad(self.px) - self.loc, axis=1)
        rt = np.linalg.norm(self(self.px) - self.loc, axis=1)
        gcp = []
        for i, p in enumerate(self.gcp):
            m = np.arange(len(self.px)) != i
            f2 = poly_fit(self.px[m], self.loc[m], self.order, self.w[m])
            r2 = self._rbf(self.px[m], self.loc[m], self.w[m], f2)
            e = np.linalg.norm(f2(self.px[i:i + 1]) + r2(self.px[i:i + 1]) - self.loc[i])
            gcp.append({"name": p["name"], "px": p["px"], "local": p["local"], "w": p.get("w", 1),
                        "quad_m": round(float(rq[i]), 1), "tps_m": round(float(rt[i]), 1), "loo_m": round(float(e), 1)})
        n = len(self.gcp)
        rms = lambda a: round(float(np.sqrt(np.mean(np.square(a)))), 1)
        lines = {}
        for name in dict.fromkeys(self.tag[n:]):
            ii = [i for i, t in enumerate(self.tag) if t == name]
            lines[name] = {"n": len(ii), "quad_rms_m": rms(rq[ii]), "tps_rms_m": rms(rt[ii])}
        return {"title": self.cfg["title"], "n_gcp": n,
                "gcp_rms_quad_m": rms(rq[:n]), "gcp_rms_tps_m": rms(rt[:n]),
                "gcp_rms_loo_m": rms([g["loo_m"] for g in gcp]), "gcp": gcp, "lines": lines}


_TF = {}


def transforms():
    if not _TF:
        cfg = json.loads((GEO / "gcp-1915-maps.json").read_text())["maps"]
        for k, c in cfg.items():
            _TF[k] = MapTransform(k, c)
    return _TF


# ---------------------------------------------------------------- 描图换算

def r1(a):
    return [[round(float(x), 1), round(float(z), 1)] for x, z in a]


def poly_len(p):
    p = np.asarray(p); return float(np.linalg.norm(np.diff(p, axis=0), axis=1).sum())


def poly_area(p):
    p = np.asarray(p); x, z = p[:, 0], p[:, 1]
    return 0.5 * abs(np.dot(x, np.roll(z, -1)) - np.dot(z, np.roll(x, -1)))


def build():
    tf = transforms()
    cfg = json.loads((GEO / "gcp-1915-maps.json").read_text())["maps"]
    tr = json.loads((GEO / "city-1915-trace.json").read_text())
    src = lambda m: {"n21": "1921 印《杭州城近旁图》杭州城北部（1913 实测）", "m2": "杭州老地图_2（约 1913–1914）",
                     "j15": "1915 日本铁道院 Hangchow 图"}[m]
    out = {"notes": "1915 年杭州城骨架。本地坐标（米，断桥原点，x 东 z 南）。内容只取 1910 年代老图，坐标按今天还在的实物对齐，"
                    "见 docs/research/杭州城_调研.md 第 8 节、tools/city_1915.py。原始描图（老图像素）在 data/geo/city-1915-trace.json。"
                    "confidence：高 = 实测图且和今天实物对得上；中 = 老图清楚、位置误差约 30–60 米；低 = 老图看不清或只是示意、误差可达 100 米。",
           "generated_by": "tools/city_1915.py build"}
    # 城墙
    walls = []
    prev_end = None
    for seg in tr["wall"]:
        p = tf[seg["map"]](seg["px"])
        if seg.get("join_prev") and prev_end is not None:
            p[0] = prev_end
        walls.append({**{k: v for k, v in seg.items() if k not in ("px", "map", "join_prev", "join_next_to_first")},
                      "source": src(seg["map"]), "pts": p})
        prev_end = p[-1]
        if seg.get("join_next_to_first"):
            walls[-1]["pts"] = np.vstack([p, walls[0]["pts"][0]])
    for w in walls:
        w["length_m"] = round(poly_len(w["pts"]))
        w["pts"] = r1(w["pts"])
    out["wall"] = walls
    ring = []
    for w in walls:
        ring += w["pts"][(1 if ring else 0):]
    ring = np.array(ring[:-1])
    xs, zs = ring[:, 0], ring[:, 1]
    # 南北长：沿主方向（PCA）量
    c = ring - ring.mean(0); ev, evec = np.linalg.eigh(np.cov(c.T)); ax = evec[:, -1]; ax2 = evec[:, 0]
    proj = c @ ax; proj2 = c @ ax2
    rows = []
    for t in np.linspace(proj.min() + 50, proj.max() - 50, 40):
        # 该位置的东西宽：与主轴垂直的截线长度
        pts = []
        for a, b in zip(np.vstack([ring, ring[:1]])[:-1], np.vstack([ring, ring[:1]])[1:]):
            pa, pb = (a - ring.mean(0)) @ ax, (b - ring.mean(0)) @ ax
            if (pa - t) * (pb - t) <= 0 and pa != pb:
                s = (t - pa) / (pb - pa); q = a + s * (b - a); pts.append((q - ring.mean(0)) @ ax2)
        if len(pts) >= 2:
            rows.append(max(pts) - min(pts))
    out["extent"] = {
        "wall_ring_length_m": round(poly_len(np.vstack([ring, ring[:1]]))),
        "area_inside_wall_km2": round(poly_area(ring) / 1e6, 2),
        "bbox_local_m": {"x": [round(float(xs.min())), round(float(xs.max()))], "z": [round(float(zs.min())), round(float(zs.max()))]},
        "length_along_axis_m": round(float(proj.max() - proj.min())),
        "axis_bearing_deg": round(float((math.degrees(math.atan2(ax[0], -ax[1])) + 360) % 180), 1),
        "width_m": {"min": round(min(rows)), "median": round(float(np.median(rows))), "max": round(max(rows))},
        "notes": "城墙一圈（含已拆西墙临湖段）围出的面积；长 = 沿城的主方向量，宽 = 垂直方向截线长度（40 处取样）。axis_bearing 是主方向与正北的夹角（向东为正）"}
    # 城门
    gates = []
    for g in tr["gates"]:
        x, z = tf[g["map"]]([g["px"]])[0]
        lat, lon = from_local(x, z)
        gates.append({**{k: v for k, v in g.items() if k not in ("px", "map")}, "source": src(g["map"]),
                      "x": round(float(x), 1), "z": round(float(z), 1), "lat": round(lat, 6), "lon": round(lon, 6)})
    out["gates"] = gates
    # 旗营 / 新市场
    q = tr["qiying"][0]
    out["qiying"] = {"name": q["name"], "source": src(q["map"]), "confidence": q["confidence"], "notes": q["notes"],
                     "polygon": r1(tf[q["map"]](q["px"])),
                     "area_km2": round(poly_area(tf[q["map"]](q["px"])) / 1e6, 2),
                     "newmarket_roads": [{**{k: v for k, v in s.items() if k not in ("px", "map")}, "source": src(s["map"]),
                                          "status_1915": "1914 规划、1915 年路网已划（多为新路基、两旁空地）[据调研文档]",
                                          "pts": r1(tf[s["map"]](s["px"]))} for s in tr["newmarket_roads"]]}
    out["canals"] = [{**{k: v for k, v in s.items() if k not in ("px", "map")}, "source": src(s["map"]),
                      "pts": r1(tf[s["map"]](s["px"]))} for s in tr["canals"]]
    out["streets"] = [{**{k: v for k, v in s.items() if k not in ("px", "map")}, "source": src(s["map"]),
                       "pts": r1(tf[s["map"]](s["px"]))} for s in tr["streets"]]
    out["alignment"] = {k: t.report() for k, t in tf.items()}
    out["check_vs_today"] = check_vs_today(out)
    (GEO / "city-1915.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    return out


def check_vs_today(out):
    """骨架和今天同一实物的距离（只作核对，不参与描图）。"""
    def dist_to(name, pts, zr=(-3000, 5000), xr=None):
        S = ref_segments(name, zr, xr)
        d = [nearest_on(S, np.array(p))[1] for p in pts]
        return {"median_m": round(float(np.median(d)), 1), "max_m": round(float(np.max(d)), 1), "n": len(d)}
    W = {w["name"]: w["pts"] for w in out["wall"]}
    C = {c["name"]: c["pts"] for c in out["canals"]}
    S = {s["name"]: s["pts"] for s in out["streets"]}
    res = {
        "北墙 ↔ 环城北路": dist_to("环城北路", W["北墙（西北角—城东北角）"], (-2000, -1400)),
        "东墙北段 ↔ 环城东路": dist_to("环城东路", W["东墙北段（城东北角—庆春门）"], (-2000, 1000)),
        "西墙北段 ↔ 环城西路": dist_to("环城西路", W["西墙北段（钱塘门—武林门—西北角）"][:-1], (-1600, 100)),
        "中河 ↔ 今中河（庆春路以南）": dist_to("中河", [p for p in C["中河"] if p[1] > 0], (-200, 4000)),
        "东河 ↔ 今东河": dist_to("东河", [p for p in C["东河"] if p[1] < 1400], (-2000, 1500)),
        "御街 ↔ 今中山中路/南路": dist_to("中山中路", [p for p in S["御街（大街）"] if p[1] < 2300], (-100, 2400)),
        "庆春街 ↔ 今庆春路": dist_to("庆春路", S["庆春街"]),
        "荐桥街 ↔ 今清泰街": dist_to("清泰街", S["荐桥街—清泰门直街"]),
        "浣纱河（新市场以南）↔ 浣纱渠": dist_to("浣纱渠", [p for p in C["浣纱河（清湖河）"] if 0 < p[1] < 1200]),
    }
    for nm, mod in [("延龄路（今延安路湖滨段）", "延安路"), ("平海路", "平海路"), ("兴武路（今开元路）", "开元路"), ("迎紫路（今解放路西段）", "解放路")]:
        p = [r["pts"] for r in out["qiying"]["newmarket_roads"] if r["name"] == nm][0]
        res[f"{nm} ↔ 今{mod}"] = dist_to(mod, p)
    return res


# ---------------------------------------------------------------- 画图

X0, X1, Z0, Z1, RES = -1700.0, 5300.0, -2300.0, 4100.0, 2.5


def font(sz):
    from PIL import ImageFont
    for f in ("/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Hiragino Sans GB.ttc"):
        try:
            return ImageFont.truetype(f, sz)
        except OSError:
            pass
    return ImageFont.load_default()


def T(x, z):
    return ((x - X0) / RES, (z - Z0) / RES)


def basemap():
    """模型俯视平面图：湖面（public/data/geo.json）、地形（terrain.bin，10 米等高线）。"""
    from PIL import Image, ImageDraw
    import contourpy
    W, H = int((X1 - X0) / RES), int((Z1 - Z0) / RES)
    tj = json.loads((ROOT / "public/data/terrain.json").read_text())
    hgt = np.fromfile(ROOT / "public/data/terrain.bin", dtype="<i2").reshape(tj["nz"], tj["nx"]) * tj["unit"]
    gx = tj["x0"] + np.arange(tj["nx"]) * tj["cell"]; gz = tj["z0"] + np.arange(tj["nz"]) * tj["cell"]
    # 地形高度着色（浅绿 → 黄褐），地形范围外按平地
    xs = X0 + (np.arange(W) + 0.5) * RES; zs = Z0 + (np.arange(H) + 0.5) * RES
    ix = np.clip(((xs - tj["x0"]) / tj["cell"]).astype(int), 0, tj["nx"] - 1)
    iz = np.clip(((zs - tj["z0"]) / tj["cell"]).astype(int), 0, tj["nz"] - 1)
    hh = hgt[iz][:, ix]
    outside = (xs[None, :] > gx[-1]) | (zs[:, None] > gz[-1])
    hh = np.where(outside, 3.0, hh)
    t = np.clip(hh / 150.0, 0, 1)[..., None]
    low = np.array([226, 236, 214.0]); high = np.array([205, 196, 160.0])
    rgb = (low * (1 - t) + high * t)
    # 简单山影
    gzz, gxx = np.gradient(hh)
    shade = np.clip(1 - 0.03 * (gxx - gzz), 0.8, 1.1)[..., None]
    img = Image.fromarray(np.clip(rgb * shade, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img, "RGBA")
    # 等高线
    cg = contourpy.contour_generator(gx, gz, hgt)
    for lev in range(10, 400, 10):
        for line in cg.lines(lev):
            d.line([T(x, z) for x, z in line], fill=(140, 120, 80, 110 if lev % 50 else 190), width=1)
    # 湖面
    geo = json.loads((ROOT / "public/data/geo.json").read_text())
    for ring in geo["lake"]["outer"]:
        d.polygon([T(x, z) for x, z in ring], fill=(168, 205, 232))
    for ring in geo["lake"]["inner"]:
        d.polygon([T(x, z) for x, z in ring], fill=tuple(int(v) for v in low))
    d.line([T(x, z) for x, z in geo["baidi"]], fill=(150, 140, 110), width=3)
    d.line([T(x, z) for x, z in geo["sudi"]], fill=(150, 140, 110), width=3)
    return img


def landmarks():
    F = ROOT / "data/features"
    pl = lambda f: json.loads((F / f).read_text()).get("placement", {})
    geo = json.loads((ROOT / "public/data/geo.json").read_text())
    L = [("断桥", 0, 0), ("锦带桥", geo["bridges"]["jindaiqiao"]["x"], geo["bridges"]["jindaiqiao"]["z"]),
         ("平湖秋月", pl("pinghuqiuyue.json")["x"], pl("pinghuqiuyue.json")["z"]),
         ("西泠桥", pl("xilingqiao.json")["x"], pl("xilingqiao.json")["z"]),
         ("保俶塔", geo["baochuta"]["x"], geo["baochuta"]["z"]),
         ("三潭印月", -630, 2200), ("雷峰塔", pl("leifengta.json")["x"], pl("leifengta.json")["z"]),
         ("花港观鱼", -940, 2958)]
    return L


def draw_skeleton(img, data, alpha=255, labels=True):
    from PIL import ImageDraw
    d = ImageDraw.Draw(img, "RGBA")
    f14, f18, f22 = font(28), font(32), font(40)

    def dashed(pts, col, wd, dash=14, gap=10):
        pts = [T(*p) for p in pts]
        for a, b in zip(pts[:-1], pts[1:]):
            L = math.dist(a, b); n = max(1, int(L // (dash + gap)) + 1)
            for i in range(n):
                s0 = i * (dash + gap) / L; s1 = min(1, (i * (dash + gap) + dash) / L)
                if s0 >= 1: break
                d.line([(a[0] + (b[0] - a[0]) * s0, a[1] + (b[1] - a[1]) * s0), (a[0] + (b[0] - a[0]) * s1, a[1] + (b[1] - a[1]) * s1)], fill=col, width=wd)

    q = data["qiying"]
    d.line([T(*p) for p in q["polygon"]], fill=(235, 130, 0, alpha), width=4)
    for c in data["canals"]:
        wd = 7 if "护城" in c["name"] or "贴沙" in c["name"] else 5 if c["confidence"] != "低" else 3
        d.line([T(*p) for p in c["pts"]], fill=(30, 110, 220, alpha), width=wd)
    for s in q["newmarket_roads"]:
        d.line([T(*p) for p in s["pts"]], fill=(110, 110, 110, alpha), width=4 if s["grade"] == "一等路" else 2)
    for s in data["streets"]:
        d.line([T(*p) for p in s["pts"]], fill=(20, 20, 20, alpha), width=4 if s["confidence"] != "低" else 3)
    for w in data["wall"]:
        if w.get("demolished"):
            dashed(w["pts"], (220, 20, 20, alpha), 6)
        else:
            d.line([T(*p) for p in w["pts"]], fill=(220, 20, 20, alpha), width=8, joint="curve")
    if not labels:
        return
    for g in data["gates"]:
        x, y = T(g["x"], g["z"])
        r = 9 if g["kind"] == "旱门" else 6
        fill = (0, 0, 0) if g["exists_1915"] else (255, 255, 255) if g["exists_1915"] is False else (150, 150, 150)
        d.ellipse([x - r, y - r, x + r, y + r], fill=fill, outline=(0, 0, 0), width=2)
        nm = g["name"] if g["kind"] == "旱门" else g["name"].split("（")[0]
        lab = nm + ("（已拆）" if g["exists_1915"] is False else "（存疑）" if g["exists_1915"] is None else "")
        f = f18 if g["kind"] == "旱门" else f14
        if g["kind"] == "旱门":
            tx, ty = x + 12, y - 16
        else:  # 水门：标在点的左下，免得和旱门重叠
            tx, ty = x - 12 - d.textlength(lab, font=f), y + 4
        d.text((tx, ty), lab, font=f, fill=(0, 0, 0), stroke_width=4, stroke_fill=(255, 255, 255))
    for name, (x, z) in [("中河", (2010, 1150)), ("东河", (2730, -300)), ("浣纱河", (1590, 750)), ("市河", (1720, 1250)),
                         ("贴沙河", (3560, -900)), ("吴山", (1180, 2470)), ("旗营旧址/新市场", (1150, 1060)),
                         ("御街", (1770, 1700)), ("庆春街", (2300, 20)), ("西湖", (-700, 600))]:
        X, Y = T(x, z)
        d.text((X, Y), name, font=f18 if name != "西湖" else f22, fill=(40, 60, 120) if "河" in name or name == "西湖" else (60, 60, 60),
               stroke_width=3, stroke_fill=(255, 255, 255))


def draw_landmarks(img):
    from PIL import ImageDraw
    d = ImageDraw.Draw(img, "RGBA"); f = font(28)
    for n, x, z in landmarks():
        X, Y = T(x, z)
        d.rectangle([X - 7, Y - 7, X + 7, Y + 7], fill=(120, 0, 160), outline=(255, 255, 255), width=2)
        d.text((X + 11, Y - 14), n, font=f, fill=(90, 0, 130), stroke_width=4, stroke_fill=(255, 255, 255))


def draw_frame(img, title, sub):
    from PIL import ImageDraw
    d = ImageDraw.Draw(img, "RGBA")
    W, H = img.size
    for x in range(-1500, 5001, 500):
        X, _ = T(x, 0); d.line([(X, 0), (X, H)], fill=(0, 0, 0, 35), width=1); d.text((X + 3, H - 30), f"x={x}", font=font(20), fill=(80, 80, 80))
    for z in range(-2000, 4001, 500):
        _, Y = T(0, z); d.line([(0, Y), (W, Y)], fill=(0, 0, 0, 35), width=1); d.text((4, Y + 3), f"z={z}", font=font(20), fill=(80, 80, 80))
    d.rectangle([0, 0, W, 112], fill=(255, 255, 255, 215))
    d.text((24, 12), title, font=font(44), fill=(0, 0, 0))
    d.text((24, 66), sub, font=font(26), fill=(60, 60, 60))
    # 比例尺、北
    X, Y = W - 560, H - 90
    d.rectangle([X - 20, Y - 50, W - 20, H - 20], fill=(255, 255, 255, 215))
    d.line([(X, Y), (X + 1000 / RES, Y)], fill=(0, 0, 0), width=6)
    d.text((X, Y + 8), "0          500         1000 米", font=font(24), fill=(0, 0, 0))
    d.text((W - 90, Y - 46), "北↑", font=font(30), fill=(0, 0, 0))
    # 图例
    lx, ly = W - 660, 140
    d.rectangle([lx - 16, ly - 12, W - 20, ly + 330], fill=(255, 255, 255, 225))
    items = [((220, 20, 20), "城墙（1915 在）", 8, False), ((220, 20, 20), "城墙（已拆，1912–1914）", 6, True),
             ((30, 110, 220), "河道", 5, False), ((20, 20, 20), "老城街道", 4, False), ((110, 110, 110), "新市场路网（1914 规划）", 4, False),
             ((235, 130, 0), "旗营旧址（1914 拆平）", 4, False)]
    for i, (c, t, wd, dash) in enumerate(items):
        y = ly + 14 + i * 38
        if dash:
            for k in range(3): d.line([(lx + k * 24, y), (lx + k * 24 + 14, y)], fill=c, width=wd)
        else:
            d.line([(lx, y), (lx + 62, y)], fill=c, width=wd)
        d.text((lx + 78, y - 15), t, font=font(26), fill=(0, 0, 0))
    y = ly + 14 + 6 * 38
    d.ellipse([lx + 22, y - 9, lx + 40, y + 9], fill=(0, 0, 0)); d.text((lx + 78, y - 15), "城门（1915 在；白 = 已拆，灰 = 存疑；小 = 水门）", font=font(22), fill=(0, 0, 0))
    y += 38
    d.rectangle([lx + 24, y - 7, lx + 38, y + 7], fill=(120, 0, 160)); d.text((lx + 78, y - 15), "模型里已有的景点（参照）", font=font(26), fill=(0, 0, 0))


def warp_oldmap(mid):
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    tf = transforms()[mid]
    im = Image.open(ROOT / tf.cfg["image"]).convert("RGB"); a = np.asarray(im)
    Hh, Ww = a.shape[:2]
    gx, gy = np.meshgrid(np.arange(0, Ww, 4.0), np.arange(0, Hh, 4.0))
    P = np.c_[gx.ravel(), gy.ravel()]; L = tf(P)
    W, H = int((X1 - X0) / RES), int((Z1 - Z0) / RES)
    ox, oz = np.meshgrid(X0 + (np.arange(W) + 0.5) * RES, Z0 + (np.arange(H) + 0.5) * RES)
    Q = np.c_[ox.ravel(), oz.ravel()]
    px = griddata(L, P, Q, method="linear")
    ok = np.isfinite(px).all(1)
    pi = np.zeros((len(Q), 2), int); pi[ok] = np.round(px[ok]).astype(int)
    ok &= (pi[:, 0] >= 0) & (pi[:, 0] < Ww) & (pi[:, 1] >= 0) & (pi[:, 1] < Hh)
    o = np.zeros((len(Q), 4), np.uint8)
    o[ok, :3] = a[pi[ok, 1], pi[ok, 0]]; o[ok, 3] = 255
    return Image.fromarray(o.reshape(H, W, 4), "RGBA")


def render(data):
    from PIL import Image
    outdir = ROOT / "design/杭州城"  # 2026-12-03 截图挪进 design/杭州城/
    ext = data["extent"]
    base = basemap()
    img = base.copy()
    draw_skeleton(img, data)
    draw_landmarks(img)
    draw_frame(img, "1915 年杭州城骨架（叠在模型平面底图上）",
               f"内容取 1913–1915 年老图：城墙内约 {ext['area_inside_wall_km2']} 平方公里，城墙一圈约 {ext['wall_ring_length_m'] / 1000:.1f} 公里；"
               f"底图 = 模型湖面 + 地形（10 米等高线）。tools/city_1915.py")
    img.convert("RGB").save(outdir / "city-1915-overlay.jpg", quality=82, optimize=True)
    for mid, name, fn in [("m2", "杭州老地图_2（约 1913–1914）", "city-1915-oldmap-overlay.jpg"),
                          ("n21", "1921 印《杭州城近旁图》北部（1913 实测）", "city-1915-oldmap-overlay-1921.jpg")]:
        w = warp_oldmap(mid)
        img = base.copy().convert("RGBA")
        wa = np.asarray(w).copy(); wa[..., 3] = (wa[..., 3].astype(float) * 0.62).astype(np.uint8)
        img = Image.alpha_composite(img, Image.fromarray(wa, "RGBA"))
        draw_skeleton(img, data, alpha=230)
        draw_landmarks(img)
        rep = data["alignment"][mid]
        draw_frame(img, f"对齐后的{name}叠底图 + 1915 骨架",
                   f"控制点 {rep['n_gcp']} 个：二次多项式残差 {rep['gcp_rms_quad_m']} 米，加样条修正 {rep['gcp_rms_tps_m']} 米，留一检验 {rep['gcp_rms_loo_m']} 米（均方根）")
        img.convert("RGB").save(outdir / fn, quality=80, optimize=True)


# ---- 西北角按 1937 外邦图改（2026-12-14，用户定："可以"）----
# 1937《二万分一杭州近傍图》（Stanford jk583dp9826）在原图上描城墙，用 data/geo/affine-1937.json 的 global 换算。
# z −950 以南 1937 墙线和这里的骨架、今天的环城西路重合（钱塘门差 20 米）。往北 1937 的城墙往东北拐，
# 门在 (622, −1430)，约 (830, −1608) 接上北墙。原来骨架顺着今天的环城西路画到 (275, −1560)，多画进一块三角，
# 门放在今天叫"武林门"的公交站一带。今万向公园 (532, −1449)，1994 年"古武林门"碑在园内。图 docs/figures/武林门-配准-1937图与模型.png
NW1937_WALL = [(484.9, -1029.4), (554.1, -1112.5), (588.7, -1162.8), (605.5, -1248.6), (610.1, -1335.1), (621.7, -1429.9),
               (630.1, -1472.8), (647.2, -1524.0), (690.4, -1573.7), (742.6, -1597.0)]
NW1937_JOIN = (830.0, -1608.5)   # 落在原北墙 (529.1,−1581.9)–(1026.5,−1625.9) 这一段上
NW1937_GATE = (621.7, -1429.9)
NW1937_RIVER = [(687.3, -1525.3), (708.5, -1486.1), (723.0, -1415.9), (730.6, -1328.8), (790.0, -1250.0)]  # 浣纱河北端：出城处、洗马桥（1937），再斜接回原来的中线 [推测]


def _offset(pts, d, away_from=(1800.0, 0.0)):
    """折线往城外平移 d 米（逐点取两边法线平均，朝离城中心远的一侧）"""
    P = np.asarray(pts, float); out = []
    for i in range(len(P)):
        a = P[max(i - 1, 0)]; b = P[min(i + 1, len(P) - 1)]; t = (b - a) / np.linalg.norm(b - a); n = np.array([-t[1], t[0]])
        if np.dot(P[i] + n - np.array(away_from), P[i] + n - np.array(away_from)) < np.dot(P[i] - n - np.array(away_from), P[i] - n - np.array(away_from)): n = -n
        out.append(P[i] + n * d)
    return [[round(float(x), 1), round(float(z), 1)] for x, z in out]


def lane_frame(out):
    """巷子网格的原点和范围（同 src/landmarks/cityStreets.ts：原点 = 城墙各点平均，u 沿城的主方向）"""
    ring = np.array([p for w in out["wall"] for p in w["pts"]], float); o = ring.mean(0)
    b = math.radians(out["extent"]["axis_bearing_deg"]); a = np.array([math.sin(b), -math.cos(b)]); q = np.array([math.cos(b), math.sin(b)])
    u = (ring - o) @ a; v = (ring - o) @ q
    return {"ox": round(float(o[0]), 3), "oz": round(float(o[1]), 3), "u0": round(float(u.min()), 3), "u1": round(float(u.max()), 3),
            "v0": round(float(v.min()), 3), "v1": round(float(v.max()), 3),
            "notes": "2026-12-14 西北角改墙前的城墙算出来的，固定住：改墙不让全城巷子网格挪动（cityStreets.ts 有它就用它）"}


def nw1937(out):
    if out.get("nw1937"): return out
    out["lane_frame"] = lane_frame(out)
    W = {w["name"]: w for w in out["wall"]}
    west = W["西墙北段（钱塘门—武林门—西北角）"]; north = W["北墙（西北角—城东北角）"]
    keep = [p for p in west["pts"] if p[1] > -1000]
    west["pts"] = keep + [list(p) for p in NW1937_WALL] + [list(NW1937_JOIN)]
    west["notes"] = (west.get("notes", "") + " 2026-12-14：z −1000 以北按 1937 外邦图改（原来顺今环城西路画到西北角 (275, −1560)，不对）").strip()
    north["pts"] = [list(NW1937_JOIN)] + [p for p in north["pts"] if p[0] > NW1937_JOIN[0]]
    for w in (west, north): w["length_m"] = round(poly_len(np.array(w["pts"])))
    for g in out["gates"]:
        if g["name"] == "武林门":
            g.update(x=NW1937_GATE[0], z=NW1937_GATE[1], confidence="中", source="1937《二万分一杭州近傍图》（Stanford jk583dp9826）",
                     notes="北关门。1937 外邦图门在西墙北端、西北角转弯下面约 110 米，门洞朝西，门外西护城河。今万向公园离这里 90 米，1994 年“古武林门”碑在园内。原来按 1915 日本铁道院图放在 (322, −1210)，那是今天的“武林门”公交站一带。照片 武林门城楼与贞节牌坊_UMN_1913-1925")
    for g in out["gates"]:
        if g["name"] in ("武林门", "武林水门"): lat, lon = from_local(g["x"], g["z"]); g["lat"], g["lon"] = round(lat, 6), round(lon, 6)
    C = {c["name"]: c for c in out["canals"]}
    # 浣纱河这次不动：它排在河道表中间，改中线会让后面几条河的河街随机数全变（全城院落跟着重排）。
    # 1937 图上它在武林门北边约 100 米出城（NW1937_RIVER），以后单独做（用 drawFrom 那样只改画法、不改中线）
    wm = C["西护城河（名称待查，今古新河一线）"]; nm = C["北护城河"]
    wm["pts"] = [p for p in wm["pts"] if p[1] > -1000] + _offset(NW1937_WALL + [NW1937_JOIN], 35)
    wm["notes"] += " 2026-12-14：z −1000 以北跟着 1937 城墙改，仍贴墙外 35 米"
    j = _offset([NW1937_WALL[-1], NW1937_JOIN, (1026.5, -1625.9)], 56)[1]
    nm["pts"] = [j] + [p for p in nm["pts"] if p[0] > NW1937_JOIN[0] + 50]
    out["nw1937"] = "2026-12-14 西北角按 1937 外邦图改过（tools/city_1915.py nw1937）"
    return out


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "all"
    if cmd == "nw1937":  # 只改西北角，不重跑 build（build 会丢掉后来手补的西护城河等）
        f = GEO / "city-1915.json"; d = json.loads(f.read_text()); f.write_text(json.dumps(nw1937(d), ensure_ascii=False, indent=1)); print(d["nw1937"]); return
    if cmd == "fit":
        for k, t in transforms().items():
            r = t.report()
            print(f"{k}: {r['title']}")
            print(f"  控制点 {r['n_gcp']}：quad {r['gcp_rms_quad_m']} / tps {r['gcp_rms_tps_m']} / 留一 {r['gcp_rms_loo_m']} 米")
            for g in r["gcp"]:
                print(f"    {g['name']:14s} quad {g['quad_m']:6.1f}  tps {g['tps_m']:6.1f}  loo {g['loo_m']:6.1f}")
            for n, l in r["lines"].items():
                print(f"  线 {n}（{l['n']} 点）：quad {l['quad_rms_m']} / tps {l['tps_rms_m']} 米")
        return
    data = build()
    print(json.dumps(data["extent"], ensure_ascii=False))
    print(json.dumps(data["check_vs_today"], ensure_ascii=False, indent=1))
    if cmd in ("render", "all"):
        render(data)


if __name__ == "__main__":
    main()

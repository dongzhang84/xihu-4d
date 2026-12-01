"""老照片山脊线对比（底图提案第 4 步）。

1. 用平地上的已知点（岛、桥、亭，位置来自 OSM）反算照片的机位：位置、朝向、俯仰、焦距（假设相机水平，roll=0）。
   山不参与定机位，免得循环论证。
2. 按这个机位，从高程算出山脊线（逐列找最大仰角；含地球曲率和折射 k=0.13），叠到照片上。
   两条线：模型高度场（public/data/terrain.bin，场景实际用的）和 Copernicus 原始（整格，看场景范围外的远山）。
3. 照片山脊线：逐列从上往下找天空→山的亮度跳变（可人工修正）。

用法：python3 tools/ridgeline.py data/photo-align/<名>.json [--out DIR]
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.optimize import least_squares

ROOT = Path(__file__).resolve().parent.parent
ORIGIN_LAT, ORIGIN_LON = 30.2609005, 120.1470305
R = 6378137.0
COSLAT = math.cos(math.radians(ORIGIN_LAT))
K_REFR = 0.13


def cam_axes(yaw, pitch):
    # yaw：从北（−z）顺时针到东（+x）；pitch：向上为正
    f = np.array([math.sin(yaw) * math.cos(pitch), math.sin(pitch), -math.cos(yaw) * math.cos(pitch)])
    r = np.array([math.cos(yaw), 0.0, math.sin(yaw)])
    u = np.cross(r, f)
    return f, r, u


def cam_axes_roll(yaw, pitch, roll):
    f, r, u = cam_axes(yaw, pitch)
    c, s = math.cos(roll), math.sin(roll)
    return f, c * r + s * u, -s * r + c * u


def project(p, P, W, H):
    x, y, z, yaw, pitch, foc = p[:6]
    roll, ox, oy = (p[6], p[7], p[8]) if len(p) > 6 else (0.0, 0.0, 0.0)
    f, r, u = cam_axes_roll(yaw, pitch, roll)
    d = np.atleast_2d(P) - np.array([x, y, z])
    dist = np.hypot(d[:, 0], d[:, 2])
    d = d.copy()
    d[:, 1] -= dist ** 2 * (1 - K_REFR) / (2 * R)  # 曲率
    zc = d @ f
    return np.c_[W / 2 + ox + foc * (d @ r) / zc, H / 2 + oy - foc * (d @ u) / zc]


_HF = None


def ground_at(x, z):
    """模型高度场双线性插值（相对湖面）"""
    global _HF
    if _HF is None:
        _HF = load_heightfield()
    m, h = _HF
    i = (z - m["z0"]) / m["cell"]
    j = (x - m["x0"]) / m["cell"]
    ii, jj = int(i), int(j)
    fi, fj = i - ii, j - jj
    return float(h[ii, jj] * (1 - fi) * (1 - fj) + h[ii, jj + 1] * (1 - fi) * fj + h[ii + 1, jj] * fi * (1 - fj) + h[ii + 1, jj + 1] * fi * fj)


def ground_vec(px, pz):
    global _HF
    if _HF is None:
        _HF = load_heightfield()
    m, h = _HF
    i = np.clip((pz - m["z0"]) / m["cell"], 0, m["nz"] - 1.001)
    j = np.clip((px - m["x0"]) / m["cell"], 0, m["nx"] - 1.001)
    ii, jj = i.astype(int), j.astype(int)
    fi, fj = i - ii, j - jj
    return h[ii, jj] * (1 - fi) * (1 - fj) + h[ii, jj + 1] * (1 - fi) * fj + h[ii + 1, jj] * fi * (1 - fj) + h[ii + 1, jj + 1] * fi * fj


def photo_shoreline(gray, sc):
    """照片远岸水线：逐列从 y_from 往下，第一个“下面 10 行平均都比 lake_min 亮”的行"""
    cols = np.arange(sc["x_range"][0], sc["x_range"][1], sc.get("step", 40))
    ys = []
    for c in cols:
        col = gray[sc["y_from"]:sc["y_to"], c - 2:c + 3].mean(1)
        run = np.convolve(col > sc["lake_min"], np.ones(10), "valid")
        k = np.nonzero(run >= 10)[0]
        ys.append(sc["y_from"] + k[0] if len(k) else np.nan)
    return cols, np.array(ys, float)


def model_shoreline(p, cols, W, H, sc):
    """模型远岸：沿该列方位走，过了 min_dist 之后先见到水，再见到连续 ≥150 米陆地的起点"""
    x, y, z, yaw, pitch, foc = p[:6]
    f, r, u = cam_axes_roll(yaw, pitch, p[6])
    ds = np.arange(sc.get("min_dist", 1200), 9000, 5.0)
    out = []
    for c in cols:
        d3 = f + (c - W / 2 - p[7]) / foc * r
        az = math.atan2(d3[0], -d3[2])
        px, pz = x + ds * math.sin(az), z - ds * math.cos(az)
        land = ground_vec(px, pz) > 0
        k = np.nonzero(~land)[0]
        if not len(k):
            out.append(np.nan); continue
        k0 = k[0]
        run = np.convolve(land[k0:].astype(int), np.ones(30, int), "valid")
        q = np.nonzero(run >= 30)[0]
        if not len(q):
            out.append(np.nan); continue
        kk = k0 + q[0]
        # 投影：只要 v（列坐标用 c 本身）
        v = project(p, np.array([[px[kk], 0.0, pz[kk]]]), W, H)[0, 1]
        out.append(v)
    return np.array(out, float)


def solve(cfg, W, H):
    pts = cfg["control"]
    P = np.array([pt["local"] for pt in pts], float)
    uv = np.array([pt["px"] for pt in pts], float)
    g = cfg["guess"]
    p0 = np.array([g["x"], g["y"], g["z"], math.radians(g["yaw"]), math.radians(g["pitch"]), g["focal_px"], 0.0, 0.0, 0.0])
    lo = np.array([g["x"] - 1500, 5, g["z"] - 1500, p0[3] - 1, -0.6, 200, -0.1, -W / 3, -H / 3])
    hi = np.array([g["x"] + 1500, 400, g["z"] + 1500, p0[3] + 1, 0.6, 20000, 0.1, W / 3, H / 3])
    names = ["x", "y", "z", "yaw", "pitch", "focal", "roll", "ox", "oy"]
    free = np.array([n in cfg.get("free", ["x", "y", "z", "yaw", "pitch", "focal"]) for n in names])

    on_ground = cfg.get("on_ground")  # 机位高度 = 地面 + 这么多米（人站在地上拍）

    def full(q):
        p = p0.copy()
        p[free] = q
        if on_ground is not None:
            p[1] = ground_at(p[0], p[2]) + on_ground
        return p

    sc = cfg.get("shoreline")
    if sc:
        gray = np.asarray(Image.open(ROOT / cfg["photo"]).convert("L")).astype(float)
        s_cols, s_ys = photo_shoreline(gray, sc)
        okc = ~np.isnan(s_ys)
        s_cols, s_ys = s_cols[okc], s_ys[okc]
        wgt = sc.get("weight", 0.5)

    def resid(q):
        p = full(q)
        rr = [(project(p, P, W, H) - uv).ravel()]
        if sc:
            mv = model_shoreline(p, s_cols, W, H, sc)
            e = np.where(np.isnan(mv), 50.0, mv - s_ys)
            rr.append(wgt * np.clip(e, -150, 150))
        return np.concatenate(rr)

    res = least_squares(resid, p0[free], bounds=(lo[free], hi[free]), diff_step=1e-3)
    p = full(res.x)
    r = (project(p, P, W, H) - uv)
    n_eq = 2 * len(P) + (len(s_cols) if sc else 0)
    print(f"  自由参数 {free.sum()} 个，方程 {n_eq} 个（控制点 {2 * len(P)}" + (f"，远岸水线 {len(s_cols)} 列）" if sc else "）"))
    if sc:
        mv = model_shoreline(p, s_cols, W, H, sc)
        e = mv - s_ys
        print(f"  远岸水线残差：中位 {np.nanmedian(np.abs(e)):.1f} 像素，最大 {np.nanmax(np.abs(e)):.1f}")
        cfg["_shore"] = (s_cols, s_ys, mv)
    return p, r


def load_heightfield():
    m = json.loads((ROOT / "public/data/terrain.json").read_text())
    h = np.frombuffer((ROOT / "public/data/terrain.bin").read_bytes(), "<i2").reshape(m["nz"], m["nx"]) / 10.0
    return m, h


def skyline_from(sample, p, W, H, step=10.0, maxd=16000.0):
    """逐列：沿视线方位找最大“像高”。sample(x, z) -> 地面高（相对湖面），超出范围返回 nan。"""
    x, y, z, yaw, pitch, foc = p[:6]
    f, r, u = cam_axes_roll(yaw, pitch, p[6])
    cols = np.arange(0, W, 4)
    out = np.full(len(cols), np.nan)
    ds = np.arange(60.0, maxd, step)
    for k, c in enumerate(cols):
        # 该列中心射线的水平方位
        dir3 = f + (c - W / 2 - p[7]) / foc * r
        az = math.atan2(dir3[0], -dir3[2])
        px = x + ds * math.sin(az)
        pz = z - ds * math.cos(az)
        hh = sample(px, pz)
        ok = ~np.isnan(hh)
        if not ok.any():
            continue
        P3 = np.c_[px[ok], hh[ok], pz[ok]]
        v = project(p, P3, W, H)[:, 1]
        out[k] = v.min()
    return cols, out


def main():
    cfg = json.loads(Path(sys.argv[1]).read_text())
    out_dir = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else Path(".")
    out_dir.mkdir(parents=True, exist_ok=True)
    im = Image.open(ROOT / cfg["photo"]).convert("RGB")
    W, H = im.size
    p, r = solve(cfg, W, H)
    print(f"  机位：x {p[0]:.0f}  高 {p[1]:.0f}  z {p[2]:.0f}  朝向 {math.degrees(p[3]):.1f}°  俯仰 {math.degrees(p[4]):.2f}°  "
          f"焦距 {p[5]:.0f} 像素（水平视角 {math.degrees(2 * math.atan(W / 2 / p[5])):.1f}°）  横滚 {math.degrees(p[6]):.2f}°  画面中心偏移 ({p[7]:.0f}, {p[8]:.0f})")
    for pt, e in zip(cfg["control"], r):
        print(f"    {pt['name']}：残差 {math.hypot(*e):.1f} 像素")

    m, h = load_heightfield()

    def hf(px, pz):
        i = (pz - m["z0"]) / m["cell"]
        j = (px - m["x0"]) / m["cell"]
        ok = (i >= 0) & (i < m["nz"] - 1) & (j >= 0) & (j < m["nx"] - 1)
        v = np.full(px.shape, np.nan)
        ii, jj = np.floor(i[ok]).astype(int), np.floor(j[ok]).astype(int)
        fi, fj = i[ok] - ii, j[ok] - jj
        v[ok] = (h[ii, jj] * (1 - fi) * (1 - fj) + h[ii, jj + 1] * (1 - fi) * fj + h[ii + 1, jj] * fi * (1 - fj) + h[ii + 1, jj + 1] * fi * fj)
        return v

    import tifffile
    cop = tifffile.imread(ROOT / "tools/.cache/Copernicus_DSM_COG_10_N30_00_E120_00_DEM.tif").astype(np.float32) - m["lakeLevel"]

    def cf(px, pz):
        lat = ORIGIN_LAT - np.degrees(pz / R)
        lon = ORIGIN_LON + np.degrees(px / (R * COSLAT))
        i = (31 - lat) * 3600 - 0.5
        j = (lon - 120) * 3600 - 0.5
        ii = np.clip(np.round(i).astype(int), 0, 3599)
        jj = np.clip(np.round(j).astype(int), 0, 3599)
        return cop[ii, jj].astype(float)

    cols, sky_m = skyline_from(hf, p, W, H)
    _, sky_c = skyline_from(cf, p, W, H, step=15.0, maxd=25000.0)

    # 照片山脊线：逐列从上往下，亮度相对天空下降超过阈值的第一个点
    g = np.asarray(im.convert("L")).astype(float)
    top, bot = cfg.get("sky_search", [0, H // 2])
    sky_p = np.full(len(cols), np.nan)
    for k, c in enumerate(cols):
        col = g[top:bot, max(0, c - 2):c + 3].mean(1)
        ref = np.median(col[:15])
        idx = np.nonzero(col < ref - cfg.get("sky_drop", 25))[0]
        if len(idx):
            sky_p[k] = top + idx[0]

    img = im.copy()
    d = ImageDraw.Draw(img)

    def poly(ys, col, w):
        seg = []
        for c, v in zip(cols, ys):
            if np.isnan(v) or v < 0 or v > H:
                if len(seg) > 1:
                    d.line(seg, fill=col, width=w)
                seg = []
            else:
                seg.append((c, v))
        if len(seg) > 1:
            d.line(seg, fill=col, width=w)

    if "_shore" in cfg:
        s_cols, s_ys, mv = cfg["_shore"]
        for c, a, b in zip(s_cols, s_ys, mv):
            d.ellipse([c - 4, a - 4, c + 4, a + 4], outline=(40, 200, 40), width=2)
            if not np.isnan(b):
                d.line([(c - 8, b), (c + 8, b)], fill=(255, 140, 0), width=3)
    poly(sky_c, (40, 120, 255), 3)
    poly(sky_m, (255, 40, 40), 3)
    poly(sky_p, (40, 200, 40), 2)
    for pt in cfg["control"]:
        u, v = project(p, np.array([pt["local"]], float), W, H)[0]
        d.ellipse([u - 6, v - 6, u + 6, v + 6], outline=(255, 200, 0), width=3)
        d.ellipse([pt["px"][0] - 3, pt["px"][1] - 3, pt["px"][0] + 3, pt["px"][1] + 3], fill=(255, 0, 255))
    name = Path(sys.argv[1]).stem
    img.save(out_dir / f"{name}_ridge.jpg", quality=88)
    diff_m = sky_m - sky_p
    diff_c = sky_c - sky_p
    deg = math.degrees(1 / p[5])
    print(f"  山脊线（模型−照片，像素；正=模型偏低）：中位 {np.nanmedian(diff_m):+.1f}，四分位 {np.nanpercentile(diff_m, 25):+.1f}~{np.nanpercentile(diff_m, 75):+.1f}"
          f"（1 像素 ≈ {deg * 60:.1f} 角分）")
    print(f"  Copernicus 原始整格：中位 {np.nanmedian(diff_c):+.1f}")
    json.dump({"camera": {"x": p[0], "y": p[1], "z": p[2], "yaw_deg": math.degrees(p[3]), "pitch_deg": math.degrees(p[4]), "focal_px": p[5],
                          "roll_deg": math.degrees(p[6]), "offset_px": [p[7], p[8]]},
               "cols": cols.tolist(), "model": np.where(np.isnan(sky_m), None, sky_m).tolist(),
               "copernicus": np.where(np.isnan(sky_c), None, sky_c).tolist(), "photo": np.where(np.isnan(sky_p), None, sky_p).tolist()},
              open(out_dir / f"{name}_ridge.json", "w"))
    print(f"  → {out_dir / (name + '_ridge.jpg')}")


if __name__ == "__main__":
    main()

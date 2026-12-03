"""把 OpenStreetMap 和公开高程数据加工成场景用的数据。

输入：
  data/geo/osm-raw.json   Overpass 查询结果（西湖水面、白堤、几座桥、保俶塔）
  data/geo/shore-1937-land.json  1937 年是陆地、今天是水面的区域（西湖西进等），从水面里扣掉
  data/geo/pads.json      建筑台基处把地形削平（雷峰塔等）
  data/geo/sudi-osm.json  苏堤 8 段路 + 6 座桥（OSM），拼中线；1915 年的窄堤单独建模，这里把今天加宽的堤挖回水面
  高程                    Copernicus DEM GLO-30（2011–2015 测，30 米），北纬 30 东经 120 一格，缓存在 tools/.cache/
  土地覆盖                ESA WorldCover 2021（10 米），用来找林地和建成区，扣掉树冠和房屋高度
  （读 GeoTIFF 需要 tifffile 和 imagecodecs：pip install tifffile imagecodecs）
输出：
  public/data/geo.json     本地坐标下的湖面轮廓、白堤中线、桥和塔的位置
  public/data/terrain.bin  地形高度场，Int16 小端，单位 0.1 米，相对湖面
  public/data/terrain.json 高度场的尺寸和范围

本地坐标：以断桥（OSM 桥段中点）为原点，单位米，x 向东，z 向南，y 向上。
用法：python3 tools/build_geo.py [--fetch-osm]
"""
import io, json, math, subprocess, sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "tools" / ".cache"
OUT = ROOT / "public" / "data"
UA = {"User-Agent": "xihu-4d-build/0.1"}

# 断桥：OSM way 28538289 两端点的中点
ORIGIN_LAT, ORIGIN_LON = 30.2609005, 120.1470305
R = 6378137.0
COSLAT = math.cos(math.radians(ORIGIN_LAT))

# 高度场范围（本地坐标，米）和格距
X0, X1 = -7000.0, 4000.0  # 2026-12-02 往东扩 1 公里：杭州城东墙、贴沙河、铁路在 x≈3000–3550
Z0, Z1 = -3000.0, 8000.0
CELL = 12.5
DEM_ZOOM = 14  # 旧的 terrarium 瓦片（已不用，load_dem_terrarium 留作对照）

COP_TILE = "Copernicus_DSM_COG_10_N30_00_E120_00_DEM"
COP_URL = f"https://copernicus-dem-30m.s3.amazonaws.com/{COP_TILE}/{COP_TILE}.tif"
WC_TILE = "ESA_WorldCover_10m_2021_v200_N30E120_Map"
WC_URL = f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/{WC_TILE}.tif"
# 雷达测的是表面：林地测到树冠顶，城区测到屋顶。按土地覆盖扣掉一个估计高度。
# 林地：2026-11-30 核对，Copernicus 原始值孤山顶 38.3 米、宝石山 79.9 米，和常见说法（孤山 38、宝石山 78）
# 差 2 米以内——山顶上树冠抬高和 30 米像元把山尖抹平大致抵消。先扣 12 米试过，孤山被压到湖面以上 18 米，
# 不对，所以林地不扣（机制留着，以后用老照片山脊线再校）
TREE_H = 0.0    # WorldCover 10 类（林地）
# 建成区不按固定房高扣（试过扣 8 米，城东四成地面被压到湖面，渲染成泥滩），
# 改成取周围约 90 米内的最低值当地面（街道、空地测到的就是地面），见 main() 里的 min_filter

OSM_QUERY = """[out:json][timeout:90];(
relation(2308774);
way(1466925249);way(1466925248);way(1466919540);
way(28538289);way(28538285);way(28538286);way(29416781);way(28538290);way(4326974);
node(5312284654);node(5580634142);
way["natural"="water"](30.225,120.125,30.27,120.16);
relation["natural"="water"](30.225,120.125,30.27,120.16);
);out geom;"""


def to_local(lat, lon):
    x = math.radians(lon - ORIGIN_LON) * R * COSLAT
    z = -math.radians(lat - ORIGIN_LAT) * R
    return x, z


def from_local(x, z):
    lat = ORIGIN_LAT - math.degrees(z / R)
    lon = ORIGIN_LON + math.degrees(x / (R * COSLAT))
    return lat, lon


def stitch(ways):
    """把多段 way 首尾相接拼成闭合环。"""
    segs = [list(w) for w in ways if len(w) >= 2]
    rings = []
    while segs:
        ring = segs.pop(0)
        changed = True
        while ring[0] != ring[-1] and changed:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == ring[-1]:
                    ring += s[1:]
                elif s[-1] == ring[-1]:
                    ring += s[::-1][1:]
                elif s[-1] == ring[0]:
                    ring = s[:-1] + ring
                elif s[0] == ring[0]:
                    ring = s[::-1][:-1] + ring
                else:
                    continue
                segs.pop(i)
                changed = True
                break
        if ring[0] == ring[-1] and len(ring) >= 4:
            rings.append(ring)
        else:
            print(f"  警告：有一段没能闭合（{len(ring)} 个点），已丢弃", file=sys.stderr)
    return rings


def simplify(pts, tol):
    """Douglas–Peucker"""
    if len(pts) < 3:
        return pts
    a, b = np.array(pts[0]), np.array(pts[-1])
    ab = b - a
    n = np.hypot(*ab)
    P = np.array(pts[1:-1])
    if n == 0:
        d = np.hypot(*(P - a).T)
    else:
        d = np.abs(ab[0] * (P[:, 1] - a[1]) - ab[1] * (P[:, 0] - a[0])) / n
    i = int(np.argmax(d))
    if d[i] > tol:
        return simplify(pts[: i + 2], tol)[:-1] + simplify(pts[i + 1 :], tol)
    return [pts[0], pts[-1]]


def fetch(url, path):
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        # 用 curl 下载：部分 Python 安装没有配置根证书
        subprocess.run(["curl", "-sfL", "-A", UA["User-Agent"], "-o", str(path), url], check=True)
    return path.read_bytes()


def tile_xy(lat, lon, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n
    return x, y


def read_window(path, r0, r1, c0, c1):
    """只读 GeoTIFF 里 [r0:r1, c0:c1] 这一块（按瓦片解码，不把整张图读进内存）。"""
    import tifffile
    with tifffile.TiffFile(path) as tf:
        p = tf.pages[0]
        th, tw = p.tilelength, p.tilewidth
        ntx = (p.imagewidth + tw - 1) // tw
        out = np.zeros((r1 - r0, c1 - c0), p.dtype)
        fh = tf.filehandle
        for ty in range(r0 // th, (r1 - 1) // th + 1):
            for tx in range(c0 // tw, (c1 - 1) // tw + 1):
                i = ty * ntx + tx
                fh.seek(p.dataoffsets[i])
                tile = p.decode(fh.read(p.databytecounts[i]), i)[0].reshape(th, tw)
                y0, x0 = ty * th, tx * tw
                ys, ye, xs, xe = max(r0, y0), min(r1, y0 + th), max(c0, x0), min(c1, x0 + tw)
                out[ys - r0:ye - r0, xs - c0:xe - c0] = tile[ys - y0:ye - y0, xs - x0:xe - x0]
        return out


def grid_sampler(arr, lat_top, lon_left, res, nearest=False):
    """规则经纬网格（第 0 行在北，像元中心在 +0.5 处）的采样函数 (lat, lon) -> 值。"""
    H, W = arr.shape

    def sample(lat, lon):
        py = (lat_top - lat) / res - 0.5
        px = (lon - lon_left) / res - 0.5
        if nearest:
            return arr[np.clip(np.round(py).astype(int), 0, H - 1), np.clip(np.round(px).astype(int), 0, W - 1)]
        y0 = np.clip(np.floor(py).astype(int), 0, H - 2)
        x0 = np.clip(np.floor(px).astype(int), 0, W - 2)
        fy, fx = py - y0, px - x0
        return (arr[y0, x0] * (1 - fx) * (1 - fy) + arr[y0, x0 + 1] * fx * (1 - fy)
                + arr[y0 + 1, x0] * (1 - fx) * fy + arr[y0 + 1, x0 + 1] * fx * fy)

    return sample


def load_dem():
    """Copernicus GLO-30：北纬 30–31、东经 120–121 一格，3600×3600，1 角秒。"""
    path = CACHE / f"{COP_TILE}.tif"
    fetch(COP_URL, path)
    import tifffile
    a = tifffile.imread(path).astype(np.float32)
    return grid_sampler(a, 31.0, 120.0, 1 / 3600)


def load_landcover():
    """ESA WorldCover：北纬 30–33、东经 120–123 一格，10 米（1/12000 度）。只读场景范围那一块。"""
    path = CACHE / f"{WC_TILE}.tif"
    fetch(WC_URL, path)
    lat_n, lon_w = from_local(X0, Z0)
    lat_s, lon_e = from_local(X1, Z1)
    res = 1 / 12000
    r0, r1 = int((33 - lat_n) / res) - 2, int((33 - lat_s) / res) + 2
    c0, c1 = int((lon_w - 120) / res) - 2, int((lon_e - 120) / res) + 2
    a = read_window(path, r0, r1, c0, c1)
    return grid_sampler(a, 33 - r0 * res, 120 + c0 * res, res, nearest=True)


def load_dem_terrarium():
    """（旧）拼接覆盖范围的 terrarium 瓦片，返回采样函数 (lat, lon) -> 海拔（米）。"""
    lat_n, lon_w = from_local(X0, Z0)
    lat_s, lon_e = from_local(X1, Z1)
    tx0, ty0 = (int(v) for v in tile_xy(lat_n, lon_w, DEM_ZOOM))
    tx1, ty1 = (int(v) for v in tile_xy(lat_s, lon_e, DEM_ZOOM))
    W, H = (tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256
    mosaic = np.zeros((H, W), np.float32)
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{DEM_ZOOM}/{tx}/{ty}.png"
            raw = fetch(url, CACHE / f"terrarium_{DEM_ZOOM}_{tx}_{ty}.png")
            a = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB")).astype(np.float32)
            e = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
            mosaic[(ty - ty0) * 256 : (ty - ty0 + 1) * 256, (tx - tx0) * 256 : (tx - tx0 + 1) * 256] = e
    print(f"  高程瓦片 {tx1 - tx0 + 1}×{ty1 - ty0 + 1} 张")

    def sample(lat, lon):
        px, py = tile_xy(lat, lon, DEM_ZOOM)
        px = (px - tx0) * 256 - 0.5
        py = (py - ty0) * 256 - 0.5
        x0 = np.clip(np.floor(px).astype(int), 0, W - 2)
        y0 = np.clip(np.floor(py).astype(int), 0, H - 2)
        fx, fy = px - x0, py - y0
        return (mosaic[y0, x0] * (1 - fx) * (1 - fy) + mosaic[y0, x0 + 1] * fx * (1 - fy)
                + mosaic[y0 + 1, x0] * (1 - fx) * fy + mosaic[y0 + 1, x0 + 1] * fx * fy)

    return sample


def rasterize(rings, xs, zs):
    """偶奇规则：点在奇数个环里即为水面（外环加内环的岛）。"""
    X, Z = np.meshgrid(xs, zs)
    inside = np.zeros(X.shape, bool)
    for ring in rings:
        P = np.array(ring)
        x1, z1 = P[:-1, 0], P[:-1, 1]
        x2, z2 = P[1:, 0], P[1:, 1]
        for i in range(len(x1)):
            if z1[i] == z2[i]:
                continue
            c = ((z1[i] > Z) != (z2[i] > Z))
            xi = x1[i] + (Z - z1[i]) * (x2[i] - x1[i]) / (z2[i] - z1[i])
            inside ^= c & (X < xi)
    return inside


def dist_to_polyline(line, xs, zs, flat_start=False, flat_end=False):
    """到折线的距离。flat_start / flat_end：起点、终点是平头（端点以外不算），免得在岸上挖出一个半圆。"""
    X, Z = np.meshgrid(xs, zs)
    d = np.full(X.shape, np.inf)
    for k, ((ax, az), (bx, bz)) in enumerate(zip(line[:-1], line[1:])):
        vx, vz = bx - ax, bz - az
        t_raw = ((X - ax) * vx + (Z - az) * vz) / (vx * vx + vz * vz)
        t = np.clip(t_raw, 0, 1)
        dk = np.hypot(X - ax - t * vx, Z - az - t * vz)
        if flat_start and k == 0:
            dk = np.where(t_raw < 0, np.inf, dk)
        if flat_end and k == len(line) - 2:
            dk = np.where(t_raw > 1, np.inf, dk)
        d = np.minimum(d, dk)
    return d


def min_filter(a, r):
    """(2r+1)×(2r+1) 窗口最小值"""
    p = np.pad(a, r, mode="edge")
    out = np.full(a.shape, np.inf, a.dtype)
    H, W = a.shape
    for dy in range(2 * r + 1):
        for dx in range(2 * r + 1):
            out = np.minimum(out, p[dy:dy + H, dx:dx + W])
    return out


def box_blur(a, r):
    k = 2 * r + 1
    p = np.pad(a, r, mode="edge")
    c = np.cumsum(np.cumsum(p, 0), 1)
    c = np.pad(c, ((1, 0), (1, 0)))
    return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / (k * k)


def main():
    raw_path = ROOT / "data" / "geo" / "osm-raw.json"
    if "--fetch-osm" in sys.argv:
        subprocess.run(["curl", "-sf", "-A", UA["User-Agent"], "--data-urlencode", "data=" + OSM_QUERY,
                        "-o", str(raw_path), "https://overpass-api.de/api/interpreter"], check=True)
    osm = json.loads(raw_path.read_text())
    byid = {(e["type"], e["id"]): e for e in osm["elements"]}

    def way_pts(wid):
        return [to_local(p["lat"], p["lon"]) for p in byid[("way", wid)]["geometry"]]

    # 湖面：西湖关系的外环和内环（岛）
    lake = byid[("relation", 2308774)]
    rings = {"outer": [], "inner": []}
    rings0 = []
    for role in rings:
        ways = [[to_local(p["lat"], p["lon"]) for p in m["geometry"]]
                for m in lake["members"] if m["role"] == role and m["type"] == "way"]
        full = stitch(ways)
        rings0 += full
        rings[role] = [simplify(r, 1.0) for r in full]
    print(f"  湖面：外环 {len(rings['outer'])} 个，内环 {len(rings['inner'])} 个")

    # 白堤中线：断桥东头 → 断桥 → 锦带桥 → 孤山
    baidi = way_pts(28538290)[::-1]  # 从岸上（东北）往断桥走
    for wid in (28538289, 28538286, 28538285, 29416781, 4326974):
        pts = way_pts(wid)
        if baidi and np.hypot(*np.subtract(baidi[-1], pts[0])) > np.hypot(*np.subtract(baidi[-1], pts[-1])):
            pts = pts[::-1]
        baidi += pts[1:]

    def bridge(wid):
        a, b = way_pts(wid)[0], way_pts(wid)[-1]
        return {"x": (a[0] + b[0]) / 2, "z": (a[1] + b[1]) / 2,
                "length": float(np.hypot(b[0] - a[0], b[1] - a[1])),
                "heading": math.degrees(math.atan2(b[0] - a[0], -(b[1] - a[1])))}

    def node(nid):
        n = byid[("node", nid)]
        x, z = to_local(n["lat"], n["lon"])
        return {"x": x, "z": z}

    # 高度场
    xs = np.arange(X0, X1 + 1e-6, CELL)
    zs = np.arange(Z0, Z1 + 1e-6, CELL)
    X, Z = np.meshgrid(xs, zs)
    lat = ORIGIN_LAT - np.degrees(Z / R)
    lon = ORIGIN_LON + np.degrees(X / (R * COSLAT))
    dem = load_dem()(lat, lon)
    # 扣树冠和房屋：在 12.5 米格子里按 3×3 子样本算林地、建成区比例，再平滑一下，免得林缘出台阶
    lc_at = load_landcover()
    tree = np.zeros(X.shape)
    built = np.zeros(X.shape)
    for ox in (-1 / 3, 0, 1 / 3):
        for oz in (-1 / 3, 0, 1 / 3):
            la = ORIGIN_LAT - np.degrees((Z + oz * CELL) / R)
            lo = ORIGIN_LON + np.degrees((X + ox * CELL) / (R * COSLAT))
            c = lc_at(la, lo)
            tree += c == 10
            built += c == 50
    canopy = box_blur(tree * TREE_H / 9, 2)
    built_frac = box_blur(built / 9, 3)
    print(f"  林地 {tree.mean() / 9:.0%}，建成区 {built.mean() / 9:.0%}")
    dem = dem - canopy
    # 建成区：周围 7×7 格（约 90 米）的最低值当地面，按建成区比例和原值混合
    ground = min_filter(dem, 3)
    wb = np.clip((built_frac - 0.2) / 0.4, 0, 1)
    dem = dem * (1 - wb) + ground * wb

    other_polys = []
    for e in osm["elements"]:
        if e.get("tags", {}).get("natural") != "water" or e["id"] == 2308774:
            continue
        if e["type"] == "way":
            polys = [[to_local(p["lat"], p["lon"]) for p in e["geometry"]]]
        else:
            polys = stitch([[to_local(p["lat"], p["lon"]) for p in m["geometry"]]
                            for m in e["members"] if m["type"] == "way" and m.get("geometry")])
        polys = [r for r in polys if len(r) >= 4 and r[0] == r[-1]]
        if not polys:
            continue
        P = np.array(polys[0])
        area = 0.5 * abs(np.dot(P[:-1, 0], P[1:, 1]) - np.dot(P[1:, 0], P[:-1, 1]))
        if area < 3000:  # 太小的池塘不要
            continue
        other_polys.append(polys)
        rings["outer"].append(simplify(polys[0], 1.0))
        rings["inner"] += [simplify(r, 1.0) for r in polys[1:]]
    print(f"  另加水面多边形 {len(other_polys)} 个（北里湖、西里湖等在 OSM 里是单独的多边形）")
    # 只在断桥东北端到“白堤碰到孤山”之间挖：最后约 167 米（第 13 个点以西）白堤贴着孤山东南岸并进孤山，
    # 这里再挖就会在堤和孤山之间挖出一条假水沟
    BAIDI_MEETS_GUSHAN = 13
    baidi_cut = baidi[len(way_pts(28538290)) - 1:BAIDI_MEETS_GUSHAN + 1]

    # 苏堤：OSM 各段首尾相接拼成一条中线（从南到北）
    sd = json.loads((ROOT / "data" / "geo" / "sudi-osm.json").read_text())["elements"]
    segs = [[to_local(p["lat"], p["lon"]) for p in e["geometry"]] for e in sd]
    start = segs.pop(max(range(len(segs)), key=lambda i: max(segs[i][0][1], segs[i][-1][1])))  # 最南（z 最大）的一段
    if start[0][1] < start[-1][1]:
        start = start[::-1]
    sudi = list(start)
    while segs:
        tail = np.array(sudi[-1])
        k = min(range(len(segs)), key=lambda i: min(np.hypot(*(tail - segs[i][0])), np.hypot(*(tail - segs[i][-1]))))
        s = segs.pop(k)
        if np.hypot(*(tail - s[0])) > np.hypot(*(tail - s[-1])):
            s = s[::-1]
        sudi += s[1:] if np.hypot(*(tail - s[0])) < 0.5 else s
    sudi_bridges = []
    for e in sd:
        if e["tags"].get("bridge"):
            a, b = to_local(e["geometry"][0]["lat"], e["geometry"][0]["lon"]), to_local(e["geometry"][-1]["lat"], e["geometry"][-1]["lon"])
            sudi_bridges.append({"name": e["tags"]["name"], "x": (a[0] + b[0]) / 2, "z": (a[1] + b[1]) / 2,
                                 "heading": math.degrees(math.atan2(b[0] - a[0], -(b[1] - a[1])))})
    # 映波桥到跨虹桥之间那一段中线（两头各外推 20 米）
    def nearest_i(x, z):
        return int(np.argmin([np.hypot(px - x, pz - z) for px, pz in sudi]))
    ib = sorted(nearest_i(b["x"], b["z"]) for b in sudi_bridges)
    sudi_mid = sudi[max(0, ib[0] - 1):ib[-1] + 2]
    print(f"  苏堤中线 {len(sudi)} 个点，长 {sum(np.hypot(*np.subtract(q, p)) for p, q in zip(sudi, sudi[1:])):.0f} 米；桥 {len(sudi_bridges)} 座")

    # 1937 年是陆地的区域（西湖西进等后来挖出的水面），见 data/geo/shore-1937-land.json
    land1937 = json.loads((ROOT / "data" / "geo" / "shore-1937-land.json").read_text())["rings"]
    print(f"  1937 年是陆地、今天是水面的区域：{len(land1937)} 个环")
    wpath = ROOT / "data" / "geo" / "shore-1937-water.json"
    water1937 = json.loads(wpath.read_text())["rings"] if wpath.exists() else []
    # 今天是陆地、OSM 却画成水的地方（平湖秋月方台一带），最后扣掉，见 data/geo/land-edits.json
    land_edits = json.loads((ROOT / "data" / "geo" / "land-edits.json").read_text())["rings"]

    def water_mask(xs_, zs_):
        w = rasterize(rings0, xs_, zs_)
        for polys in other_polys:
            w |= rasterize(polys, xs_, zs_)
        w &= ~rasterize(land1937, xs_, zs_)
        if water1937:
            w |= rasterize(water1937, xs_, zs_)
        # 苏堤：今天的堤加宽过（1927–1937），中线 20 米内挖回水面。两头桥以外只挖原来离水 12 米以内的地方，
        # 免得挖进岸；映波桥到跨虹桥之间整段在湖中间，离水 37 米以内都挖（有几段今天是公园，堤很宽）
        def grow(m, n):
            m = m.copy()
            for _ in range(n):
                g = m.copy()
                g[1:] |= m[:-1]; g[:-1] |= m[1:]; g[:, 1:] |= m[:, :-1]; g[:, :-1] |= m[:, 1:]
                m = g
            return m
        w = w | (dist_to_polyline(sudi, xs_, zs_, flat_start=True, flat_end=True) < 20) & grow(w, 1) \
              | (dist_to_polyline(sudi_mid, xs_, zs_, flat_start=True, flat_end=True) < 20) & grow(w, 3)
        # 白堤两侧 20 米内也算水面：1915 年的白堤比今天窄，堤身单独建模
        w = w | (dist_to_polyline(baidi_cut, xs_, zs_, flat_start=True, flat_end=True) < 20)
        return w & ~rasterize(land_edits, xs_, zs_)

    frac = np.zeros(X.shape)
    for ox in (-1 / 3, 0, 1 / 3):
        for oz in (-1 / 3, 0, 1 / 3):
            frac += water_mask(xs + ox * CELL, zs + oz * CELL)
    frac /= 9
    # 苏堤 80 米以内孤立的小块陆地（< 0.5 公顷）改成水：今天苏堤旁的公园、码头残块，挖堤后剩下的碎片
    #（1937 图在这些地方常被“蘇堤春曉”之类的大字盖住，识别不出水面）
    from collections import deque
    near_sd = dist_to_polyline(sudi, xs, zs) < 80
    landm = (frac <= 0.5) & near_sd
    seen = np.zeros_like(landm)
    removed = 0
    for i0, j0 in zip(*np.nonzero(landm)):
        if seen[i0, j0]:
            continue
        comp, q = [], deque([(i0, j0)])
        seen[i0, j0] = True
        touches_far = False
        while q:
            i, j = q.popleft()
            comp.append((i, j))
            for a_, b_ in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                if 0 <= a_ < frac.shape[0] and 0 <= b_ < frac.shape[1] and frac[a_, b_] <= 0.5:
                    if not near_sd[a_, b_]:
                        touches_far = True
                    elif not seen[a_, b_]:
                        seen[a_, b_] = True
                        q.append((a_, b_))
        if not touches_far and len(comp) * CELL * CELL < 5000:
            for i, j in comp:
                frac[i, j] = 1.0
            removed += len(comp)
    print(f"  苏堤旁孤立小块陆地改成水：{removed} 格（{removed * CELL * CELL / 1e4:.2f} 公顷）")
    water = frac > 0.5
    level = float(np.median(dem[water]))
    print(f"  湖面海拔（高程数据在湖内的中位数）：{level:.1f} 米")

    # 平滑：山区轻（r=1，Copernicus 噪声比 SRTM 小，平滑重了会把山脊磨圆），城区重（r=4，取最低值后的块状）
    h = box_blur(dem - level, 1) * (1 - wb) + box_blur(dem - level, 4) * wb
    # 岸上至少高出水面 0.8 米；按水面比例在岸高 0.8 米和水下 -2.5 米之间插值，岸线落在格子内部，不是锯齿。
    # 岸边限高：高程数据在水边会被岸边的树、房子、堤岸抬高，湖岸变成几米高的假陡坎。
    # 离水越近上限越低：岸边 0.8 米，每离开 1 米最多升 0.3 米，只在离水 50 米以内起作用（25–50 米之间逐渐放开）。
    # 2026-11-30 以前这个上限是每米 0.1 米、管到 150 米，把孤山整个压扁了（岛上最高只有 17 米）；扣了树冠房屋之后收窄。
    # np.roll 在边缘会绕回，但湖离边缘很远，没有影响。
    d = np.where(water, 0.0, np.inf)
    for k in range(1, 5):
        grown = np.zeros_like(water)
        for dj in (-1, 0, 1):
            for di in (-1, 0, 1):
                grown |= np.roll(np.roll(d < np.inf, dj, 0), di, 1)
        d = np.where((d == np.inf) & grown, k * CELL, d)
    w = np.clip((d - 25) / 25, 0, 1)
    w = w * w * (3 - 2 * w)
    h = np.minimum(h, 0.8 + 0.3 * np.where(np.isinf(d), 1e4, d)) * (1 - w) + h * w
    h = np.maximum(h, 0.8) * (1 - frac) + (-2.5) * frac
    # 1937 年是陆地的区域（多是田、塘）：今天那里是水，高程只有湖面高，垫到 1.5 米 [推测]，免得渲染成岸边泥滩
    was_land = box_blur(rasterize(land1937, xs, zs).astype(float), 1)
    h = np.where(frac < 0.5, np.maximum(h, 0.8 + 0.7 * was_land), h)

    # 建筑台基：削平/垫平
    for pad in json.loads((ROOT / "data" / "geo" / "pads.json").read_text())["pads"]:
        dd = np.hypot(X - pad["x"], Z - pad["z"])
        w = np.clip((pad["blend"] - dd) / (pad["blend"] - pad["r"]), 0, 1)
        w = w * w * (3 - 2 * w)
        # 只削平原来的陆地，不把水面抬成陆地（2026-12-01：苏小小墓那块曾把西泠桥北头桥孔下的水面变成了地）
        # 往下削照常（平湖秋月石台后面靠水的地要压下去），只有往上垫时才避开水面
        w = np.where(h > pad["y"], w, w * np.clip(1 - frac * 2, 0, 1))
        h = h * (1 - w) + pad["y"] * w
        print(f"  台基 {pad['name']}：半径 {pad['r']} 米内取 {pad['y']} 米")

    # 限高区（2026-12-02 花港观鱼 H2-4，用户："花港观鱼没有这么大的坡度，你把坡度减小"）：DEM 是今天花港公园堆过土山的地形，
    # 1915 年是湖边平地。区内陆地削到 y0 + rise × 离水距离，最高 ymax；区边 blend 米内和原地形渐变接上。只往下削，不动水面格子
    for lw in json.loads((ROOT / "data" / "geo" / "pads.json").read_text()).get("lowers", []):
        m = rasterize([lw["ring"]], X[0], Z[:, 0])
        water = h <= 0
        # 离最近水格的距离（米）：逐步膨胀
        dist = np.where(water, 0.0, np.inf)
        frontier = water.copy()
        for k in range(1, 40):
            grown = frontier.copy()
            for dj in (-1, 0, 1):
                for di in (-1, 0, 1):
                    grown |= np.roll(np.roll(frontier, dj, 0), di, 1)
            new = grown & np.isinf(dist)
            dist[new] = k * CELL
            frontier = grown
        dist = np.where(np.isinf(dist), 40 * CELL, dist)
        cap = np.minimum(lw["y0"] + lw["rise"] * dist, lw["ymax"])
        # 区边渐变：到区边界的距离（格内往里），用区掩膜的膨胀次数近似
        inside = np.zeros_like(h)
        cur = m.copy()
        nb = max(1, int(round(lw["blend"] / CELL)))
        for k in range(nb):
            inside += cur
            er = cur.copy()
            for dj in (-1, 0, 1):
                for di in (-1, 0, 1):
                    er &= np.roll(np.roll(cur, dj, 0), di, 1)
            cur = er
        w = inside / nb
        w = w * w * (3 - 2 * w)
        lowered = np.where(~water & (h > cap), cap, h)
        h = h * (1 - w) + lowered * w
        print(f"  限高 {lw['name']}：{int(m.sum())} 格，水边 {lw['y0']} 米、每米升 {lw['rise']}、最高 {lw['ymax']} 米")

    # 杭州城河道（2026-12-02 杭州城第 2 步）：data/geo/city-1915.json 的城墙圈、河道中线。
    # ① 城墙圈里不属于这些河的水格子（今天 OSM 的河，12.5 米格子画成阶梯）填成陆地 1.5 米；
    # ② 河道中线两侧 w/2 + 18 米内的格点压低 3 米（河面由 src/landmarks/city.ts 另做光滑的水面、驳岸和岸带，岸带盖住挖开的格子）
    cityp = ROOT / "data" / "geo" / "city-1915.json"
    if cityp.exists():
        city = json.loads(cityp.read_text())
        ring = [p for w in city["wall"] for p in w["pts"]]
        ring = ring + [ring[0]]
        inside = rasterize([ring], X[0], Z[:, 0])
        corridor = np.zeros_like(inside)
        for cn in city["canals"]:
            dd = dist_to_polyline(cn["pts"], X[0], Z[:, 0])
            corridor |= dd < cn.get("width", 8) / 2 + 18
        fill = inside & (h < 0.3) & ~corridor
        h = np.where(fill, 1.5, h)
        h = np.where(corridor, h - 3.0, h)
        print(f"  杭州城：城内填平水格 {int(fill.sum())} 格，河道压低 {int(corridor.sum())} 格")

    # 多边形压平：建筑自带石驳岸平台的地方（平湖秋月石台、门前平台），平台底下的格子整块压到 y（湖面以下），
    # 外面不留一圈平地（2026-12-01 用户：平台下的陆地是多余的；圆形台基在 12.5 米格子上会留一圈绿边）
    for fl in json.loads((ROOT / "data" / "geo" / "pads.json").read_text()).get("flats", []):
        m = rasterize([fl["ring"]], X[0], Z[:, 0])
        h = np.where(m, np.minimum(h, fl["y"]), h)
        print(f"  压平 {fl['name']}：{int(m.sum())} 格取 {fl['y']} 米")

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "terrain.bin").write_bytes(np.round(h * 10).astype("<i2").tobytes())
    (OUT / "terrain.json").write_text(json.dumps({
        "nx": len(xs), "nz": len(zs), "x0": X0, "z0": Z0, "cell": CELL, "unit": 0.1,
        "lakeLevel": round(level, 2),
        "source": "Copernicus DEM GLO-30（扣树冠、房屋，ESA WorldCover 2021）+ OpenStreetMap 湖面轮廓",
    }, ensure_ascii=False, indent=1))

    rnd = lambda pts: [[round(x, 1), round(z, 1)] for x, z in pts]
    geo = {
        "origin": {"lat": ORIGIN_LAT, "lon": ORIGIN_LON},
        "attribution": "© OpenStreetMap contributors (ODbL)",
        "lake": {"outer": [rnd(r) for r in rings["outer"]], "inner": [rnd(r) for r in rings["inner"]]},
        "baidi": rnd(baidi),
        "sudi": rnd(sudi),
        "sudiBridges": [{k: (round(v, 1) if isinstance(v, float) else v) for k, v in b.items()} for b in sudi_bridges],
        "bridges": {"duanqiao": bridge(28538289), "jindaiqiao": bridge(28538285)},
        "baochuta": node(5312284654),
        "baoshishan": node(5580634142),
    }
    (OUT / "geo.json").write_text(json.dumps(geo, ensure_ascii=False))
    print(f"  高度场 {len(xs)}×{len(zs)}，格距 {CELL} 米；断桥 {geo['bridges']['duanqiao']}")


if __name__ == "__main__":
    main()

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 构件库：三潭石塔（葫芦顶球身小石塔，立在湖里）。2026-12-02 入库，2026-12-03 按实测尺寸和老照片重做（R7）。
 *
 * 形制（自下而上）：水下块石墩 → 圆形石座盘 → 八角须弥座 → 仰莲座 → 束颈 → 扁球形中空塔身（腰上一圈 5 个等距圆孔，
 * 每孔外一圈凸起的花瓣形孔框）→ 下宝盖 → 莲座 → 六角小亭（每面一个小方孔）→ 上宝盖 → 两节葫芦 → 尖顶。
 *
 * 尺寸依据：
 * - 实测：塔身直径 0.92 米、塔高 2.32 米（杭州网 2018-09-24《三潭印月 第33个月亮在哪里啊？》，湖滨管理处文物科陈冕）。
 *   「塔高」取石座盘顶面到尖顶（按《亜東印画輯》02-047 量，盘顶到尖顶 = 球径 × 2.56 = 2.36 米，和 2.32 吻合）。
 * - 各段比例：《亜東印画輯》02-047（1920 年代，正面近景、几乎平视）以球径为单位量出，见下面每一段的注释。
 * - 水线：布里斯托 Ar01-006（1908–1910，离 1915 最近）里石座盘整个在水下，水面在八角须弥座半腰，约高出盘顶 0.1 米 [推测：照片量]；
 *   1920 年代（亜東 02-047）盘顶高出水面约 0.2 米，1940（亜細亜大観）连盘下的块石墩都露出来——各年代水位不同，用 waterline 调。
 * - 八角须弥座：亜東 02-047 里座身有竖向棱线 [推测：八角]。盘下块石墩：亜細亜大観 1940 [推测：尺寸]。
 *
 * 原点在湖面（y = 0）塔心。
 */
export interface StonePagodaParams {
  /** 塔高：石座盘顶面到尖顶（米），默认 2.32（实测） */
  height?: number;
  /** 球身直径，默认 0.92（实测）；不给就按塔高等比 */
  sphere?: number;
  /** 石座盘顶面相对湖面的高度（米），负数是在水下。默认 −0.1（1908–1910 照片） */
  waterline?: number;
  /** 圆孔个数 */
  holes?: number;
  /** 整体绕竖轴转角（三座塔孔的朝向不同） */
  turn?: number;
}

/** 按亜東 02-047 量的轮廓单位：米（按球径 0.92 定），高从石座盘顶面算。量出来总高 2.355，代码里统一缩到 height */
const MEASURED_H = 2.355;
/** 球心高、球的水平半径、竖直半径（球略扁：照片里可见部分高宽比约 0.87） */
const SPH = { cy: 0.81, rx: 0.46, ry: 0.40 };

export function createStonePagoda(p: StonePagodaParams = {}, stoneMap?: THREE.Texture): THREE.Group {
  const H = p.height ?? 2.32;
  const k = H / MEASURED_H; // 高度和半径都乘它
  const ks = (p.sphere ?? 0.92 * (H / 2.32)) / (2 * SPH.rx) / k; // 球身单独的横向缩放（默认 ≈ 1）
  const wl = p.waterline ?? -0.1;
  const grp = new THREE.Group();

  // 石色：老照片里塔身比水面、白墙都暗得多，和树干差不多。反照率 0.035（R7：原来 0.065，阳光面像素 150–190，远看和我心相印亭白墙混在一起）
  const kk = stoneMap ? 1 / 0.092 : 1;
  const stone = new THREE.MeshStandardMaterial({
    color: stoneMap ? new THREE.Color().setRGB(0.035 * kk, 0.035 * kk, 0.031 * kk, THREE.LinearSRGBColorSpace) : '#6d6a62',
    map: stoneMap ?? null, roughness: 0.93, metalness: 0, vertexColors: true,
  });
  const dark = new THREE.MeshStandardMaterial({ color: '#0a0908', roughness: 1, side: THREE.DoubleSide });

  /** 回转体：pts 是 [半径, 高]（照片单位），petals > 0 时半径按花瓣起伏（莲座） */
  const lathe = (pts: [number, number][], seg: number, petals = 0, amp = 0): THREE.BufferGeometry => {
    const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r * k, y * k)), seg);
    if (petals > 0) {
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x);
        const f = 1 + amp * (Math.abs(Math.cos((a * petals) / 2)) - 0.5);
        pos.setX(i, x * f); pos.setZ(i, z * f);
      }
      g.computeVertexNormals();
    }
    return g.toNonIndexed();
  };
  const parts: THREE.BufferGeometry[] = [];

  // 水下块石墩（盘下更宽的一级，1940 照片里露出水面），一直伸到湖底
  parts.push(lathe([[0, -1.6], [0.83, -1.6], [0.83, -0.24], [0.8, -0.2], [0, -0.2]], 32));
  // 圆形石座盘：直径 1.40、厚 0.20，上沿倒圆
  parts.push(lathe([[0, -0.2], [0.7, -0.2], [0.7, -0.04], [0.68, -0.01], [0.66, 0], [0, 0]], 48));
  // 八角须弥座：外接半径 0.47，0 → 0.20；上下各一道线脚
  {
    const g = new THREE.CylinderGeometry(0.45 * k, 0.47 * k, 0.17 * k, 8);
    g.translate(0, 0.1 * k, 0);
    parts.push(g.toNonIndexed());
    for (const [y, r] of [[0.015, 0.49], [0.19, 0.47]] as const) {
      const m = new THREE.CylinderGeometry(r * k, r * k, 0.03 * k, 8);
      m.translate(0, y * k, 0);
      parts.push(m.toNonIndexed());
    }
  }
  // 仰莲座：直径 0.82，0.20 → 0.36，16 瓣
  parts.push(lathe([[0, 0.2], [0.36, 0.2], [0.41, 0.24], [0.41, 0.3], [0.33, 0.36], [0, 0.36]], 64, 16, 0.07));
  // 束颈：直径 0.60，0.36 → 0.47
  parts.push(lathe([[0.3, 0.355], [0.3, 0.47], [0.28, 0.48]], 40));
  // 扁球塔身：直径 0.92
  {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 24; i++) {
      const a = -Math.PI / 2 + (i / 24) * Math.PI;
      pts.push([Math.max(Math.cos(a) * SPH.rx * ks, 0.0001), SPH.cy + Math.sin(a) * SPH.ry]);
    }
    parts.push(lathe(pts, 48));
  }
  // 下宝盖：直径 0.84，厚 0.15
  parts.push(lathe([[0.2, 1.15], [0.4, 1.17], [0.42, 1.21], [0.42, 1.26], [0.39, 1.3], [0.2, 1.31]], 48));
  // 莲座：直径 0.50，1.31 → 1.44，12 瓣
  parts.push(lathe([[0.2, 1.305], [0.25, 1.34], [0.25, 1.4], [0.19, 1.44], [0.15, 1.445]], 48, 12, 0.08));
  // 六角小亭：外接半径 0.19，1.44 → 1.57
  const hexR = 0.19 * k, hexY0 = 1.44 * k, hexH = 0.13 * k;
  {
    const g = new THREE.CylinderGeometry(hexR, hexR, hexH, 6);
    g.translate(0, hexY0 + hexH / 2, 0);
    parts.push(g.toNonIndexed());
  }
  // 上宝盖：直径 0.70，厚 0.13
  parts.push(lathe([[0.15, 1.565], [0.33, 1.575], [0.35, 1.6], [0.35, 1.65], [0.32, 1.69], [0.14, 1.7]], 40));
  // 葫芦下节直径 0.41、上节 0.31，尖顶
  parts.push(lathe([
    [0.1, 1.695], [0.17, 1.73], [0.2, 1.78], [0.205, 1.83], [0.18, 1.9], [0.11, 1.945], [0.09, 1.955],
    [0.12, 1.98], [0.15, 2.03], [0.155, 2.07], [0.13, 2.13], [0.07, 2.18],
    [0.045, 2.2], [0.03, 2.28], [0, MEASURED_H],
  ], 32));

  // 球身上 5 个圆孔：孔径 0.21、孔框外径约 0.40（花瓣形凸框）。深色圆片贴在球面外一点（贴在里面会被球面挡住）
  const n = p.holes ?? 5;
  const holeR = 0.105 * k;
  const rx = SPH.rx * ks * k, cy = SPH.cy * k;
  const holes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    const disk = new THREE.CircleGeometry(holeR, 24);
    disk.translate(0, 0, rx + 0.004);
    disk.applyQuaternion(q); disk.translate(0, cy, 0);
    holes.push(disk.toNonIndexed());
    // 孔框：沿球面走的一圈管子；内圈紧贴孔边，外圈花瓣形（6 瓣）
    const ring = (rr: number, lobe: number, tube: number) => {
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j < 72; j++) {
        const t = (j / 72) * Math.PI * 2, r = rr * (1 + lobe * Math.cos(6 * t));
        const x = Math.cos(t) * r, y = Math.sin(t) * r;
        pts.push(new THREE.Vector3(x, y, Math.sqrt(Math.max(rx * rx - x * x - y * y, 0))));
      }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 72, tube, 6, true);
      g.applyQuaternion(q); g.translate(0, cy, 0);
      return g.toNonIndexed();
    };
    parts.push(ring(holeR + 0.02 * k, 0, 0.018 * k));
    parts.push(ring(0.18 * k, 0.07, 0.016 * k));
  }
  // 六角小亭每面一个小方孔（0.08 × 0.07）
  const ap = hexR * Math.cos(Math.PI / 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const g = new THREE.PlaneGeometry(0.08 * k, 0.07 * k);
    g.translate(0, 0, ap + 0.004);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir));
    g.translate(0, hexY0 + hexH / 2, 0);
    holes.push(g.toNonIndexed());
  }

  const all = mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }));
  // 贴图坐标：柱面展开；顶点色：水线上下一段颜色深（湿、长苔），往上 0.25 米渐变回原色
  const pos = all.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2), col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    uv[2 * i] = (Math.atan2(z, x) / (2 * Math.PI)) * 2.5; uv[2 * i + 1] = y;
    const h = y + wl; // 离湖面的高
    const w = h < 0.05 ? 0.55 : h < 0.3 ? 0.55 + ((h - 0.05) / 0.25) * 0.45 : 1;
    col[3 * i] = w; col[3 * i + 1] = w * 1.02; col[3 * i + 2] = w * 0.97;
  }
  all.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  all.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const inner = new THREE.Group();
  inner.add(new THREE.Mesh(all, stone));
  inner.add(new THREE.Mesh(mergeGeometries(holes.map((g) => { g.deleteAttribute('uv'); return g; })), dark));
  inner.position.y = wl;
  grp.add(inner);
  grp.rotation.y = p.turn ?? 0;
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  grp.userData.kind = '塔';
  return grp;
}

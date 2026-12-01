import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './tree';

/** 单孔石拱桥（驼峰形）的参数，单位米。见 data/features/duanqiao.json */
export interface ArchBridgeParams {
  span: number;
  /** 拱顶桥面离水面 */
  crownHeight: number;
  /** 总长，含两侧坡道 */
  length: number;
  deckWidth: number;
  /** 每侧石阶级数（1911《断桥残雪》东坡约 20 级） */
  steps?: number;
  /** 每级高 */
  riser?: number;
  /** 每级宽（踏面） */
  tread?: number;
  /** 桥脚处的地面高度（接堤面） */
  footHeight?: number;
  /** 拱圈厚度 */
  ringThickness?: number;
  /** 拱顶两侧的矮墙残基 */
  gateRemnants?: { count: number; height: number };
  /** 侧墙上的藤蔓（0–1） */
  vines?: number;
  /** 桥面两侧的圆形压边石（锦带桥：1911《白堤其二》前景） */
  curb?: { radius: number };
}

export interface BridgeMaterials {
  wall: THREE.Material;
  deck: THREE.Material;
  ring: THREE.Material;
  vine?: THREE.Material;
}

/**
 * 生成桥体。桥轴沿局部 x 轴，桥面宽度沿 z 轴，水面 y = 0。
 * 侧面轮廓（1911《断桥残雪》）：拱顶一段平台；两侧先是一段石阶（上段），再接一段很缓的石板坡（下段）到堤面。
 * 侧墙条石砌，拱券一圈拱石，墙上爬满藤蔓。
 */
export function createArchBridge(p: ArchBridgeParams, mats: BridgeMaterials, seed = 1): THREE.Group {
  const foot = p.footHeight ?? 0.8;
  const ring = p.ringThickness ?? 0.8;
  const half = p.length / 2;
  const flat = p.span / 2;
  const r = p.span / 2;
  const base = -1.5;
  const W = p.deckWidth;

  // 石阶：从拱顶平台往下 steps 级；剩下的落差用缓坡走完
  let steps = p.steps ?? 20;
  let riser = p.riser ?? 0.2;
  let tread = p.tread ?? 0.35;
  const minRamp = 2; // 缓坡至少留 2 米
  if (flat + steps * tread > half - minRamp) tread = (half - minRamp - flat) / steps;
  if (p.crownHeight - steps * riser < foot + 0.1) {
    steps = Math.floor((p.crownHeight - foot - 0.1) / riser);
  }
  const stairBottomY = p.crownHeight - steps * riser;
  const stairEndU = flat + steps * tread;

  /** 某一侧（u ≥ 0）的桥面轮廓点，从拱顶往外 */
  const profileHalf: [number, number][] = [[0, p.crownHeight], [flat, p.crownHeight]];
  for (let k = 0; k < steps; k++) {
    const u0 = flat + k * tread;
    const y1 = p.crownHeight - (k + 1) * riser;
    profileHalf.push([u0, y1], [u0 + tread, y1]);
  }
  profileHalf.push([half, foot]);

  /** 桥面高度（用来摆藤蔓） */
  const deckY = (u: number) => {
    const a = Math.abs(u);
    if (a <= flat) return p.crownHeight;
    if (a <= stairEndU) return p.crownHeight - Math.ceil((a - flat) / tread) * riser;
    return stairBottomY + ((foot - stairBottomY) * (a - stairEndU)) / (half - stairEndU);
  };

  const outline: THREE.Vector2[] = [];
  for (let i = profileHalf.length - 1; i >= 1; i--) outline.push(new THREE.Vector2(-profileHalf[i][0], profileHalf[i][1]));
  for (let i = 1; i < profileHalf.length; i++) outline.push(new THREE.Vector2(profileHalf[i][0], profileHalf[i][1]));
  outline.push(new THREE.Vector2(half, base), new THREE.Vector2(-half, base));
  const shape = new THREE.Shape(outline);

  // 拱洞：半圆拱下面接直墙，拱顶离桥面一个拱圈厚度
  const spring = p.crownHeight - ring - r;
  // 外轮廓是顺时针，洞必须逆时针，否则拱底（拱洞内壁）的法线朝里，从拱洞里看是透明的
  const hole = new THREE.Path();
  hole.moveTo(-r, base + 0.3);
  hole.lineTo(r, base + 0.3);
  hole.lineTo(r, spring);
  hole.absarc(0, spring, r, 0, Math.PI, false);
  hole.lineTo(-r, base + 0.3);
  shape.holes.push(hole);

  // 两个材质组：0 = 两个侧面（条石墙），1 = 挤出面（桥面、台阶、拱底、两端）
  const geo = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false, curveSegments: 32 });
  geo.translate(0, 0, -W / 2);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, [mats.wall, mats.deck]));

  // 拱石：沿拱券一圈，两面各一排，略凸出墙面
  {
    const n = 23;
    const parts: THREE.BufferGeometry[] = [];
    const arcLen = (Math.PI * (r + ring / 2)) / n;
    for (const side of [-1, 1]) {
      for (let k = 0; k < n; k++) {
        const a = Math.PI * ((k + 0.5) / n);
        const g = meterBox(arcLen * 0.92, ring * 0.95, 0.12);
        g.rotateZ(a - Math.PI / 2);
        g.translate(Math.cos(a) * (r + ring / 2), spring + Math.sin(a) * (r + ring / 2), side * (W / 2 + 0.03));
        parts.push(g);
      }
      // 直墙段的拱脚石
      for (const sx of [-1, 1]) {
        for (let y = base + 0.3; y < spring - 0.1; y += 0.5) {
          const g = meterBox(ring * 0.95, 0.46, 0.12);
          g.translate(sx * (r + ring / 2), y + 0.25, side * (W / 2 + 0.03));
          parts.push(g);
        }
      }
    }
    group.add(new THREE.Mesh(mergeGeometries(parts), mats.ring));
  }

  // 圆形压边石：沿桥面两侧，顺着坡度（不跟着台阶一级级走）
  if (p.curb) {
    const rr = p.curb.radius;
    const smooth = (u: number) => {
      const a = Math.abs(u);
      if (a <= flat) return p.crownHeight;
      if (a <= stairEndU) return p.crownHeight + ((stairBottomY - p.crownHeight) * (a - flat)) / (stairEndU - flat);
      return stairBottomY + ((foot - stairBottomY) * (a - stairEndU)) / (half - stairEndU);
    };
    const parts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 60; i++) {
        const u = -half + 0.5 + ((p.length - 1) * i) / 60;
        pts.push(new THREE.Vector3(u, smooth(u) + rr * 0.6, side * (W / 2 - rr)));
      }
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, rr, 8, false);
      // UV 换成米：u 沿长度，v 沿周长
      const uv = tube.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * p.length, uv.getY(k) * 2 * Math.PI * rr);
      parts.push(tube);
    }
    group.add(new THREE.Mesh(mergeGeometries(parts), mats.deck));
  }

  // 矮墙残基：拱顶平台两侧各一段，两端方墩
  const g = p.gateRemnants;
  if (g && g.count > 0) {
    const parts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1].slice(0, g.count)) {
      const zc = side * (W / 2 - 0.3);
      const wall = meterBox(p.span * 0.6, g.height, 0.6);
      wall.translate(0, p.crownHeight + g.height / 2, zc);
      parts.push(wall);
      for (const end of [-1, 1]) {
        const post = meterBox(0.7, g.height + 0.35, 0.7);
        post.translate((end * p.span * 0.6) / 2, p.crownHeight + (g.height + 0.35) / 2, zc);
        parts.push(post);
      }
    }
    const rem = new THREE.Mesh(mergeGeometries(parts), mats.wall);
    rem.name = 'gate-remnants';
    group.add(rem);
  }

  // 藤蔓：叶片卡片贴着侧墙，桥脚和墙根多，拱洞周围少
  if (mats.vine && (p.vines ?? 0) > 0) {
    const rnd = rng(seed);
    const cards: THREE.BufferGeometry[] = [];
    const total = Math.round(1500 * (p.vines ?? 0));
    let tries = 0;
    while (cards.length < total && tries++ < total * 20) {
      const u = (rnd() * 2 - 1) * half;
      const top = deckY(u) + 0.4;
      const y = rnd() * (top - 0.1) + 0.1;
      const inArch = Math.abs(u) < r + 0.25 && (y < spring || Math.hypot(u, y - spring) < r + 0.25);
      if (inArch) continue;
      // 桥脚和墙根更密，往上、往拱顶变稀
      const dens = 0.35 + 0.65 * Math.min(1, Math.abs(u) / (half * 0.6)) * (1 - 0.5 * (y / top));
      if (rnd() > dens) continue;
      const side = rnd() < 0.5 ? -1 : 1;
      const s = 0.35 + rnd() * 0.5;
      const q = new THREE.PlaneGeometry(s, s);
      q.rotateZ(rnd() * Math.PI * 2);
      q.rotateX((rnd() - 0.5) * 0.6);
      q.translate(u, y, side * (W / 2 + 0.06 + rnd() * 0.12));
      const n = q.getAttribute('normal');
      for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0.5, side * 0.87);
      cards.push(q);
    }
    if (cards.length) {
      const vines = new THREE.Mesh(mergeGeometries(cards), mats.vine);
      group.add(vines);
    }
  }

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return group;
}

/** 方块的 UV 改成以米为单位，贴图才会和墙面一样大小（默认每个面都是 0–1） */
function meterBox(w: number, h: number, d: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv');
  // 面的顺序：+x, -x, +y, -y, +z, -z，每面 4 个顶点
  const size: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * size[f][0], uv.getY(k) * size[f][1]);
    }
  }
  return g;
}

/** 把桥轴（局部 x）转到方位角 heading（度，北起顺时针） */
export function headingToRotationY(headingDeg: number): number {
  return THREE.MathUtils.degToRad(90 - headingDeg);
}

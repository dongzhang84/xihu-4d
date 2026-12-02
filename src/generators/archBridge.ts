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
  /** 桥面轮廓：'stepped' = 拱顶平台 + 石阶 + 缓坡（断桥、锦带桥）；'arc' = 一道平滑的弧，不做台阶（西泠桥） */
  profile?: 'stepped' | 'arc';
  /** 实心矮石栏板 + 望柱，正中可嵌石匾（西泠桥：甘博 1918–1919） */
  parapet?: { height: number; thickness: number; postSpacing: number; plaque?: string };
  /** 侧墙上竖条形的长系石，离桥心的距离（米） */
  facadeBands?: number[];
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

  const arc = p.profile === 'arc';
  /** 平滑弧形桥面：拱顶宽缓、两端渐平 */
  const arcY = (u: number) => foot + (p.crownHeight - foot) * Math.pow(0.5 + 0.5 * Math.cos((Math.PI * Math.min(Math.abs(u), half)) / half), 0.7);

  /** 某一侧（u ≥ 0）的桥面轮廓点，从拱顶往外 */
  const profileHalf: [number, number][] = [[0, p.crownHeight]];
  if (arc) {
    for (let k = 1; k <= 40; k++) profileHalf.push([(half * k) / 40, arcY((half * k) / 40)]);
  } else {
    profileHalf.push([flat, p.crownHeight]);
    for (let k = 0; k < steps; k++) {
      const u0 = flat + k * tread;
      const y1 = p.crownHeight - (k + 1) * riser;
      profileHalf.push([u0, y1], [u0 + tread, y1]);
    }
    profileHalf.push([half, foot]);
  }

  /** 桥面高度（用来摆藤蔓） */
  const deckY = (u: number) => {
    if (arc) return arcY(u);
    const a = Math.abs(u);
    if (a <= flat) return p.crownHeight;
    if (a <= stairEndU) return p.crownHeight - Math.ceil((a - flat) / tread) * riser;
    return stairBottomY + ((foot - stairBottomY) * (a - stairEndU)) / (half - stairEndU);
  };
  /** 顺坡的桥面高度（不跟着台阶一级级走）：压边石、栏板用 */
  const smoothDeck = (u: number) => {
    if (arc) return arcY(u);
    const a = Math.abs(u);
    if (a <= flat) return p.crownHeight;
    if (a <= stairEndU) return p.crownHeight + ((stairBottomY - p.crownHeight) * (a - flat)) / (stairEndU - flat);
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
    const smooth = smoothDeck;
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

  // 实心栏板 + 望柱 + 石匾
  if (p.parapet) {
    const pp = p.parapet;
    const parts: THREE.BufferGeometry[] = [];
    const u0 = -half + 0.4, u1 = half - 0.4;
    for (const side of [-1, 1]) {
      const zc = side * (W / 2 - pp.thickness / 2);
      parts.push(sweepWall(u0, u1, smoothDeck, zc, pp.thickness, pp.height));
      // 望柱：从桥心往两边等距排
      for (let u = 0; u <= u1; u += pp.postSpacing) {
        for (const su of u === 0 ? [1] : [-1, 1]) {
          if (u === 0 && pp.plaque) continue; // 正中是石匾，不立柱
          const x = su * u, y = smoothDeck(x);
          const post = meterBox(0.34, pp.height + 0.28, pp.thickness + 0.08);
          post.translate(x, y + (pp.height + 0.28) / 2, zc);
          parts.push(post);
        }
      }
      for (const x of [u0, u1]) {
        const post = meterBox(0.4, pp.height + 0.35, pp.thickness + 0.1);
        post.translate(x, smoothDeck(x) + (pp.height + 0.35) / 2, zc);
        parts.push(post);
      }
    }
    group.add(new THREE.Mesh(mergeGeometries(parts), mats.ring));
    if (pp.plaque) {
      const tex = plaqueTexture(pp.plaque);
      for (const side of [-1, 1]) {
        const q = new THREE.Mesh(
          new THREE.PlaneGeometry(1.5, 0.42),
          new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 }),
        );
        q.position.set(0, p.crownHeight + pp.height * 0.5, side * (W / 2 + 0.015));
        if (side < 0) q.rotation.y = Math.PI;
        group.add(q);
      }
    }
  }

  // 侧墙上的长系石：竖条，略凸出墙面
  if (p.facadeBands?.length) {
    const parts: THREE.BufferGeometry[] = [];
    for (const d of p.facadeBands) {
      for (const su of [-1, 1]) {
        const x = su * d, topY = deckY(x) - 0.1;
        for (const side of [-1, 1]) {
          const band = meterBox(0.5, topY - base, 0.1);
          band.translate(x, (topY + base) / 2, side * (W / 2 + 0.03));
          parts.push(band);
        }
      }
    }
    group.add(new THREE.Mesh(mergeGeometries(parts), mats.ring));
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
      // 有栏板的桥，藤蔓只到桥面以下，不盖住栏板和石匾
      const top = deckY(u) + (p.parapet ? -0.25 : 0.4);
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
  group.userData.kind = '桥'; // 自查用：踩坑清单按类型挑人工检查项
  return group;
}

/** 沿桥面顺坡扫出一道实心矮墙（栏板）：内侧、顶面、外侧三个面，UV 以米为单位 */
function sweepWall(u0: number, u1: number, yAt: (u: number) => number, zc: number, t: number, h: number): THREE.BufferGeometry {
  const N = Math.max(8, Math.ceil((u1 - u0) / 0.5));
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // 断面四个点：内下、内上、外上、外下
  const prof: [number, number][] = [[-t / 2, 0], [-t / 2, h], [t / 2, h], [t / 2, 0]];
  for (let i = 0; i <= N; i++) {
    const u = u0 + ((u1 - u0) * i) / N, y = yAt(u);
    prof.forEach(([dz, dy], k) => {
      pos.push(u, y + dy, zc + dz);
      uv.push(u, k === 0 || k === 3 ? 0 : k === 1 ? h : h + t);
    });
    if (i > 0) {
      for (let k = 0; k < 3; k++) {
        const a = (i - 1) * 4 + k, b = a + 1, c = i * 4 + k, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // 和 meterBox 合并需要相同的属性（BoxGeometry 是有索引的）
  return g;
}

/** 石匾：浅色石面上刻深色字，字从右往左排 */
function plaqueTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 144;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b9b4a6';
  g.fillRect(0, 0, 512, 144);
  g.strokeStyle = '#6d695f';
  g.lineWidth = 6;
  g.strokeRect(8, 8, 496, 128);
  g.fillStyle = '#2f2c28';
  g.font = 'bold 86px "Songti SC", "STSong", "SimSun", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // 老式匾额从右往左读：第一个字放在最右边
  const chars = [...text];
  const step = 380 / chars.length;
  chars.forEach((ch, i) => g.fillText(ch, 256 + 190 - step * (i + 0.5), 76));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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

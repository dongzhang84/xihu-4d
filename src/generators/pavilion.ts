import * as THREE from 'three';
import { memoTex } from './texMemo';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 攒尖亭（方亭、六角亭），亭内放御碑或墓。
 *
 * 断桥残雪碑亭（方亭，亭内御碑）。形制依据（docs/research/断桥.md）：
 * - 二我轩明信片 21 号（[推测] 是断桥东头的碑亭，1921–1929 年间）：方亭，四根方石柱、柱上刻对联，
 *   四角攒尖顶、翼角高翘、顶上宝顶，亭内立碑；
 * - 用户提供的老照片（桥门尚在）：东桥脚旁的方亭、飞檐；
 * - 今天的御碑（2014 年照片）：整块石碑，碑首双龙，碑座。
 *
 * 苏小小墓慕才亭（六角亭，亭内墓）。形制依据（docs/research/苏小小墓.md）：
 * - 《亜東印画輯》“蘇小々の墓”（1920 年代）、《亜細亜大観》“名妓の名を”（1930）：六角攒尖、飞檐、宝顶，
 *   方石柱刻对联；亭内圆鼓形石墓基，上盖半球形墓顶；
 * - YMCA 相册（1913–1925）：同一位置，西泠桥桥头。
 * 尺寸全部 [推测]。
 */
export interface PavilionParams {
  /** 边数：4 = 方亭，6 = 六角亭 */
  sides?: number;
  /** 柱网：方亭是柱中到柱中的边长；多角亭是对边距离（2 × 中心到边） */
  span: number;
  /** 柱高 */
  columnHeight: number;
  /** 屋檐出挑（从柱中算） */
  overhang: number;
  /** 屋面高（檐口到顶） */
  roofHeight: number;
  /** 台基高 */
  baseHeight: number;
  /** 台基前面有没有台阶 */
  steps?: boolean;
  /** 亭内：御碑或墓；'none' 空亭（2026-12-02 三潭印月开网亭、亭亭亭加） */
  content?: 'stele' | 'tomb' | 'none';
  /** 碑面朝台阶那一边（+x）。不给就照旧朝 ±z（断桥、平湖秋月不变）。2026-12-03 南屏晚钟六角碑亭：碑面朝路、和台阶同向 */
  steleFront?: boolean;
}

export const DEFAULT_PAVILION: PavilionParams = {
  span: 4.2,
  columnHeight: 3.2,
  overhang: 1.3,
  roofHeight: 2.4,
  baseHeight: 0.6,
};

/** 屋面底板：一根根椽子（圆木）排在望板下面，用代码画 */
function rafterTexture(): THREE.CanvasTexture { return memoTex('pavilion.rafterTexture', draw_rafterTexture); }
function draw_rafterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6e5444'; // 望板
  g.fillRect(0, 0, 64, 64);
  const grad = g.createLinearGradient(16, 0, 48, 0);
  grad.addColorStop(0, '#4a3528');
  grad.addColorStop(0.5, '#a07e64');
  grad.addColorStop(1, '#4a3528');
  g.fillStyle = grad; // 椽子
  g.fillRect(16, 0, 32, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 小青瓦：顺着坡往下一垄一垄，用代码画 */
/**
 * 屋面贴图坐标：每个三角形按自己的坡向取 u 沿檐口（一垄瓦 0.3 米）、v 顺坡（一张贴图 1.2 米），瓦垄顺坡往下走。
 * 没有贴图坐标的屋面贴不上瓦，只剩一片平的颜色（2026-12-01 用户：一边没有任何瓦片）。几何须是非索引的。
 */
export function addRoofUV(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i + 2 < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b));
    let dx = n.x, dz = n.z;
    const L = Math.hypot(dx, dz);
    if (L < 1e-6) { dx = 0; dz = 1; } else { dx /= L; dz /= L; }
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k), z = p.getZ(i + k);
      uv[(i + k) * 2] = (x * -dz + z * dx) / 0.3;
      uv[(i + k) * 2 + 1] = (x * dx + z * dz) / 1.2;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function tileTexture(): THREE.CanvasTexture { return memoTex('pavilion.tileTexture', draw_tileTexture); }
function draw_tileTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 64, 0);
  // 一垄瓦：两边深（瓦沟），中间亮（瓦背）
  // 杭州小青瓦：黑（2026-12-01 用户：没有灰色屋顶，杭州都是黑屋顶）
  grad.addColorStop(0, '#0e0f10');
  grad.addColorStop(0.25, '#1d1f20');
  grad.addColorStop(0.5, '#2a2c2d');
  grad.addColorStop(0.75, '#1d1f20');
  grad.addColorStop(1, '#0e0f10');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 256);
  // 瓦片一片压一片的横纹
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 64, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** n 边形屋面上的点：rho ∈ [0,1] 从顶到檐口，theta 从 +x 轴量起；边中点在 theta = 0、2π/n …，顶角在两边中间 */
function roofPoint(n: number, apothem: number, height: number, eaveY: number, rho: number, theta: number): { p: THREE.Vector3; delta: number } {
  const seg = (Math.PI * 2) / n;
  let d = (((theta + seg / 2) % seg) + seg) % seg - seg / 2; // 离最近一条边中点的角度
  const corner = Math.tan(Math.abs(d)) / Math.tan(seg / 2); // 边中点 0，翼角 1
  const flare = Math.pow(rho, 3) * corner * corner;
  const R = (apothem / Math.cos(d)) * rho * (1 + 0.12 * flare); // 翼角往外伸
  const y = eaveY + height * Math.pow(1 - rho, 1.7) + 0.55 * flare; // 屋面下凹、翼角上翘
  return { p: new THREE.Vector3(Math.cos(theta) * R, y, Math.sin(theta) * R), delta: d };
}

/** 攒尖屋面（下凹、翼角外伸上翘） */
function roofGeometry(n: number, apothem: number, height: number, eaveY: number): THREE.BufferGeometry {
  const NT = n * 20, NR = 30;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= NR; j++) {
    for (let i = 0; i <= NT; i++) {
      const rho = j / NR, theta = (i / NT) * Math.PI * 2;
      const { p, delta } = roofPoint(n, apothem, height, eaveY, rho, theta);
      pos.push(p.x, p.y, p.z);
      // 瓦垄顺坡：横向位置用沿檐边的距离
      uv.push((rho * apothem * Math.tan(delta)) / 0.28, rho * 4);
    }
  }
  for (let j = 0; j < NR; j++) {
    for (let i = 0; i < NT; i++) {
      const a = j * (NT + 1) + i, b = a + 1, c = a + NT + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 檐口：沿屋面边缘一圈竖直的带子，让屋檐有厚度 */
function eaveRim(n: number, apothem: number, eaveY: number, depth = 0.26): THREE.BufferGeometry {
  const N = n * 40;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k <= N; k++) {
    const { p } = roofPoint(n, apothem, 0, eaveY, 1, (k / N) * Math.PI * 2);
    pos.push(p.x, p.y + 0.02, p.z, p.x * 0.985, p.y - depth, p.z * 0.985);
    if (k > 0) {
      const a = (k - 1) * 2, b = a + 1, c = k * 2, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** 正 n 边形的顶点（从 +x 轴量起，顶点在两条边中点之间） */
function polyVertices(n: number, apothem: number): THREE.Vector2[] {
  const seg = (Math.PI * 2) / n, R = apothem / Math.cos(seg / 2);
  return Array.from({ length: n }, (_, k) => {
    const a = seg / 2 + k * seg;
    return new THREE.Vector2(Math.cos(a) * R, Math.sin(a) * R);
  });
}

/** baseBottom：台基底（落在水里时从水下起）；ground：台基外地面高度 */
export function createStelePavilion(
  p: PavilionParams = DEFAULT_PAVILION, baseBottom = -1.5, ground = 0.8,
  tex?: { stone: THREE.Texture; stoneNormal?: THREE.Texture; stoneMat?: THREE.Material; steleMat?: THREE.Material },
): THREE.Group {
  const grp = new THREE.Group();
  // 用石墙贴图时（反照率只有 0.09），颜色按线性值乘回到 0.28 / 0.22（见 main.ts 里断桥材质的说明）
  const k = tex?.stone ? 1 / 0.092 : 1;
  const stoneCol = tex?.stone ? new THREE.Color().setRGB(0.28 * k, 0.275 * k, 0.26 * k, THREE.LinearSRGBColorSpace) : new THREE.Color('#c4c0b4');
  const darkCol = tex?.stone ? new THREE.Color().setRGB(0.22 * k, 0.215 * k, 0.2 * k, THREE.LinearSRGBColorSpace) : new THREE.Color('#aaa69b');
  // stoneMat：直接给台基、石柱用的材质（2026-12-02 三潭印月：亭子基座和条石桥面用同一种石，原来的偏白偏蓝像大理石）；不给就照旧
  const stone = tex?.stoneMat ?? new THREE.MeshStandardMaterial({ color: stoneCol, roughness: 0.9, metalness: 0, map: tex?.stone ?? null, normalMap: tex?.stoneNormal ?? null });
  // steleMat：碑用的材质（2026-12-03 南屏晚钟：照片里碑是深色的）；不给就照旧
  const darkStone = tex?.steleMat ?? new THREE.MeshStandardMaterial({ color: darkCol, roughness: 0.9, metalness: 0, map: tex?.stone ?? null });
  const wood = new THREE.MeshStandardMaterial({ color: '#5e4033', roughness: 0.8, metalness: 0 });
  const rafterMat = new THREE.MeshStandardMaterial({ map: rafterTexture(), color: '#9a7a62', roughness: 0.85, metalness: 0, side: THREE.BackSide });
  const tiles = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, metalness: 0, side: THREE.FrontSide, userData: { envScale: 0.25, roof: true } });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#161718', roughness: 0.85, metalness: 0, userData: { envScale: 0.25, roof: true } });

  const n = p.sides ?? 4;
  const seg = (Math.PI * 2) / n;
  const top = ground + p.baseHeight;
  const colA = p.span / 2; // 柱网的“中心到边”
  const cols = polyVertices(n, colA);

  // 台基：正 n 边形，比柱网大一圈
  const baseShape = new THREE.Shape(polyVertices(n, colA + 0.9).map((v) => new THREE.Vector2(v.x, -v.y)));
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, { depth: top - baseBottom, bevelEnabled: false });
  baseGeo.rotateX(-Math.PI / 2);
  baseGeo.translate(0, baseBottom, 0);
  const stoneParts: THREE.BufferGeometry[] = [baseGeo.toNonIndexed()];
  if (p.steps ?? true) {
    const edge = colA + 0.9; // 台阶朝 +x，贴在那条边上
    for (let k = 0; k < 3; k++) {
      const h = top - ground - (k * p.baseHeight) / 3;
      stoneParts.push(box(0.35, h, 1.8, edge + 0.175 + k * 0.35, ground + h / 2, 0).toNonIndexed());
    }
  }
  grp.add(new THREE.Mesh(mergeGeometries(stoneParts), stone));

  // 方石柱，柱础略大
  const colParts: THREE.BufferGeometry[] = [];
  for (const c of cols) {
    colParts.push(box(0.34, p.columnHeight - 0.06, 0.34, c.x, top + (p.columnHeight - 0.06) / 2, c.y)); // 柱顶比额枋顶低 6 厘米（原来同高，额枋压在柱头上那块会闪，2026-12-04 Z01）
    colParts.push(box(0.5, 0.18, 0.5, c.x, top + 0.09, c.y));
  }
  grp.add(new THREE.Mesh(mergeGeometries(colParts), stone));

  // 柱头之间的额枋
  const beamY = top + p.columnHeight - 0.15;
  const beamParts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < n; k++) {
    const a = cols[k], b = cols[(k + 1) % n];
    const len = a.distanceTo(b);
    const g = new THREE.BoxGeometry(len + 0.3, 0.3, 0.22);
    g.rotateY(-Math.atan2(b.y - a.y, b.x - a.x));
    g.translate((a.x + b.x) / 2, beamY, (a.y + b.y) / 2);
    beamParts.push(g);
  }
  // 檐檩：柱顶一圈，托住屋面底板
  const eaveBeamY = top + p.columnHeight + 0.02;
  for (let k = 0; k < n; k++) {
    const a = cols[k].clone().multiplyScalar(1.04), b = cols[(k + 1) % n].clone().multiplyScalar(1.04);
    const g = new THREE.BoxGeometry(a.distanceTo(b) + 0.4, 0.22, 0.3); // 原来 ×1.02、厚 0.26：外皮正好和石柱外皮同平面（八角亭轴向那几根），会闪（2026-12-04 Z01）
    g.rotateY(-Math.atan2(b.y - a.y, b.x - a.x));
    g.translate((a.x + b.x) / 2, eaveBeamY, (a.y + b.y) / 2);
    beamParts.push(g);
  }
  // 斜撑：每根柱头往外斜伸，托住翼角下面的屋檐
  for (const c of cols) {
    const dir = c.clone().normalize();
    const reach = p.overhang * 0.75;
    const from = new THREE.Vector3(c.x, top + p.columnHeight - 0.9, c.y);
    const to = new THREE.Vector3(c.x + dir.x * reach, eaveBeamY + 0.15, c.y + dir.y * reach);
    const len = from.distanceTo(to);
    const g = new THREE.BoxGeometry(0.14, len, 0.14);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
    g.translate(from.x, from.y, from.z);
    beamParts.push(g);
  }
  grp.add(new THREE.Mesh(mergeGeometries(beamParts), wood));

  // 屋面、檐口
  const eaveY = top + p.columnHeight + 0.15;
  const roofA = colA + p.overhang;
  grp.add(new THREE.Mesh(roofGeometry(n, roofA, p.roofHeight, eaveY), tiles));
  // 屋面底板：椽子和望板。同一个屋面形状往下挪 0.22 米（屋面厚度），只画背面，从亭子里往上看是一根根放射的椽子
  const under = roofGeometry(n, roofA * 0.995, p.roofHeight, eaveY - 0.22);
  grp.add(new THREE.Mesh(under, rafterMat));
  grp.add(new THREE.Mesh(eaveRim(n, roofA, eaveY), new THREE.MeshStandardMaterial({ color: '#2f2b28', roughness: 0.85, side: THREE.DoubleSide })));

  // 垂脊：从顶点到每个翼角，末端随翼角上翘
  const ridgeParts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < n; k++) {
    const theta = seg / 2 + k * seg;
    const pts: THREE.Vector3[] = [];
    for (let m = 0; m <= 24; m++) {
      // 2026-12-05 用户："屋檐，细长的棍和瓦片之间有gap"：原来管心抬 0.12（管半径 0.09，底下空 3 厘米）、末端往外多推 4%（翼角探出瓦面）。
      // 改成管心只抬 0.06（管底压进瓦 3 厘米），全程沿瓦面走、不外推，到翼角正好停在瓦面末端
      const { p: q } = roofPoint(n, roofA * 1.0, p.roofHeight, eaveY + 0.06, Math.min(m / 24, 0.995), theta);
      pts.push(q);
    }
    ridgeParts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.09, 6, false));
  }
  // 宝顶：葫芦形
  const finial = new THREE.LatheGeometry(
    [[0.01, 0], [0.32, 0.05], [0.3, 0.2], [0.18, 0.32], [0.26, 0.5], [0.2, 0.7], [0.06, 0.85], [0.01, 0.95]]
      .map(([x, y]) => new THREE.Vector2(x, y)),
    12,
  );
  finial.translate(0, eaveY + p.roofHeight + 0.05, 0);
  ridgeParts.push(finial);
  grp.add(new THREE.Mesh(mergeGeometries(ridgeParts.map((g) => g.index ? g.toNonIndexed() : g)), ridgeMat));

  if ((p.content ?? 'stele') === 'tomb') {
    // 墓：圆鼓形石墓基 + 半球形墓顶（《亜東印画輯》《亜細亜大観》）
    const r = Math.min(1.4, colA * 0.62);
    const drum = new THREE.CylinderGeometry(r, r, 0.95, 40);
    drum.translate(0, top + 0.475, 0);
    grp.add(new THREE.Mesh(drum, stone));
    const dome = new THREE.SphereGeometry(r * 1.01, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, 0.55, 1);
    dome.translate(0, top + 0.95, 0);
    grp.add(new THREE.Mesh(dome, new THREE.MeshStandardMaterial({ color: '#77746c', roughness: 0.95, metalness: 0 })));
  } else if (p.content !== 'none') {
    // 御碑：碑座、碑身、碑首（圆角，象征双龙碑首）
    const steleParts = [
      box(1.3, 0.45, 0.6, 0, top + 0.225, 0),
      box(0.95, 2.3, 0.28, 0, top + 0.45 + 1.15, 0),
    ];
    // 半圆碑首：在碑面所在的竖直平面里，厚度方向沿 z
    const head = new THREE.CylinderGeometry(0.5, 0.5, 0.32, 20, 1, false, -Math.PI / 2, Math.PI);
    head.rotateX(-Math.PI / 2);
    head.translate(0, top + 0.45 + 2.3, 0);
    steleParts.push(head);
    if (p.steleFront) for (const g of steleParts) g.rotateY(Math.PI / 2);
    grp.add(new THREE.Mesh(mergeGeometries(steleParts.map((g) => g.index ? g.toNonIndexed() : g)), darkStone));

  }

  grp.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  grp.userData.kind = '亭'; // 自查用：踩坑清单按类型挑人工检查项
  return grp;
}

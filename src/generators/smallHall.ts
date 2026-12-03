import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addRoofUV, tileTexture } from './pavilion';
import { ageWalls } from './gardenWall';

/**
 * 单间小屋（“苏堤春晓”碑亭，1924 年重建以前）：白墙、正面花格门窗、歇山顶。
 * 依据：bristol/花港观鱼_1908-1910_2.jpg、1911照片集/苏堤春晓_1911.jpg、亜東印画輯「蘇堤春曉」（见 docs/research/苏堤.md）。
 * 原点在地面中心，正面朝 +z。
 */
export interface SmallHallParams {
  /** 做旧程度（0–1，可选） */
  aged?: number;
  width: number;
  depth: number;
  wallHeight: number;
  roofHeight: number;
  /** 门厅：正面中间一间开门（门扇半开），背墙对应开门洞（平湖秋月入口，2026-12-01 [推测]） */
  door?: boolean;
  /** 台基材质（不给就用纯色）；平湖秋月门厅用条石（2026-12-01 用户：地面应该是石头，不是一片白） */
  baseMaterial?: THREE.Material;
}

function latticeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2a1e17';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#8a6a50';
  g.lineWidth = 3;
  for (let k = 8; k < 128; k += 14) {
    g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 128); g.stroke();
    g.beginPath(); g.moveTo(0, k); g.lineTo(128, k); g.stroke();
  }
  g.lineWidth = 6;
  g.strokeRect(3, 3, 122, 122);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 歇山顶：下半是四坡（庑殿），上半两头收成三角山墙 */
function hipGableRoof(w: number, d: number, h: number, over: number): { roof: THREE.BufferGeometry; gables: THREE.BufferGeometry } {
  const W = w / 2 + over, D = d / 2 + over;
  const ridge = W * 0.45; // 正脊半长
  const yE = 0, yM = h * 0.5, yR = h; // 檐口、山面收分处、脊
  const xm = ridge + (W - ridge) * 0.35; // 山面在半高处的位置
  const pos: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => pos.push(...a, ...b, ...c);
  const quad = (a: number[], b: number[], c: number[], e: number[]) => { tri(a, b, c); tri(a, c, e); };
  // 前后两大坡（四个点到脊）
  quad([-W, yE, D], [W, yE, D], [xm, yM, D * 0.5], [-xm, yM, D * 0.5]);
  quad([-xm, yM, D * 0.5], [xm, yM, D * 0.5], [ridge, yR, 0], [-ridge, yR, 0]);
  quad([W, yE, -D], [-W, yE, -D], [-xm, yM, -D * 0.5], [xm, yM, -D * 0.5]);
  quad([xm, yM, -D * 0.5], [-xm, yM, -D * 0.5], [-ridge, yR, 0], [ridge, yR, 0]);
  // 两头的小坡（下半段）
  quad([W, yE, D], [W, yE, -D], [xm, yM, -D * 0.5], [xm, yM, D * 0.5]);
  quad([-W, yE, -D], [-W, yE, D], [-xm, yM, D * 0.5], [-xm, yM, -D * 0.5]);
  const roof = new THREE.BufferGeometry();
  roof.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  roof.computeVertexNormals();
  addRoofUV(roof);
  // 山花（上半段两头的竖直三角）
  const gp: number[] = [];
  gp.push(xm, yM, D * 0.5, xm, yM, -D * 0.5, ridge, yR, 0);
  gp.push(-xm, yM, -D * 0.5, -xm, yM, D * 0.5, -ridge, yR, 0);
  const gables = new THREE.BufferGeometry();
  gables.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  gables.computeVertexNormals();
  return { roof, gables };
}

export function createSmallHall(p: SmallHallParams): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#dcd8cc', roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: '#4a3528', roughness: 0.85 });
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } }); // 黑瓦（天空反光压低，斜看也不泛蓝）
  const stone = new THREE.MeshStandardMaterial({ color: '#9c988c', roughness: 0.95 });
  const lattice = new THREE.MeshStandardMaterial({ map: latticeTexture(), roughness: 0.9 });
  const { width: w, depth: d, wallHeight: H } = p;

  // 台基
  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.5, d + 0.6), p.baseMaterial ?? stone);
  base.position.y = 0.0;
  g.add(base);
  // 墙：两侧和背面白墙，正面木柱 + 花格门窗
  const walls: THREE.BufferGeometry[] = [];
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const b = new THREE.BoxGeometry(sx, sy, sz);
    b.translate(x, y, z);
    walls.push(b);
  };
  box(0.3, H, d, -w / 2 + 0.15, 0.25 + H / 2, 0);
  box(0.3, H, d, w / 2 - 0.15, 0.25 + H / 2, 0);
  const doorW = w / 3 - 0.22, doorH = H - 0.3;
  if (p.door) {
    // 背墙中间开门洞：两段墙 + 门头上的一段
    const side = (w - doorW) / 2;
    box(side, H, 0.3, -(doorW / 2 + side / 2), 0.25 + H / 2, -d / 2 + 0.15);
    box(side, H, 0.3, doorW / 2 + side / 2, 0.25 + H / 2, -d / 2 + 0.15);
    box(doorW, H - doorH, 0.3, 0, 0.25 + doorH + (H - doorH) / 2, -d / 2 + 0.15);
  } else box(w, H, 0.3, 0, 0.25 + H / 2, -d / 2 + 0.15);
  // 墙顶到屋面之间填实（屋面量过墙线时比墙顶高一截，原来从侧面能看穿）
  {
    const W = w / 2 + 0.7, D = d / 2 + 0.7, ridgeX = W * 0.45, xm = ridgeX + (W - ridgeX) * 0.35;
    // 前后坡和两头坡在墙线处的高度不一样：整块只填到较低的那个，较高那面单独补一道薄墙，都比屋面低 3 厘米，不戳出屋面
    // （2026-12-01 用户：屋顶上为什么有白色的一块——原来整块按较高的填，从较陡那面戳了出来）
    const fz = 0.7 / (D * 0.5), fx = 0.7 / (W - xm), hz = p.roofHeight * 0.5 * fz - 0.03, hx = p.roofHeight * 0.5 * fx - 0.03;
    const lo = Math.min(hz, hx), y0 = 0.25 + H - 0.02;
    box(w - 0.1, lo, d - 0.1, 0, y0 + lo / 2, 0);
    if (hz > hx) for (const s of [1, -1]) box(w - 0.6, hz, 0.25, 0, y0 + hz / 2, s * (d / 2 - 0.13));
    else for (const s of [1, -1]) box(0.25, hx, d - 0.6, s * (w / 2 - 0.13), y0 + hx / 2, 0);
  }
  const wm = new THREE.Mesh(mergeGeometries(walls), white);
  if (p.aged) ageWalls(wm, p.aged, 47); // 做旧（可选，2026-12-02）
  g.add(wm);
  const posts: THREE.BufferGeometry[] = [];
  for (const x of [-w / 2 + 0.2, -w / 6, w / 6, w / 2 - 0.2]) {
    const c = new THREE.BoxGeometry(0.22, H, 0.22);
    c.translate(x, 0.25 + H / 2, d / 2 - 0.15);
    posts.push(c);
  }
  const lintel = new THREE.BoxGeometry(w, 0.3, 0.26);
  lintel.translate(0, 0.25 + H - 0.15, d / 2 - 0.15);
  posts.push(lintel);
  g.add(new THREE.Mesh(mergeGeometries(posts), wood));
  for (const [x0, x1] of [[-w / 2 + 0.3, -w / 6 - 0.11], [-w / 6 + 0.11, w / 6 - 0.11], [w / 6 + 0.11, w / 2 - 0.3]]) {
    if (p.door && x0 < 0 && x1 > 0) {
      // 门：两扇门板往里半开，门洞对穿背墙的门洞（从外面能望见里面的院子）
      for (const sgn of [-1, 1]) {
        // 门轴在门洞两边，门板朝门洞中间伸，再往屋里转 70°
        const L = (x1 - x0) / 2;
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(L, H - 0.5, 0.08), wood);
        leaf.geometry.translate((-sgn * L) / 2, 0, 0);
        leaf.position.set(sgn < 0 ? x0 : x1, 0.25 + (H - 0.3) / 2, d / 2 - 0.2);
        leaf.rotation.y = -sgn * 1.25;
        g.add(leaf);
      }
      continue;
    }
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, H - 0.5), lattice);
    pane.position.set((x0 + x1) / 2, 0.25 + (H - 0.3) / 2, d / 2 - 0.2);
    g.add(pane);
  }
  // 屋顶
  const { roof, gables } = hipGableRoof(w, d, p.roofHeight, 0.7);
  const r = new THREE.Mesh(roof, tile);
  r.position.y = 0.25 + H;
  g.add(r);
  const gb = new THREE.Mesh(gables, new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3, roof: true } })); // 山花：深色（用户：屋顶上不要白色）
  gb.position.y = 0.25 + H;
  g.add(gb);
  // 正脊
  // 屋面厚度：瓦面往下 0.2 再来一层暗色底面，檐口四边封檐板（2026-12-01 用户：屋檐没有厚度、下面一圈灰）
  {
    const under = new THREE.Mesh(roof.clone().translate(0, -0.2, 0), new THREE.MeshStandardMaterial({ color: '#21150f', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } }));
    under.position.y = 0.25 + H;
    g.add(under);
    const W = w / 2 + 0.7, D = d / 2 + 0.7, fm = new THREE.MeshStandardMaterial({ color: '#141516', roughness: 0.9, userData: { envScale: 0.3 } });
    const fz = new THREE.BoxGeometry(W * 2, 0.2, 0.04);
    for (const sz of [1, -1]) { const f = new THREE.Mesh(fz, fm); f.position.set(0, 0.25 + H - 0.1, sz * D); g.add(f); }
    const fx = new THREE.BoxGeometry(0.04, 0.2, D * 2);
    for (const sx of [1, -1]) { const f = new THREE.Mesh(fx, fm); f.position.set(sx * W, 0.25 + H - 0.1, 0); g.add(f); }
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry((w / 2 + 0.7) * 0.9 + 0.4, 0.25, 0.3), tile);
  ridge.position.set(0, 0.25 + H + p.roofHeight + 0.1, 0);
  g.add(ridge);

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.userData.kind = '房屋'; // 自查用：踩坑清单按类型挑人工检查项
  return g;
}

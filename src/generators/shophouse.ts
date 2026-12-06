import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tileTexture } from './pavilion';
import { latticeTexture } from './hall';

/**
 * 新市场两层木店屋（约 1915；2026-12-05，照 Turner 相册“Another street in the new city”，Commons CC BY 4.0）。
 * 一排 n 间（每间 3.6 米），进深约 10 米：
 * - 楼下：正面整排店面板门、门楣招牌；后墙每间一扇格子窗，每三间开一樘后门；
 * - 楼上：正面往里退 1.5 米，留一条外廊（楼板外挑、木柱、木栏杆），退进去的正面满开格子窗；后墙、山墙也每间开窗；
 * - 两坡缓瓦顶，脊顺着街，前坡盖过外廊，前后出檐 0.6、山面出 0.3；两头山墙砌到屋面底下（不留缝）。
 * 原点：正面墙脚中点，正面朝 −z，x 顺着街。
 * 用户 12-05：“屋顶和下面的墙之间全都有那么大一个 gap，另外窗户又那么少，跟监狱一样。你先把这房子建好模再给我看”。
 */
export interface ShophouseParams { bays: number; depth?: number; storeys?: 1 | 2; balcony?: boolean; scaffold?: boolean; seed?: number }
const BAY = 3.6;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
let TEX: { up: THREE.Texture; shop: THREE.Texture; rail: THREE.Texture; door: THREE.Texture; sign: THREE.Texture } | null = null;
function textures() {
  if (TEX) return TEX;
  TEX = {
    // 楼上退进去的正面：每间三扇落地格子窗（上半玻璃小格、下半裙板）
    up: canvasTex(288, 256, (g) => {
      g.fillStyle = '#3f2d21'; g.fillRect(0, 0, 288, 256);
      for (let k = 0; k < 3; k++) {
        const x = 12 + k * 92; g.fillStyle = '#20272c'; g.fillRect(x, 14, 80, 150);
        g.strokeStyle = '#6a4e38'; g.lineWidth = 4;
        for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x + (80 * i) / 4, 14); g.lineTo(x + (80 * i) / 4, 164); g.stroke(); }
        for (let j = 1; j < 6; j++) { g.beginPath(); g.moveTo(x, 14 + j * 25); g.lineTo(x + 80, 14 + j * 25); g.stroke(); }
        g.fillStyle = '#563f2e'; g.fillRect(x, 172, 80, 76); g.strokeStyle = '#2e2119'; g.lineWidth = 3; g.strokeRect(x + 8, 180, 64, 60);
      }
    }),
    // 楼下店面：整排竖板门（深浅相间），上面一条横楣
    shop: canvasTex(288, 256, (g) => {
      g.fillStyle = '#2e2119'; g.fillRect(0, 0, 288, 256);
      for (let x = 8; x < 280; x += 22) { g.fillStyle = ((x - 8) / 22) % 2 < 1 ? '#5a412f' : '#4f392a'; g.fillRect(x, 20, 21, 230); g.fillStyle = '#3a2a1f'; g.fillRect(x + 4, 120, 13, 4); }
      g.fillStyle = '#6b4f3a'; g.fillRect(0, 0, 288, 18);
    }),
    // 外廊栏杆（透空竖条）
    rail: canvasTex(256, 64, (g) => { g.clearRect(0, 0, 256, 64); g.fillStyle = '#3f2d21'; g.fillRect(0, 0, 256, 9); g.fillRect(0, 54, 256, 10); for (let x = 4; x < 256; x += 14) g.fillRect(x, 9, 5, 45); }),
    // 后门：两扇木板门
    door: canvasTex(128, 256, (g) => { g.fillStyle = '#4a3527'; g.fillRect(0, 0, 128, 256); g.fillStyle = '#2a1e16'; g.fillRect(62, 0, 4, 256); for (let y = 30; y < 256; y += 60) g.fillRect(0, y, 128, 3); }),
    // 招牌：浅底黑字块（远看字认不出）
    sign: canvasTex(256, 48, (g) => { g.fillStyle = '#d8cfbb'; g.fillRect(0, 0, 256, 48); g.fillStyle = '#22201d'; for (let k = 0; k < 4; k++) g.fillRect(28 + k * 54, 10, 30, 28); }),
  };
  return TEX;
}

export function createShophouse(p: ShophouseParams): THREE.Group {
  const grp = new THREE.Group(); grp.name = '木店屋';
  const T = textures(), n = p.bays, L = n * BAY, D = p.depth ?? 10, two = (p.storeys ?? 2) === 2, bal = two && (p.balcony ?? true);
  const h1 = two ? 3.6 : 3.0, h2 = two ? 3.2 : 0, H = h1 + h2, rec = bal ? 1.5 : 0; // rec：楼上往里退
  const pitch = Math.tan(THREE.MathUtils.degToRad(24)), zr = D / 2, rise = (D / 2) * pitch, eF = 0.6, eB = 0.6, eS = 0.3;
  const roofY = (z: number) => H + rise - Math.abs(z - zr) * pitch; // 屋面底面高（z 处）
  const plaster = new THREE.MeshStandardMaterial({ color: '#7c756a', roughness: 0.95 }), wood = new THREE.MeshStandardMaterial({ color: '#3f2d21', roughness: 0.85 });
  const tile = tileTexture(); tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  const roofM = new THREE.MeshStandardMaterial({ map: tile, color: '#8a8a86', roughness: 0.9, side: THREE.DoubleSide, userData: { roof: true } });
  const lat = latticeTexture();
  const latM = new THREE.MeshStandardMaterial({ map: lat, color: '#8a7462', roughness: 0.85 }) /* 压成木色（原贴图偏红） */, upM = new THREE.MeshStandardMaterial({ map: T.up, roughness: 0.8 }), shopM = new THREE.MeshStandardMaterial({ map: T.shop, roughness: 0.85 });
  const railM = new THREE.MeshStandardMaterial({ map: T.rail, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }), doorM = new THREE.MeshStandardMaterial({ map: T.door, roughness: 0.85 }), signM = new THREE.MeshStandardMaterial({ map: T.sign, roughness: 0.9 });
  const P: THREE.BufferGeometry[] = [], W: THREE.BufferGeometry[] = [], LAT: THREE.BufferGeometry[] = [], UP: THREE.BufferGeometry[] = [], SH: THREE.BufferGeometry[] = [], RL: THREE.BufferGeometry[] = [], DR: THREE.BufferGeometry[] = [], SG: THREE.BufferGeometry[] = [], RF: THREE.BufferGeometry[] = [];
  const box = (arr: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number) => arr.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  const tw = 0.24; // 墙厚
  // ---- 墙 ----
  const hF = two ? h1 : H + 0.06; box(P, L, hF, tw, 0, hF / 2, tw / 2); // 楼下正面（店面板门贴在外面）；单层的墙顶插进屋面板
  box(P, L, H + 0.06, tw, 0, (H + 0.06) / 2, D - tw / 2); // 后墙（墙顶插进屋面板 5 厘米）
  if (two) { const top = roofY(rec) + 0.06; box(P, L, top - h1, tw, 0, (h1 + top) / 2, rec + tw / 2); } // 楼上正面（退进去），一直砌到前坡屋面板里，不留缝
  // 两头山墙：五边形（到屋面底下），挤出墙厚
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape(); const pts: [number, number][] = [[0, 0], [D, 0], [D, roofY(D) + 0.06], [zr, roofY(zr) + 0.06], [0, roofY(0) + 0.06]]; // 山墙顶插进屋面板中间（和板底同平面会闪烁，Z01）
    pts.forEach(([z, y], i) => (i ? sh.lineTo(-z, y) : sh.moveTo(-z, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: tw, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(s > 0 ? L / 2 - tw : -L / 2, 0, 0); P.push(g);
  }
  // ---- 楼下正面：每间店面板门 + 门楣招牌（隔一间一块）----
  for (let k = 0; k < n; k++) {
    const x = -L / 2 + BAY * (k + 0.5);
    SH.push(new THREE.PlaneGeometry(BAY - 0.3, h1 - 0.5).rotateY(Math.PI).translate(x, (h1 - 0.5) / 2 + 0.05, -0.05));
    if (k % 2 === 0) SG.push(new THREE.BoxGeometry(BAY * 0.8, 0.45, 0.06).translate(x, h1 - 0.28, -0.06));
    box(W, 0.2, h1 - 0.05, 0.12, -L / 2 + BAY * k, (h1 - 0.05) / 2, -0.04); // 间柱（顶比墙顶低 5 厘米，藏进楼板里：同高会叠面闪烁，Z01）
  }
  box(W, 0.2, h1 - 0.05, 0.12, L / 2, (h1 - 0.05) / 2, -0.04);
  // ---- 楼上 ----
  if (two) {
    for (let k = 0; k < n; k++) UP.push(new THREE.PlaneGeometry(BAY - 0.2, h2 - 0.3).rotateY(Math.PI).translate(-L / 2 + BAY * (k + 0.5), h1 + (h2 - 0.3) / 2 + 0.1, rec - 0.05));
    if (bal) {
      box(W, L + 0.1, 0.16, rec + 0.35, 0, h1 + 0.02, (rec - 0.35) / 2); // 外廊楼板（外挑 0.35；两头比山墙多出 5 厘米，齐平会叠面闪烁，Z01）
      for (let k = 0; k <= n; k++) box(W, 0.16, h2, 0.16, -L / 2 + BAY * k + (k === 0 ? 0.3 : k === n ? -0.3 : 0), h1 + h2 / 2, -0.2); // 廊柱
      box(W, L, 0.2, 0.2, 0, H - 0.1, -0.2); // 檐檩
      RL.push(new THREE.PlaneGeometry(L - 0.4, 1.0).rotateY(Math.PI).translate(0, h1 + 0.6, -0.22)); // 栏杆
      box(W, L, 0.08, 0.1, 0, h1 + 1.12, -0.22); // 扶手
    }
  }
  // ---- 后墙、山墙开窗；后门 ----
  const win = (x: number, y: number, z: number, rotY: number, w = 1.2, h = 1.3) => { // 木框 + 格子窗，贴墙外 5 厘米
    const fr = new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.08).translate(0, 0, 0.02), sill = new THREE.BoxGeometry(w + 0.3, 0.08, 0.16).translate(0, -h / 2 - 0.1, 0.06);
    const pane = new THREE.PlaneGeometry(w, h).translate(0, 0, 0.11); // 比窗框面再出 5 厘米（原来差 5 毫米，闪烁）
    for (const g of [fr, sill]) W.push(g.rotateY(rotY).translate(x, y, z)); LAT.push(pane.rotateY(rotY).translate(x, y, z));
  };
  for (let k = 0; k < n; k++) {
    const x = -L / 2 + BAY * (k + 0.5);
    if (k % 3 === 1) { const d = new THREE.PlaneGeometry(1.4, 2.3).translate(x, 1.2, D + 0.05); DR.push(d); box(W, 1.6, 0.12, 0.1, x, 2.4, D + 0.05); }
    else win(x, h1 * 0.55, D, 0);
    if (two) win(x, h1 + h2 * 0.55, D, 0);
  }
  for (const s of [-1, 1]) { // 山墙每层两扇
    for (const zz of [D * 0.3, D * 0.7]) { win(s * (L / 2 + 0.0), h1 * 0.55, zz, s * Math.PI / 2, 1.0, 1.2); if (two) win(s * (L / 2), h1 + h2 * 0.55, zz, s * Math.PI / 2, 1.0, 1.2); }
  }
  // ---- 屋顶：两坡（前坡盖过外廊），面朝外的一层瓦面；屋脊；封檐板 ----
  { // 前坡
    const z0 = -eF - 0.2, z1 = zr, y0 = roofY(z0) + 0.06, y1 = roofY(z1) + 0.06, len = Math.hypot(z1 - z0, y1 - y0);
    const g = new THREE.BoxGeometry(L + 2 * eS, 0.1, len); g.rotateX(-Math.atan2(y1 - y0, z1 - z0)); g.translate(0, (y0 + y1) / 2, (z0 + z1) / 2); RF.push(g);
  }
  { // 后坡
    const z0 = D + eB, z1 = zr, y0 = roofY(z0) + 0.06, y1 = roofY(z1) + 0.06, len = Math.hypot(z1 - z0, y1 - y0);
    const g = new THREE.BoxGeometry(L + 2 * eS, 0.1, len); g.rotateX(Math.atan2(y1 - y0, z0 - z1)); g.translate(0, (y0 + y1) / 2, (z0 + z1) / 2); RF.push(g);
  }
  const RG: THREE.BufferGeometry[] = []; RG.push(new THREE.BoxGeometry(L + 2 * eS + 0.1, 0.24, 0.34).translate(0, roofY(zr) + 0.16, zr)); // 屋脊（压在两坡交线上，深灰瓦脊）
  for (const z of [-eF - 0.2, D + eB]) box(W, L + 2 * eS + 0.1, 0.18, 0.05, 0, roofY(z) - 0.02, z); // 封檐板（两头比屋面多出 5 厘米，齐平会闪烁）
  // ---- 竹脚手架（正面外）----
  const BB: THREE.BufferGeometry[] = [];
  if (p.scaffold) {
    for (let x = -L / 2 - 0.3; x <= L / 2 + 0.31; x += 1.8) for (const dz of [-0.9, -1.8]) BB.push(new THREE.CylinderGeometry(0.04, 0.05, H + 2.4, 5).translate(x, (H + 2.4) / 2, dz));
    for (let y = 1.6; y < H + 2.2; y += 1.6) for (const dz of [-0.9, -1.8]) BB.push(new THREE.CylinderGeometry(0.035, 0.035, L + 1.0, 5).rotateZ(Math.PI / 2).translate(0, y, dz));
    for (let y = 1.6; y < H + 2.2; y += 3.2) for (let x = -L / 2; x <= L / 2; x += 3.6) BB.push(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5).rotateX(Math.PI / 2).translate(x, y, -1.35));
  }
  const add = (gs: THREE.BufferGeometry[], m: THREE.Material, name: string) => {
    if (!gs.length) return; const mesh = new THREE.Mesh(mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g))), m); mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true; grp.add(mesh);
  };
  add(P, plaster, '墙'); add(W, wood, '木构'); add(LAT, latM, '格子窗'); add(UP, upM, '楼上满开窗'); add(SH, shopM, '店面板门'); add(RL, railM, '外廊栏杆'); add(DR, doorM, '后门'); add(SG, signM, '招牌'); add(RF, roofM, '瓦顶');
  add(RG, new THREE.MeshStandardMaterial({ color: '#2f2e2c', roughness: 0.9 }), '屋脊');
  add(BB, new THREE.MeshStandardMaterial({ color: '#9a8a62', roughness: 0.9 }), '竹脚手架');
  return grp;
}

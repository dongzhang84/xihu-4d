import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 湖滨公园设计页背景：新市场的店屋（约 1915；只在设计页，主地图城里已有房子）。
 * 照 Turner 相册“Another street in the new city”（Commons，CC BY 4.0）：两层木结构店屋连排，楼上一整条外挑木走廊、木栏杆、木柱，
 * 楼上几乎满开格子窗 / 玻璃门，楼下整排店面板门，缓坡瓦顶；好几栋还搭着竹脚手架；路边有带棚子的摊棚。
 * 用户 12-05：“房子你确定是砖房吗……窗户也开得太少了”。
 */
type P2 = [number, number];
const BAY = 3.6; // 一间宽

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rx = 1): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = rx; t.anisotropy = 8; return t;
}
/** 楼上一间：木框、满开格子窗（上半玻璃格、下半木板），两边窄木柱 */
const upperTex = () => canvasTex(256, 192, (g) => {
  g.fillStyle = '#4a3527'; g.fillRect(0, 0, 256, 192);
  for (let k = 0; k < 3; k++) { // 三扇窗
    const x = 22 + k * 74; g.fillStyle = '#2c3237'; g.fillRect(x, 18, 64, 96); // 玻璃
    g.strokeStyle = '#5a4130'; g.lineWidth = 4; for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(x + (64 * i) / 3, 18); g.lineTo(x + (64 * i) / 3, 114); g.stroke(); }
    for (let j = 1; j < 4; j++) { g.beginPath(); g.moveTo(x, 18 + j * 24); g.lineTo(x + 64, 18 + j * 24); g.stroke(); }
    g.fillStyle = '#5b4332'; g.fillRect(x, 120, 64, 60); g.strokeStyle = '#3e2c20'; g.strokeRect(x + 6, 126, 52, 48); // 裙板
  }
});
/** 楼下一间：整排店面板门（竖板缝），门楣上一条横招牌 */
const lowerTex = () => canvasTex(256, 192, (g) => {
  g.fillStyle = '#3d2c21'; g.fillRect(0, 0, 256, 192);
  g.fillStyle = '#c9c0ae'; g.fillRect(20, 10, 216, 26); g.fillStyle = '#2a2420'; for (let k = 0; k < 4; k++) g.fillRect(40 + k * 48, 16, 26, 14); // 招牌（字看不清，几个黑块）
  for (let x = 14; x < 244; x += 19) { g.fillStyle = (x / 19) % 2 < 1 ? '#5c4433' : '#544030'; g.fillRect(x, 46, 18, 140); } // 板门
});
/** 走廊木栏杆（透空） */
const railTex = () => canvasTex(256, 64, (g) => {
  g.clearRect(0, 0, 256, 64); g.fillStyle = '#4a3527'; g.fillRect(0, 0, 256, 8); g.fillRect(0, 56, 256, 8);
  for (let x = 6; x < 256; x += 16) g.fillRect(x, 8, 5, 48);
});

export function createXinshichang(road: P2[], H: (x: number, z: number) => number): THREE.Group {
  const grp = new THREE.Group(); grp.name = '新市场（背景）';
  const up = upperTex(), lo = lowerTex(), rail = railTex();
  const upM = new THREE.MeshStandardMaterial({ map: up, roughness: 0.8 }), loM = new THREE.MeshStandardMaterial({ map: lo, roughness: 0.85 });
  const railM = new THREE.MeshStandardMaterial({ map: rail, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
  const wallM = new THREE.MeshStandardMaterial({ color: '#6a645b', roughness: 0.95 }), woodM = new THREE.MeshStandardMaterial({ color: '#4a3527', roughness: 0.85 });
  const roofM = new THREE.MeshStandardMaterial({ color: '#3c3b39', roughness: 0.9 }), bambooM = new THREE.MeshStandardMaterial({ color: '#9a8a62', roughness: 0.9 });
  const awnM = new THREE.MeshStandardMaterial({ color: '#cfc6b2', roughness: 0.95, side: THREE.DoubleSide });
  let sd = 23; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const bodies: THREE.BufferGeometry[] = [], woods: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [], bamboo: THREE.BufferGeometry[] = [], awn: THREE.BufferGeometry[] = [];
  const ups: THREE.BufferGeometry[] = [], los: THREE.BufferGeometry[] = [], rails: THREE.BufferGeometry[] = [];
  /** 一排店屋：沿路 n 间，正面朝湖（−f），f 是朝城的法向 */
  const row = (cx: number, cz: number, ux: number, uz: number, n: number, scaffold: boolean) => {
    const L = n * BAY, D = 9, h1 = 3.6, h2 = 3.3, y0 = H(cx, cz), ang = Math.atan2(ux, uz) + Math.PI / 2; // 盒子局部 x 沿路（反向），局部 −z（正面）朝湖、+z 朝城
    const put = (g: THREE.BufferGeometry, lx: number, ly: number, lz: number) => g.translate(lx, ly, lz).rotateY(ang).translate(cx, y0, cz);
    // 墙身（两层），楼上往里退 1.4 米留走廊
    bodies.push(put(new THREE.BoxGeometry(L, h1, D), 0, h1 / 2, D / 2), put(new THREE.BoxGeometry(L, h2, D - 1.4), 0, h1 + h2 / 2, D / 2 + 0.7));
    // 正面：楼下店面、楼上满开窗（每间一块贴图），贴在墙面外 6 厘米
    for (let k = 0; k < n; k++) {
      const lx = -L / 2 + BAY * (k + 0.5);
      los.push(put(new THREE.PlaneGeometry(BAY - 0.05, h1 - 0.1).rotateY(Math.PI), lx, h1 / 2, -0.06));
      ups.push(put(new THREE.PlaneGeometry(BAY - 0.05, h2 - 0.15).rotateY(Math.PI), lx, h1 + h2 / 2, 1.4 - 0.06));
    }
    // 走廊：楼板外挑（压在楼下墙顶上、外伸 0.3）、柱子、栏杆
    woods.push(put(new THREE.BoxGeometry(L + 0.2, 0.18, 1.7), 0, h1 + 0.09, 0.55));
    for (let k = 0; k <= n; k++) woods.push(put(new THREE.BoxGeometry(0.14, h2, 0.14), -L / 2 + k * BAY, h1 + h2 / 2, -0.2));
    rails.push(put(new THREE.PlaneGeometry(L, 1.0).rotateY(Math.PI), 0, h1 + 0.68, -0.24));
    // 缓坡瓦顶（两坡，坡度约 22°，前后出檐）
    const rw = D + 1.0, rh = 1.7, slope = Math.hypot(rw / 2, rh);
    for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(L + 0.6, 0.12, slope); g.rotateX(s * Math.atan2(rh, rw / 2)); roofs.push(put(g, 0, h1 + h2 + rh / 2, D / 2 + s * rw / 4 - 0.2)); }
    // 竹脚手架：正面外 1 米，竖杆每 1.8 米、横杆每 1.6 米，高过屋檐
    if (scaffold) {
      for (let x = -L / 2; x <= L / 2 + 0.01; x += 1.8) for (const dz of [-0.9, -1.8]) bamboo.push(put(new THREE.CylinderGeometry(0.04, 0.05, h1 + h2 + 2.2, 5), x, (h1 + h2 + 2.2) / 2, dz));
      for (let y = 1.6; y < h1 + h2 + 2; y += 1.6) for (const dz of [-0.9, -1.8]) bamboo.push(put(new THREE.CylinderGeometry(0.035, 0.035, L + 0.4, 5).rotateZ(Math.PI / 2), 0, y, dz));
    }
  };
  // 沿湖滨路东侧排：一段一段（3–7 间一排），中间空地；约三成搭脚手架；路口留空
  const R = road.filter((p, i) => i === 0 || Math.hypot(p[0] - road[i - 1][0], p[1] - road[i - 1][1]) > 1); let acc = 0; // 去掉重合点（长度 0 的段算方向出 NaN）
  for (let i = 0; i + 1 < R.length; i++) {
    const [ax, az] = R[i], [bx, bz] = R[i + 1], SL = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / SL, uz = (bz - az) / SL; let fx = uz, fz = -ux; if (fx < 0) { fx = -fx; fz = -fz; } // f 朝东（城）
    for (let t = 8; t < SL - 8; ) {
      const n = 3 + Math.floor(r() * 5), L = n * BAY; if (t + L > SL - 4) break;
      if (r() < 0.28) { t += 18 + r() * 25; continue; } // 空地
      const mid = t + L / 2, off = 10 + 4.5, cx = ax + ux * mid + fx * off, cz = az + uz * mid + fz * off;
      row(cx, cz, ux, uz, n, r() < 0.3);
      if (r() < 0.4) { // 门前摊棚（四根竹竿 + 布篷）
        const sx = cx - fx * 3.2 + ux * (r() - 0.5) * L * 0.6, sz = cz - fz * 3.2 + uz * (r() - 0.5) * L * 0.6, y = H(sx, sz), a = Math.atan2(ux, uz);
        for (const [dx, dz] of [[-1.2, -0.9], [1.2, -0.9], [-1.2, 0.9], [1.2, 0.9]]) bamboo.push(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 5).translate(dx, 1.15, dz).rotateY(a).translate(sx, y, sz));
        awn.push(new THREE.PlaneGeometry(2.8, 2.2).rotateX(-Math.PI / 2 + 0.15).translate(0, 2.35, 0).rotateY(a).translate(sx, y, sz));
      }
      t += L + 2 + r() * 10; acc++;
    }
  }
  // 再往城里：低矮平房零星（远景，修路照片里远处那样）
  for (let k = 0; k < 40; k++) {
    const i = Math.floor(r() * (R.length - 1)), t = r(), [ax, az] = R[i], [bx, bz] = R[i + 1], SL = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / SL, uz = (bz - az) / SL; let fx = uz, fz = -ux; if (fx < 0) { fx = -fx; fz = -fz; }
    const off = 45 + r() * 120, x = ax + (bx - ax) * t + fx * off, z = az + (bz - az) * t + fz * off, w = 7 + r() * 8, y = H(x, z), a = Math.atan2(ux, uz);
    bodies.push(new THREE.BoxGeometry(w, 3.2, 6).translate(0, 1.6, 0).rotateY(a).translate(x, y, z));
    for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(w + 0.5, 0.1, 3.9); g.rotateX(s * 0.5); roofs.push(g.translate(0, 4.05, s * 1.6).rotateY(a).translate(x, y, z)); }
  }
  const add = (gs: THREE.BufferGeometry[], m: THREE.Material, name: string) => { if (!gs.length) return; const mesh = new THREE.Mesh(mergeGeometries(gs.map((g) => g.index ? g.toNonIndexed() : g)), m); mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true; grp.add(mesh); };
  add(bodies, wallM, '店屋墙身'); add(woods, woodM, '走廊木构'); add(roofs, roofM, '瓦顶'); add(ups, upM, '楼上满开窗'); add(los, loM, '楼下店面'); add(rails, railM, '走廊栏杆'); add(bamboo, bambooM, '竹脚手架'); add(awn, awnM, '摊棚布篷');
  void acc;
  return grp;
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createStelePavilion } from '../generators/pavilion';

/**
 * 冯小青墓（孤山北麓，约 1915；2026-12-04 设计稿 design/fengxiaoqing.html，独立页面，不进主地图）。
 * 形制照黄炎培、吕颐寿编《西湖风景》（1914）第二十一幅“馮小青墓”（Wikimedia Commons，国家图书馆藏）：
 * 小方亭，瓦顶四角高翘、顶上圆宝顶；亭里正中立墓碑，后面一道粉墙；前面两柱间两扇矮格子栏板，中间留口；左柱挂对联；亭前一个小池，水面有睡莲叶。
 * 位置照 1916 年《浙江名景胜迹西湖最新图》：北麓西段，巢居阁和西泠桥之间，北岸小径边 [推测，图是示意画法]。
 * 碑文、对联文字、亭后的坟包、尺寸 [推测]。考据 docs/research/孤山景点.md。
 * 坐标就是主地图世界坐标（x 东 z 南），亭正面朝北（−z，对着小径和北里湖）。
 */
export const FXQ = {
  pav: { x: -964, z: 603.5, span: 2.6 }, // 亭心、柱中到柱中
  platY: 4.0, // 亭基外地面：顺原坡（亭心原地形约 4.3 米）削出一块平地，比池面高一点（同照片）
  pond: { x: -965, z: 597.0, rx: 3.0, rz: 1.7, water: 2.6 }, // 亭前小池（椭圆）：顺坡挖在亭前，水面取池北边原地形（约 2.45 米）上下，池边只垫一点
  mound: { dz: 3.1, r: 1.25 }, // 亭后坟包：亭心往南 [推测]
  stele: '明女士馮小青之墓', // [推测] 照 1916 年图上的标注“明女士馮小青墓”
};

/** 设计地面：亭基一块削平、亭后坟包旁顺坡；亭前小池挖下去，池边一圈垫到水面以上 */
export function fxqGround(H: (x: number, z: number) => number): (x: number, z: number) => number {
  const P = FXQ.pav, Q = FXQ.pond, hw = P.span / 2 + 0.9 + 0.6; // 亭基外再留 0.6 米平地
  return (x, z) => {
    let h = H(x, z);
    // 亭基平地：方块，外面按高差放坡（不陡于 1:2.5，原地形高的那边是坡上，削出一块缓坡，不切陡坎）
    const d = Math.hypot(Math.max(0, Math.abs(x - P.x) - hw), Math.max(0, Math.abs(z - (P.z + 0.8)) - (hw + 0.8)));
    const bl = Math.max(3, 2.5 * Math.abs(h - FXQ.platY));
    h = d >= bl ? h : FXQ.platY + (h - FXQ.platY) * THREE.MathUtils.smoothstep(d, 0, bl);
    // 小池：椭圆里挖到水下 0.45，池边垫到水面上 0.12、再缓坡接回
    const e = Math.hypot((x - Q.x) / Q.rx, (z - Q.z) / Q.rz);
    if (e < 1) h = Math.min(h, Q.water - 0.45 + 0.35 * THREE.MathUtils.smoothstep(e, 0.6, 1));
    else { const t = (e - 1) * Math.min(Q.rx, Q.rz); h = Math.max(h, Q.water + 0.12 - Math.max(0, t - 0.8) / 2); } // 池边平 0.8 米，再按 1:2 接回原地形（1:3 会一直漫到北岸小径上，把路盖住）
    return h;
  };
}

function steleTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 160; c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5b5850'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '30,30,28' : '140,136,126'},${0.05 + Math.random() * 0.1})`; g.fillRect(Math.random() * 160, Math.random() * 512, 2 + Math.random() * 6, 2 + Math.random() * 4); }
  g.fillStyle = '#d9d2bf'; g.font = 'bold 50px "Kaiti SC", "STKaiti", "KaiTi", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const ch = [...text], step = 440 / ch.length;
  ch.forEach((t, i) => g.fillText(t, 80, 40 + step * (i + 0.5)));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
/** 格子栏板（回纹）：透明处镂空 */
function latticeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d')!; g.clearRect(0, 0, 128, 128);
  g.strokeStyle = '#ffffff'; g.lineWidth = 7;
  g.strokeRect(4, 4, 120, 120); g.strokeRect(30, 30, 68, 68); g.strokeRect(50, 50, 28, 28);
  for (const [a, b, cc, d] of [[4, 64, 30, 64], [98, 64, 124, 64], [64, 4, 64, 30], [64, 98, 64, 124]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(cc, d); g.stroke(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

export function createFengxiaoqing(groundAt: (x: number, z: number) => number): THREE.Group {
  const P = FXQ.pav, a = P.span / 2, grp = new THREE.Group(); grp.name = '冯小青墓';
  // 亭：方亭，柱高 2.5，出檐 0.85，屋面高 1.7，台基 0.25（照片里亭基比池面高一点）
  const wallTex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/stone/wall.jpg`); wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping; wallTex.colorSpace = THREE.SRGBColorSpace;
  const pav = createStelePavilion({ sides: 4, span: P.span, columnHeight: 2.5, overhang: 0.85, roofHeight: 1.7, baseHeight: 0.25, steps: false, content: 'none' }, FXQ.platY - 0.6, FXQ.platY, { stone: wallTex }); // 台基用条石贴图（同苏小小墓亭），不发白
  pav.position.set(P.x, 0, P.z); pav.name = '冯小青墓亭'; grp.add(pav);
  const top = FXQ.platY + 0.25, local = new THREE.Group(); local.position.set(P.x, 0, P.z); grp.add(local);
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#8a867c', roughness: 0.95, userData: { envScale: 0.25 } });
  // 墓碑：亭心略往后，碑面朝北（−z）
  {
    const tex = steleTexture(FXQ.stele), side = new THREE.MeshStandardMaterial({ color: '#5b5850', roughness: 0.9, userData: { envScale: 0.25 } });
    const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, userData: { envScale: 0.25 } });
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.45, 0.16), [side, side, side, side, side, face]); // −z 面是碑文
    s.position.set(0, top + 0.3 + 0.725, 0.35); local.add(s);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.45), stoneMat); seat.position.set(0, top + 0.15, 0.35); local.add(seat); // 碑座
  }
  // 后墙：后面两柱之间一道粉墙，高 2.1（照片里碑后白墙）
  {
    const w = new THREE.Mesh(new THREE.BoxGeometry(2 * a - 0.2, 2.1, 0.18), new THREE.MeshStandardMaterial({ color: '#d6d1c4', roughness: 0.95, userData: { envScale: 0.3 } }));
    w.position.set(0, top + 1.05, a - 0.02); local.add(w);
  }
  // 前面两柱之间：两扇矮格子栏板，中间留 0.9 米口；两侧面也各一扇
  {
    const lat = latticeTexture(); lat.wrapS = THREE.RepeatWrapping;
    const m = new THREE.MeshStandardMaterial({ map: lat, alphaTest: 0.5, color: '#8b5a3c', roughness: 0.85, side: THREE.DoubleSide, userData: { envScale: 0.2 } });
    const frame = new THREE.MeshStandardMaterial({ color: '#6e452e', roughness: 0.85, userData: { envScale: 0.2 } });
    const panel = (w: number, x: number, z: number, rotY: number) => {
      const g = new THREE.Group();
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.75), m); (p.material as THREE.MeshStandardMaterial).map!.repeat.set(Math.max(1, Math.round(w / 0.6)), 1); p.position.y = top + 0.5; g.add(p);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, 0.09), frame); rail.position.y = top + 0.9; g.add(rail);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, 0.09), frame); sill.position.y = top + 0.1; g.add(sill);
      g.position.set(x, 0, z); g.rotation.y = rotY; local.add(g);
    };
    const gap = 0.45, fw = a - gap - 0.12;
    panel(fw, -(gap + fw / 2), -a, 0); panel(fw, gap + fw / 2, -a, 0);
    for (const sx of [-1, 1]) panel(2 * a - 0.24, sx * a, 0, Math.PI / 2);
  }
  // 对联：两根前柱朝外一面各挂一条（字照片里看不清，留素面）[推测]
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.6, 0.03), new THREE.MeshStandardMaterial({ color: '#3a3028', roughness: 0.8, userData: { envScale: 0.2 } }));
    b.position.set(sx * a, top + 1.45, -a - 0.14); local.add(b);
  }
  // 亭后坟包 [推测]：石砌一圈矮墓圈，上面土冢长草
  {
    const M = FXQ.mound, z = M.dz, y = groundAt(P.x, P.z + z);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(M.r + 0.1, M.r + 0.15, 0.45, 32), stoneMat); ring.position.set(0, y + 0.15, z); local.add(ring);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(M.r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1), new THREE.MeshStandardMaterial({ color: '#6f7a4c', roughness: 1, userData: { envScale: 0.2 } }));
    dome.position.set(0, y + 0.37, z); local.add(dome);
  }
  // 小池：水面（静水）由调用方放；这里放睡莲叶
  {
    const Q = FXQ.pond, pads: THREE.BufferGeometry[] = [];
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 26; i++) {
      const t = r() * Math.PI * 2, rr = Math.sqrt(r()) * 0.85, x = Q.x + Math.cos(t) * rr * Q.rx, z = Q.z + Math.sin(t) * rr * Q.rz;
      if (z > Q.z + 0.2 && r() < 0.5) continue; // 靠亭这边少一点
      const R = 0.18 + r() * 0.16, g = new THREE.CircleGeometry(R, 14, 0.3, Math.PI * 2 - 0.5).rotateX(-Math.PI / 2).rotateY(r() * 6.28);
      pads.push(g.translate(x, Q.water + 0.012, z));
    }
    const m = new THREE.Mesh(mergeGeometries(pads), new THREE.MeshStandardMaterial({ color: '#4f6b3a', roughness: 0.7, side: THREE.DoubleSide, userData: { envScale: 0.25 } }));
    m.name = '睡莲叶'; grp.add(m);
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

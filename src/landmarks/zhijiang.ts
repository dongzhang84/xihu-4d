import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCollegeHall } from '../generators/collegeHall';
import { createArcadeVilla } from '../generators/arcadeVilla';
import { buildSpeciesTree, speciesLeafTexture, SPECIES } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';

/**
 * 之江大学（Hangchow Christian College，约 1915）设计稿 2（2026-12-05）。景点卡 docs/research/之江大学.md。
 * 1915 年在的：慎思堂、东斋、西斋（1911）、坡上住宅（1911 起）、费城观象台（1913，1937 毁）；都克堂 1919、白房绿房 1920 还没有。
 * 位置、长宽：今天卫星图（楼都还在）；布局对 1911 校园规划图。
 * 设计稿 3（用户："这三栋楼是不是在一个平面上？"——查证是；DEM 慎思堂一带虚高，用户同意压低）：三栋楼和操场同一个平台，慎思堂高 1.5 米；见 zhijiangGround。
 * 设计稿 2（用户给的江上照片、慎思堂全体合影、Gamble 1919 照片；方案用户定："斜面，四坡顶，补到五六栋"）：
 * - 三栋学堂楼各坐在一块平台地上（台面 = 一层地面下台基高），低边长草的土坡收回原地形，靠山一边接原地形——不挖山；门口四五级台阶。
 * - 慎思堂前空地：光土，做成一个平整的斜面（拟合原地形的平面、整体抬到原地形上面，只填不挖），和慎思堂平台之间草坡 + 一段台阶，台阶脚一对石狮。
 * - 坡上住宅六栋：一层地面放在门前地面上约 1 米，几级台阶；靠山一边墙埋进坡里（地形不动）。
 * - 山上 1919 年基本是光的：只在楼边零星几棵小树。
 */
type HallSpec = { name: string; c: [number, number]; rot: number; w: number; d: number; storeys: 2 | 3; floorH: number; plinth: number; centerW: number; centerProj: number };
type HouseSpec = { name: string; c: [number, number]; rot: number; w: number; d: number; color: string; arches: number; tile?: 'red' };
export const ZJ = {
  halls: [
    { name: '慎思堂', c: [-2502, 7282], rot: 0.693, w: 44, d: 13.5, storeys: 3, floorH: 4.0, plinth: 0.75, centerW: 10, centerProj: 1.4 }, // 三层，四坡顶、门楼弧形山花，成对四柱、阳台（1912–28 合影）
    { name: '东斋', c: [-2410, 7270], rot: 0.807, w: 38, d: 13, storeys: 3, floorH: 3.7, plinth: 0.5, centerW: 7, centerProj: 0.9 },
    { name: '西斋', c: [-2514, 7396], rot: 0.693, w: 42, d: 12.5, storeys: 3, floorH: 3.7, plinth: 0.5, centerW: 7, centerProj: 0.9 },
  ] as HallSpec[],
  houses: [
    { name: '上红房', c: [-2600, 7213], rot: 0.7, w: 14, d: 12, color: '#9a5a44', arches: 4, tile: 'red' },
    { name: '下红房', c: [-2628, 7266], rot: 0.7, w: 12, d: 10, color: '#a0604a', arches: 3, tile: 'red' },
    { name: '灰房', c: [-2560, 7228], rot: 0.7, w: 14, d: 11, color: '#8f8b84', arches: 3, tile: 'red' },
    // 1911 规划图上还有的（江上照片坡上五六栋）：位置照图上相对关系 [推测]
    { name: 'Sy. Pres. 住宅', c: [-2665, 7172], rot: 0.7, w: 12, d: 10, color: '#a2614b', arches: 3, tile: 'red' },
    { name: 'Rochester 住宅', c: [-2633, 7190], rot: 0.7, w: 12, d: 10, color: '#9c5c46', arches: 3, tile: 'red' },
    { name: '中方教授宿舍', c: [-2660, 7292], rot: 0.7, w: 16, d: 9, color: '#d6d0c2', arches: 0 }, // 1915；1918 照片是中式屋顶的两层小楼 → 白墙小青瓦
  ] as HouseSpec[],
  observatory: { c: [-2690, 7135] as [number, number] }, // 1911 图最西北角 [推测：具体位置、形制]
  field: { c: [-2470.6, 7319.7] as [number, number], rot: 0.693, size: 50 }, // 慎思堂前操场（1911 图 campus）
  /** 校园平台（操场局部坐标：u 沿慎思堂长边，v 朝江）：三栋楼和操场同一个平面，高 T（今天地形里草坪、东斋、西斋一带 35–39 米；慎思堂那里 53 米是树冠没扣干净，用户同意压低，12-05） */
  terrace: { T: 37.5, u0: -108, u1: 102, v0: -57, v1: 48 },
};

/**
 * 门前台阶（2026-12-05 用户："你所有的楼梯都做的很差……有悬浮的、有和建筑有空挡的"）：
 * 从墙面（台基外皮）起先做 1.2 米平台、紧贴台基不留缝；再往外一级一级往下（踏步高 0.16、宽 0.34），
 * 每一级量脚下地面，踏步顶落到地面上就停；每一级都实心砌到脚下最低地面以下 0.4 米，不悬空。
 * (x0, z0) 墙面上门的中点，(dx, dz) 往外方向，(ax, az) 沿墙方向，topY 平台顶（比室内地面低 6 厘米，不和台基顶同平面）。
 */
export function stairsDown(H: (x: number, z: number) => number, x0: number, z0: number, dx: number, dz: number, ax: number, az: number, topY: number, width: number, mat: THREE.Material, name: string): THREE.Mesh {
  const gs: THREE.BufferGeometry[] = [], ang = Math.atan2(dx, dz);
  const lowest = (s0: number, s1: number) => { let lo = Infinity; for (const s of [s0, (s0 + s1) / 2, s1]) for (const a of [-width / 2, 0, width / 2]) lo = Math.min(lo, H(x0 + dx * s + ax * a, z0 + dz * s + az * a)); return lo; };
  const highest = (s0: number, s1: number) => { let hi = -Infinity; for (const s of [s0, (s0 + s1) / 2, s1]) for (const a of [-width / 2, 0, width / 2]) hi = Math.max(hi, H(x0 + dx * s + ax * a, z0 + dz * s + az * a)); return hi; };
  const block = (s0: number, s1: number, top: number) => { const bot = lowest(s0, s1) - 0.4, sm = (s0 + s1) / 2; gs.push(new THREE.BoxGeometry(width, top - bot, s1 - s0).translate(0, (top + bot) / 2, 0).rotateY(ang).translate(x0 + dx * sm, 0, z0 + dz * sm)); };
  block(-0.05, 1.2, topY); // 平台：往台基里伸 5 厘米
  let s = 1.2, top = topY;
  for (let k = 0; k < 300; k++) {
    const next = top - 0.16;
    if (next <= highest(s, s + 0.34) + 0.02) break; // 这一级已经落到地面：停
    block(s, s + 0.34, next); s += 0.34; top = next; // 相邻踏步前后面贴着、不重叠（重叠的话两侧面同平面）
  }
  const m = new THREE.Mesh(mergeGeometries(gs), mat); m.name = name; m.castShadow = true; m.receiveShadow = true; return m;
}

const dirs = (rot: number) => ({ ux: Math.cos(rot), uz: -Math.sin(rot), nx: Math.sin(rot), nz: Math.cos(rot) }); // 局部 x（长边）、局部 +z（正面）在世界里的方向

/**
 * 校园地形修正（2026-12-05 用户同意："开始吧"）：DEM 在慎思堂一带比草坪高十几米（大香樟树冠没扣干净），三栋楼本来在一个平面上。
 * 平台矩形里高于平台的地形压到平台高；矩形外 R 米内由近到远接回原地形（先快后慢：背后紧接着就是山坡）；只往下压，不往上垫。
 * 设计页的地形网格、楼、台阶都用修正后的这个高度。
 */
export function zhijiangGround(H: (x: number, z: number) => number, opt: { noStep?: boolean } = {}): (x: number, z: number) => number {
  // 设计稿 4（用户："两侧不要这么突兀，要缓缓地渐变到山体地势"）：平台不再另铺网格加土坡，直接是地形——
  // 平台矩形里是平的 T；外面 R 米内按 smoothstep 接回原地形（高的压下来、低的垫上去，两头都没有折角）。
  // 慎思堂台地高 1.5 米：两侧和背后 8 米 smoothstep 收回；正面一道草坡（坡度和台阶差不多，台阶嵌在坡上）。
  const TR = ZJ.terrace, F = ZJ.field, f = dirs(F.rot), R = 42;
  const S0 = ZJ.halls[0], sd = dirs(S0.rot), su0 = -S0.w / 2 - 4, su1 = S0.w / 2 + 4, sv0 = -S0.d / 2 - 6, sv1 = S0.d / 2 + S0.centerProj + 5, STEP = 1.5;
  const ss = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
  return (x, z) => {
    const h = H(x, z);
    const dx = x - F.c[0], dz = z - F.c[1], u = dx * f.ux + dz * f.uz, v = dx * f.nx + dz * f.nz;
    const d = Math.hypot(Math.max(TR.u0 - u, 0, u - TR.u1), Math.max(TR.v0 - v, 0, v - TR.v1));
    // 高于平台：压下来，R 米内 smoothstep 接回（原来低处也按 R 米 smoothstep 往上垫，主地图 12.5 米格子在江岸陡坡上鼓出一个尖土堆，12-06）
    // 低于平台：1 : 2.2 缓坡往下收（起步 12 米平滑，用户要两侧缓缓过渡），碰到原地形就停；原地形低于 6 米的江岸坡上不垫、6–16 米之间渐变——缓坡垫土在主地图上一路铺进钱塘江、盖住江岸带（12-06）
    let y = h > TR.T ? (d >= R ? h : TR.T + (h - TR.T) * ss(d / R)) : h + Math.max(0, TR.T - 0.45 * d * ss(d / 12) - h) * ss((h - 6) / 10);
    if (!opt.noStep) {
      const ex = x - S0.c[0], ez = z - S0.c[1], a = ex * sd.ux + ez * sd.uz, bb = ex * sd.nx + ez * sd.nz;
      const side = Math.hypot(Math.max(su0 - a, 0, a - su1), Math.max(sv0 - bb, 0));
      const front = Math.max(0, bb - sv1);
      const k = Math.max(0, 1 - ss(side / 8)) * Math.max(0, 1 - front * 0.45 / STEP); // 正面按 0.45 坡度（≈ 台阶 0.16 / 0.34）
      if (k > 0) y = Math.max(y, TR.T + STEP * k);
    }
    return y;
  };
}

export function createZhijiang(H: (x: number, z: number) => number, opt: { groundMat?: THREE.Material; prepGround?: (g: THREE.BufferGeometry) => void; baseGround?: (x: number, z: number) => number; foundation?: boolean } = {}): THREE.Group {
  const FD = !!opt.foundation; // 主地图打地基：平台（地形）、操场、石台基、台阶；不放楼、石狮、树
  const grp = new THREE.Group(); grp.name = '之江大学';
  const stoneM = new THREE.MeshStandardMaterial({ color: '#8a8378', roughness: 0.95, userData: { envScale: 0.3 } });
  const range = (cx: number, cz: number, rot: number, u0: number, u1: number, v0: number, v1: number) => { const { ux, uz, nx, nz } = dirs(rot); let lo = Infinity, hi = -Infinity; for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) { const u = u0 + (u1 - u0) * a / 4, v = v0 + (v1 - v0) * b / 4, h = H(cx + ux * u + nx * v, cz + uz * u + nz * v); lo = Math.min(lo, h); hi = Math.max(hi, h); } return { lo, hi }; };
  // H 已经是 zhijiangGround 修正过的地面（平台、慎思堂台地都在里面）；Hb 是不带慎思堂台地的（台地前沿台阶往下走用）
  const TR = ZJ.terrace, T = TR.T, F = ZJ.field, STEP = 1.5;
  const Hb = opt.baseGround ?? H;
  const surf = (x: number, z: number) => H(x, z);
  // 操场（用户："操场可以画的漂亮一点吗"；"操场做出泥土的质感来"）：
  // 底层 = 泥土照片贴图 + 凹凸贴图（textures/ground/path*），四边渐隐进草地；上层（高 5 厘米）= 一圈颜色深一点的煤渣跑道、淡白灰线、零星草丛，其余透明露出泥土。
  // 跑道形制 [推测：1910 年代教会大学常见的椭圆跑道]
  {
    const L = 92, Wd = 56, cv = 3, { ux, uz, nx, nz } = dirs(F.rot), cw = 1024, chh = Math.round(1024 * Wd / L), px = cw / L;
    const canvas = (draw: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = cw; c.height = chh; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t; };
    const fade = (g: CanvasRenderingContext2D) => { // 四边渐隐（destination-in）
      g.globalCompositeOperation = 'destination-in';
      for (const [w, h, ax] of [[cw, 0, 0.05], [0, chh, 0.08]] as const) { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(ax, 'rgba(0,0,0,1)'); gr.addColorStop(1 - ax, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, cw, chh); }
      g.globalCompositeOperation = 'source-over';
    };
    const stadium = (g: CanvasRenderingContext2D, inset: number, fresh = true) => { const r = (Wd - 8) / 2 * px - inset, sl = (L - Wd) * px, x0 = cw / 2 - sl / 2, x1 = cw / 2 + sl / 2, y = chh / 2; if (fresh) g.beginPath(); g.moveTo(x0, y - r); g.lineTo(x1, y - r); g.arc(x1, y, r, -Math.PI / 2, Math.PI / 2); g.lineTo(x0, y + r); g.arc(x0, y, r, Math.PI / 2, Math.PI * 1.5); g.closePath(); };
    let sd = 7; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const place = (geo: THREE.BufferGeometry, y: number) => geo.rotateX(-Math.PI / 2).rotateY(F.rot).translate(F.c[0] + nx * cv, y, F.c[1] + nz * cv);
    void ux; void uz;
    // 底层：泥土
    const tl = new THREE.TextureLoader(), rep = (t: THREE.Texture, srgb: boolean) => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(L / 5, Wd / 5); t.anisotropy = 8; return t; };
    const dirt = rep(tl.load(`${import.meta.env.BASE_URL}textures/ground/path.jpg`), true), dirtN = rep(tl.load(`${import.meta.env.BASE_URL}textures/ground/path_nor.jpg`), false);
    const mask = canvas((g) => { // alphaMap 读绿色通道：渐隐画进颜色（乘黑边），不是透明度
      g.fillStyle = '#fff'; g.fillRect(0, 0, cw, chh);
      for (let k = 0; k < 40; k++) { const x = rr() * cw, y = rr() * chh, r = (3 + rr() * 8) * px, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); } // 中间零星几块薄处透出草
      g.globalCompositeOperation = 'multiply';
      for (const [w, h, ax] of [[cw, 0, 0.07], [0, chh, 0.11]] as const) { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#000'); gr.addColorStop(ax, '#fff'); gr.addColorStop(1 - ax, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, cw, chh); }
      g.globalCompositeOperation = 'source-over';
    });
    const base = new THREE.Mesh(place(new THREE.PlaneGeometry(L, Wd), T + 0.06), new THREE.MeshStandardMaterial({ map: dirt, normalMap: dirtN, normalScale: new THREE.Vector2(1.1, 1.1), color: '#e6cc98', alphaMap: mask, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
    base.name = '操场泥土'; base.receiveShadow = true; base.renderOrder = 1; grp.add(base);
    // 上层：跑道、白灰线、草丛
    const over = canvas((g) => {
      g.clearRect(0, 0, cw, chh);
      g.save(); stadium(g, 0); stadium(g, 4.2 * px, false); g.clip('evenodd'); // 只画跑道那一圈（外圈、内圈同一条路径）
      g.fillStyle = 'rgba(78,70,62,0.42)'; g.fillRect(0, 0, cw, chh); // 煤渣底色
      for (let k = 0; k < 14000; k++) { const t = rr(); g.fillStyle = `rgba(${55 + t * 35},${48 + t * 30},${42 + t * 25},${0.25 + rr() * 0.3})`; g.fillRect(rr() * cw, rr() * chh, 1 + rr() * 2.5, 1 + rr() * 2.5); } // 煤渣
      g.restore();
      g.strokeStyle = 'rgba(228,222,206,0.5)'; g.lineWidth = 2.2; for (const ins of [0.15, 2.1, 4.05]) { stadium(g, ins * px); g.stroke(); }
      for (let k = 0; k < 900; k++) { const x = rr() * cw, y = rr() * chh; g.fillStyle = `rgba(${70 + rr() * 40},${95 + rr() * 45},${40 + rr() * 25},${0.35 + rr() * 0.3})`; for (let j = 0; j < 5; j++) g.fillRect(x + (rr() - 0.5) * 6, y + (rr() - 0.5) * 6, 1.2, 2.5); } // 零星草丛
      fade(g);
    });
    over.colorSpace = THREE.SRGBColorSpace; over.premultiplyAlpha = true;
    const top = new THREE.Mesh(place(new THREE.PlaneGeometry(L, Wd), T + 0.11), new THREE.MeshStandardMaterial({ map: over, transparent: true, premultipliedAlpha: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3 }));
    top.name = '操场跑道'; top.receiveShadow = true; top.renderOrder = 2; grp.add(top);
  }
  // ---- 学堂楼：东斋、西斋直接坐平台上；慎思堂坐台地上 ----
  ZJ.halls.forEach((s) => {
    const [cx, cz] = s.c, main = s.name === '慎思堂', ground = main ? T + STEP : T, floorY = ground + s.plinth;
    const g = createCollegeHall({ w: s.w, d: s.d, storeys: s.storeys, floorH: s.floorH, plinth: s.plinth, base: floorY - s.plinth - Math.min(ground, range(cx, cz, s.rot, -s.w / 2, s.w / 2, -s.d / 2, s.d / 2).lo) + 1.0, centerW: s.centerW, centerProj: s.centerProj, name: s.name, podiumOnly: FD,
      ...(main ? { columns: 4 as const, columnColor: '#e9e5dc', pediment: 'arch' as const, archWin2: true, balcony: true } : { pediment: 'gable' as const, chimney: true }) });
    g.position.set(cx, floorY, cz); g.rotation.y = s.rot; grp.add(g);
    const { ux, uz, nx, nz } = dirs(s.rot), dz = g.userData.door.z as number;
    const door = stairsDown((x, z) => surf(x, z), cx + nx * dz, cz + nz * dz, nx, nz, ux, uz, floorY - 0.06, g.userData.door.width + (main ? 1.4 : 0), stoneM, `${s.name}门前台阶`);
    grp.add(door);
    if (main) {
      if (!FD) {
      // 门前台阶两边一对石狮（Gamble 1919 慎思堂门口）
      const lionM = new THREE.MeshStandardMaterial({ color: '#77736a', roughness: 0.95, userData: { envScale: 0.3 } }), bb = new THREE.Box3().setFromObject(door);
      const dFoot = Math.max(...[0, 1].map((k) => ((k ? bb.max : bb.min).x - cx) * nx + ((k ? bb.max : bb.min).z - cz) * nz)), off = g.userData.door.width / 2 + 1.6;
      for (const sx of [-1, 1]) { const d0 = dFoot - 0.8, x = cx + nx * d0 + ux * sx * off, z = cz + nz * d0 + uz * sx * off, y = surf(x, z);
        const l = new THREE.Group(); l.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 1.3).translate(0, 0.3, 0), lionM), new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10).scale(1, 1.25, 1).translate(0, 1.0, 0.12), lionM), new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8).translate(0, 1.4, 0.4), lionM));
        l.position.set(x, y - 0.05, z); l.rotation.y = s.rot; l.name = '石狮'; l.traverse((q) => { if (q instanceof THREE.Mesh) q.castShadow = true; }); grp.add(l); }
      }
      // 台地前沿正对大门：嵌在草坡里一段台阶，上接台地、下接操场（地面不算台地自己）
      const e = s.d / 2 + s.centerProj + 5;
      grp.add(stairsDown(Hb, cx + nx * e, cz + nz * e, nx, nz, ux, uz, T + STEP - 0.06, 5, stoneM, '慎思堂台地下操场台阶'));
    }
  });
  // ---- 坡上住宅：一层地面在门前地面上约 1 米，几级台阶；靠山一边墙埋进坡里 ----
  for (const h of ZJ.houses) {
    const [cx, cz] = h.c, { ux, uz, nx, nz } = dirs(h.rot), fx = cx + nx * (h.d / 2 + 1.5), fz = cz + nz * (h.d / 2 + 1.5);
    const r = range(cx, cz, h.rot, -h.w / 2 - 0.5, h.w / 2 + 0.5, -h.d / 2 - 0.5, h.d / 2 + 0.5), floorY = H(fx, fz) + 1.0;
    const PLh = Math.max(0.6, floorY - r.lo + 0.3);
    const v = FD ? (() => { // 打地基：同 arcadeVilla 的条石台基（W+0.8 × D+0.8，往下埋 1.5）
      const gq = new THREE.Group(); gq.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.8, PLh + 1.5, h.d + 0.8).translate(0, -(PLh + 1.5) / 2, 0), stoneM), { name: '台基', castShadow: true, receiveShadow: true }));
      gq.userData.door = { z: h.d / 2 + 0.4, width: h.arches > 0 ? Math.min(3.2, (h.w - 0.9 * (h.arches + 1)) / h.arches + 0.6) : 2.4 }; return gq; })()
      : createArcadeVilla({ width: h.w, depth: h.d, storey1: 3.6, storey2: 3.4, arches: h.arches, loggia: 2.4, plinth: PLh, wallColor: h.color, roofTile: h.tile, steps: false, aged: 0.25, agedSeed: h.w * 7 });
    v.position.set(cx, floorY, cz); v.rotation.y = h.rot; v.name = h.name; grp.add(v);
    const dz = v.userData.door.z as number; grp.add(stairsDown(H, cx + nx * dz, cz + nz * dz, nx, nz, ux, uz, floorY - 0.06, v.userData.door.width, stoneM, `${h.name}门前台阶`));
  }
  // ---- 费城观象台（1913，1937 毁）：石砌圆台、圆楼、金属圆顶 [推测]；台基高出门前地面约 1 米，靠山一边埋进坡里 ----
  {
    const [cx, cz] = ZJ.observatory.c, r = range(cx, cz, 0, -4.5, 4.5, -4.5, 4.5), y = H(cx, cz + 6) + 1.0;
    const o = new THREE.Group(); o.name = '费城观象台';
    const brick = new THREE.MeshStandardMaterial({ color: '#a2604a', roughness: 0.9 }), dome = new THREE.MeshStandardMaterial({ color: '#8d9496', roughness: 0.4, metalness: 0.6, userData: { envScale: 0.6 } });
    o.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(9, y - r.lo + 0.6, 9).translate(0, -(y - r.lo + 0.6) / 2, 0), stoneM), { name: '台' }));
    if (!FD) {
    o.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 6.5, 24).translate(0, 3.2, 0), brick), { name: '圆楼' }));
    o.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.3, 24).translate(0, 6.55, 0), stoneM), { name: '檐' }));
    o.add(Object.assign(new THREE.Mesh(new THREE.SphereGeometry(2.7, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 6.75, 0), dome), { name: '圆顶' }));
    }
    o.position.set(cx, y, cz); o.traverse((q) => { if (q instanceof THREE.Mesh) { q.castShadow = q.receiveShadow = true; } }); grp.add(o);
    grp.add(stairsDown(H, cx, cz + 4.5, 0, 1, 1, 0, y - 0.06, 2.4, stoneM, '观象台台阶'));
  }
  if (!FD) // 打地基阶段不种树
  // ---- 树：1919 年山上基本是光的，树在楼边（慎思堂前没有：合影楼前空地，浙大文章说的两棵大香樟 1915 年照片里看不到）；
  //      其余楼边、住宅边四成是 10–15 米的中大树、六成 5–8 米小树（用户："树为什么都这么小？某些树能大一点吗"）----
  {
    const bark = barkMaterial(), kinds = ['camphor', 'sweetgum', 'kuzhu'] as const, mats = new Map<string, THREE.Material>();
    const mat = (k: typeof kinds[number]) => { if (!mats.has(k)) mats.set(k, createLeafMaterial(SPECIES[k].tint, speciesLeafTexture(k))); return mats.get(k)!; };
    const plant = (kind: typeof kinds[number], seed: number, x: number, z: number, h: number, detail: 'high' | 'low', name: string) => {
      const { trunk, leaves } = buildSpeciesTree(kind, seed, { height: h, detail });
      const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mat(kind))); t.position.set(x, surf(x, z) - 0.2, z); t.rotation.y = seed * 0.7; t.name = name;
      t.traverse((q) => { if (q instanceof THREE.Mesh) q.castShadow = true; }); grp.add(t);
    };
    // 慎思堂前不种大树（用户 12-06："事实上没有这两颗树，去掉"，全体合影楼前是空地）
    let sd = 41; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const anchors = [...ZJ.halls.map((h) => ({ c: h.c, rr: h.w / 2 + 8 })), ...ZJ.houses.map((h) => ({ c: h.c, rr: h.w / 2 + 6 }))];
    const fieldBox = (x: number, z: number) => { const f = dirs(F.rot), dx = x - F.c[0], dz = z - F.c[1], u = dx * f.ux + dz * f.uz, v = dx * f.nx + dz * f.nz; return Math.abs(u) < 50 && v > -30 && v < 36; };
    const blocked = (x: number, z: number) => [...ZJ.halls.map((h) => ({ c: h.c, rr: h.w / 2 + 5 })), ...ZJ.houses.map((h) => ({ c: h.c, rr: h.w / 2 + 3 })), { c: ZJ.observatory.c, rr: 7 }].some((b) => Math.hypot(x - b.c[0], z - b.c[1]) < b.rr) || fieldBox(x, z) || H(x, z) < 3;
    let k = 0;
    for (let tries = 0; tries < 800 && k < 40; tries++) {
      const an = anchors[Math.floor(r() * anchors.length)], a = r() * Math.PI * 2, d = an.rr + r() * 12, x = an.c[0] + Math.cos(a) * d, z = an.c[1] + Math.sin(a) * d; if (blocked(x, z)) continue;
      const big = r() < 0.4, kind = kinds[Math.floor(r() * kinds.length)];
      plant(kind, 5100 + k * 13, x, z, big ? 10 + r() * 5 : 5 + r() * 3, big ? 'high' : 'low', `树·${kind}`); k++;
    }
  }
  return grp;
}

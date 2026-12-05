import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGardenWall, agedWallTexture, wallUV, gableCap } from '../generators/gardenWall';
import { createStelePavilion, DEFAULT_PAVILION, tileTexture } from '../generators/pavilion';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { stoneSlabTexture, meterUV, stairsGeo } from './siteKit';
import { xilingStone, rubbleWall } from './xiling';
import { statueGeo } from './yuewangTomb';

/**
 * 于谦墓（约 1915）设计稿 1（2026-12-04）。用户："按照1915年的来……用老照片建模。不要并入3D，独立建模。"
 * 依据：二我轩照片（Bristol HPC Ar01-022，约 1908–1910，在墓道上往西看）和于学勤 1922 年记述，见 docs/research/于谦墓.md。
 * 从东往西：窄条石小路 → 翁仲、石马（照片外，1922 年记述）[推测] → 草里两行蹲坐的石兽 → 一对方石柱 →
 * 白粉墙正中三拱门墓门（中间高、两层屋顶、匾）→ 墙里左右两座碑亭、中间石阶上墓台 → 墓台上七座坟（于谦居中）、碑、供桌、香炉，后面马蹄形墓圈。
 * 本地坐标：s 沿墓道朝前（往东略偏北，OSM 墓前小路的方向），t 横向（朝南略偏东）；原点 = OSM 于谦墓 node 13763705593。
 * 地面：墓园整成平地、四周缓坡接回原地形（设计稿 2，用户要求）；墓台比平地高 0.9，毛石台帮、条石压顶。尺寸都按照片比例 [推测]。
 */
type HFn = (x: number, z: number) => number;
export const YQ_O = { x: -1975, z: 3203 };
export const YQ_ROT = Math.atan2(0.479, 0.877); // 本地 +s → 世界 (cos, −sin)，+t → (sin, cos)
const C = Math.cos(YQ_ROT), S = Math.sin(YQ_ROT);
export const yqWorld = (s: number, t: number): [number, number] => [YQ_O.x + C * s + S * t, YQ_O.z - S * s + C * t];
export const yqLocal = (x: number, z: number): [number, number] => { const dx = x - YQ_O.x, dz = z - YQ_O.z; return [C * dx - S * dz, S * dx + C * dz]; };

/** 墓台范围（本地）：七座坟一排、前面碑和供桌、后面墓圈 */
export const YQ_TERRACE = { s0: -13, s1: 4, t0: -10, t1: 10 };
/**
 * 墓园平地（设计稿 2，用户："我不记得于谦墓在斜坡上？你能不能把地面整的平台一点，当然要smooth链接到外面的地势，而不是一个垂直突兀的挖山"）。
 * 墓园一块（围墙以内再外放 3 米）整成水平地面，高 = 墓点原地面 − 0.9（墓台再高出 0.9，台顶就是原来墓点的地面）。
 * 平地以外用缓坡接回原地形：往山上（后面）、两侧过渡 18 米，往墓道（前面、下坡）过渡 30 米，权重 smoothstep，没有陡坎。
 */
export const YQ_GATE_S = 14; // 墓门位置（本地 s）
const PLAT = { s0: -20, s1: YQ_GATE_S + 1.5, t: 23 };
export function yqPlatformLevel(H: HFn): number { return Math.round((H(...yqWorld(0, 0)) - 0.9) * 100) / 100; }
/** 墓台台面 = 平地 + 0.9 */
export function yqTerraceLevel(H: HFn): number { return yqPlatformLevel(H) + 0.9; }
/** 地面：墓园平地 + 四周缓坡（墓台本身是砌的，不算地面） */
export function yuqianGround(H: HFn): HFn {
  const Lp = yqPlatformLevel(H);
  return (x, z) => {
    const [s, t] = yqLocal(x, z), h = H(x, z);
    const ds = s > PLAT.s1 ? (s - PLAT.s1) / 30 : s < PLAT.s0 ? (PLAT.s0 - s) / 18 : 0, dt = Math.max(0, Math.abs(t) - PLAT.t) / 18;
    const d = Math.hypot(ds, dt); if (d >= 1) return h;
    const w = 1 - d * d * (3 - 2 * d);
    return h + w * (Lp - h);
  };
}

/** 碑文：一列竖写，灰黑石面、浅色阴刻 */
function steleTex(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 1024; const g = c.getContext('2d')!;
  g.fillStyle = '#4a4744'; g.fillRect(0, 0, 128, 1024);
  for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${90 + Math.random() * 60},${90 + Math.random() * 60},${85 + Math.random() * 50},0.1)`; g.fillRect(Math.random() * 128, Math.random() * 1024, 3 + Math.random() * 10, 3 + Math.random() * 10); }
  g.fillStyle = '#c9c3b5'; g.font = '700 46px "Songti SC", "STSong", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const ch = [...text], step = 960 / ch.length; ch.forEach((x, i) => g.fillText(x, 64, 32 + step * (i + 0.5)));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 墓门匾：白底、深色字，从右往左写 */
function plaqueTex(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#e6e1d4'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#3a3632'; g.lineWidth = 8; g.strokeRect(6, 6, 500, 116);
  g.fillStyle = '#2b2825'; g.font = '700 76px "Songti SC", "STSong", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...text].forEach((x, i) => g.fillText(x, 512 - 64 - i * 128, 66));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 墓门：白粉砖砌三拱门（中间高 4.3、两边 3.4），两层两坡瓦顶，中间匾。原点在门底中心，面朝 +s。照片量：通宽约 7.6 米 [推测] */
function tombGate(y0: number): THREE.Group {
  const grp = new THREE.Group(); grp.name = '墓门（三拱门）';
  const D = 0.9, W2 = 3.8, HS = 3.4, HC = 4.3, CW = 1.75;
  const sh = new THREE.Shape();
  sh.moveTo(-W2, 0); sh.lineTo(W2, 0); sh.lineTo(W2, HS); sh.lineTo(CW, HS); sh.lineTo(CW, HC); sh.lineTo(-CW, HC); sh.lineTo(-CW, HS); sh.lineTo(-W2, HS); sh.closePath();
  const arch = (cx: number, hw: number, spring: number) => { const p = new THREE.Path(); p.moveTo(cx - hw, 0); p.lineTo(cx - hw, spring); p.absarc(cx, spring, hw, Math.PI, 0, true); p.lineTo(cx + hw, 0); p.closePath(); return p; };
  sh.holes.push(arch(0, 1.1, 2.3), arch(-2.75, 0.65, 1.6), arch(2.75, 0.65, 1.6));
  const body = new THREE.ExtrudeGeometry(sh, { depth: D, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -D / 2).rotateY(Math.PI / 2).toNonIndexed();
  const white = new THREE.MeshStandardMaterial({ map: agedWallTexture(31, 0.8, 0), color: '#e3ded2', roughness: 0.96 });
  const m = new THREE.Mesh(wallUV(body, 0, HC), white); m.position.y = y0; m.castShadow = m.receiveShadow = true; grp.add(m);
  // 两层瓦顶：中间一段高（脊上两头脊饰），两边低
  const tiles = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const dark = new THREE.MeshStandardMaterial({ color: '#1d1e1f', roughness: 0.92, side: THREE.DoubleSide, userData: { envScale: 0.3, roof: true } });
  const roof = (t0: number, t1: number, y: number, eave: number, rise: number) => {
    const c = gableCap([[0, t0], [0, t1]], [y0 + y, y0 + y], eave, rise, 0.16, 0.16);
    grp.add(new THREE.Mesh(c.roof, tiles), new THREE.Mesh(c.under, dark), new THREE.Mesh(c.ridge, dark));
  };
  roof(-CW - 0.15, CW + 0.15, HC + 0.02, 0.85, 0.6);
  for (const s of [-1, 1]) roof(s * (CW - 0.2), s * (W2 + 0.1), HS + 0.02, 0.7, 0.45);
  for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.3), dark); o.position.set(0, y0 + HC + 0.6 + 0.35, s * (CW - 0.05)); o.rotation.x = s * 0.25; grp.add(o); } // 脊饰（照片里两头翘起）
  // 檐下一道白粉线脚
  for (const [hw, y] of [[CW + 0.06, HC - 0.12], [W2 + 0.06, HS - 0.12]] as const) { const b = new THREE.Mesh(new THREE.BoxGeometry(D + 0.1, 0.1, 2 * hw), white); b.position.y = y0 + y; if (hw > 3) { for (const s of [-1, 1]) { const bb = new THREE.Mesh(new THREE.BoxGeometry(D + 0.1, 0.1, W2 - CW + 0.06), white); bb.position.set(0, y0 + y, s * (CW + (W2 - CW + 0.06) / 2)); grp.add(bb); } } else grp.add(b); }
  // 匾：中间拱顶上方，前后各一块（照片里四个字，"忠孝大節" [推测]）
  const pm = new THREE.MeshStandardMaterial({ map: plaqueTex('忠孝大節'), roughness: 0.9 });
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.62), pm); p.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; p.position.set(s * (D / 2 + 0.015), y0 + 3.78, 0); grp.add(p); }
  return grp;
}

/** 一座坟：三合土圆顶（鼓形墓基 + 扁半球顶），灰白 */
function moundGeo(r: number, h: number): THREE.BufferGeometry {
  const drum = new THREE.CylinderGeometry(r, r * 1.04, h * 0.35, 28, 1, true).translate(0, h * 0.175 - 0.2, 0);
  const dome = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(r, h * 0.65, r).translate(0, h * 0.35 - 0.2, 0);
  return mergeGeometries([drum.toNonIndexed(), dome.toNonIndexed()]);
}

export function createYuqian(H: HFn, G: HFn, label?: (t: string, x: number, y: number, z: number) => void): THREE.Group {
  const root = new THREE.Group(); root.name = '于谦墓（约 1915）';
  const grp = new THREE.Group(); grp.position.set(YQ_O.x, 0, YQ_O.z); grp.rotation.y = YQ_ROT; root.add(grp);
  const g = (s: number, t: number) => G(...yqWorld(s, t)), h = g; // 设计稿 2：都按整过的地面
  const M = xilingStone(), T = YQ_TERRACE, L = yqTerraceLevel(H);
  const weather = stoneSlabTexture(33); weather.repeat.set(0.35, 0.35);
  const stoneMat = new THREE.MeshStandardMaterial({ map: weather, color: '#8e897e', roughness: 1, userData: { envScale: 0.25 } }); // 石像、石柱：灰、做旧（照片里发灰发暗）
  const slab = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(21), color: '#b4afa4', roughness: 0.95, userData: { envScale: 0.3 } });

  // ---- 墓台：四边毛石石磡（外面最低地面下 0.3 砌到台面上 0.15，条石压顶），只垫不挖 ----
  const edge = (sa: number, ta: number, sb: number, tb: number, os: number, ot: number, top: number, ext: number) => {
    let lo = L; const n = Math.ceil(Math.hypot(sb - sa, tb - ta));
    for (let k = 0; k <= n; k++) lo = Math.min(lo, h(sa + ((sb - sa) * k) / n + os, ta + ((tb - ta) * k) / n + ot));
    if (L - lo < 0.05) return;
    const len = Math.hypot(sb - sa, tb - ta) + 2 * ext;
    rubbleWall(grp, M, (sa + sb) / 2 + os / 2, (ta + tb) / 2 + ot / 2, sa === sb ? 1.1 : len, sa === sb ? len : 1.1, top, lo - 0.3, '墓台台帮');
  };
  edge(T.s1, T.t0, T.s1, T.t1, 1, 0, L + 0.15, 1.2); // 前（东）
  edge(T.s0, T.t0, T.s0, T.t1, -1, 0, L + 0.15, 1.2); // 后
  edge(T.s0, T.t0, T.s1, T.t0, 0, -1, L + 0.14, 0.3); // 两侧（伸进前后石磡里，顶面低 1 厘米不叠面）
  edge(T.s0, T.t1, T.s1, T.t1, 0, 1, L + 0.14, 0.3);
  { const pv = new THREE.Mesh(meterUV(new THREE.BoxGeometry(T.s1 - T.s0 + 0.1, 0.08, T.t1 - T.t0 + 0.1), 4), slab); pv.position.set((T.s0 + T.s1) / 2, L + 0.02, 0); pv.receiveShadow = true; pv.name = '墓台石板地'; grp.add(pv); }

  // ---- 马蹄形墓圈：七座坟后面一道弧形毛石矮墙（高出台面 1.1），开口朝前 ----
  {
    const R0 = 8.6, R1 = 9.3, cs = -3.5, a0 = Math.PI * 0.5, a1 = Math.PI * 1.5, sh = new THREE.Shape();
    sh.absarc(0, 0, R1, a0, a1, false); sh.absarc(0, 0, R0, a1, a0, true); sh.closePath();
    const ring = new THREE.ExtrudeGeometry(sh, { depth: 1.25, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2).translate(cs, L, 0); // 形状 (x,y) → (s, −t)，往上挤
    const m = new THREE.Mesh(meterUV(ring.toNonIndexed(), 3), M.rubble); m.castShadow = m.receiveShadow = true; m.name = '马蹄形墓圈'; grp.add(m);
    const cap = new THREE.Shape(); cap.absarc(0, 0, R1 + 0.06, a0, a1, false); cap.absarc(0, 0, R0 - 0.06, a1, a0, true); cap.closePath();
    const cg = new THREE.ExtrudeGeometry(cap, { depth: 0.16, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2).translate(cs, L + 1.25, 0);
    const cm = new THREE.Mesh(meterUV(cg.toNonIndexed(), 2), M.slab); cm.castShadow = true; grp.add(cm);
  }
  // ---- 七座坟一排，于谦居中（大一些）；碑、供桌、香炉、烛台 ----
  {
    const mat = new THREE.MeshStandardMaterial({ map: agedWallTexture(5, 0.7, 0), color: '#cfcbc2', roughness: 1, userData: { envScale: 0.25 } }); // 三合土，灰白、做旧
    for (let i = -3; i <= 3; i++) {
      const big = i === 0, r = big ? 1.9 : 1.35, hh = big ? 1.9 : 1.4, s = -4 + Math.abs(i) * 0.5 * (Math.abs(i) > 1 ? 1.4 : 1); // 两头往后收一点，顺着墓圈
      const m = new THREE.Mesh(moundGeo(r, hh), mat); m.position.set(s, L, i * 2.45); m.castShadow = m.receiveShadow = true; m.name = big ? '于谦墓' : '祖坟'; grp.add(m);
    }
    const sm = new THREE.MeshStandardMaterial({ map: steleTex('大明少保兼兵部尚書贈太傅謚忠肅于公墓'), roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: '#4a4744', roughness: 0.9 });
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.2, 0.9), [dark, dark, dark, dark, dark, dark]);
    st.position.set(-1.6, L + 0.45 + 1.1, 0); st.castShadow = true; grp.add(st);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 2.1), sm); face.rotation.y = Math.PI / 2; face.position.set(-1.6 + 0.14, L + 0.45 + 1.1, 0); grp.add(face);
    const pd = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 1.3), stoneMat); pd.position.set(-1.6, L + 0.225, 0); pd.castShadow = true; grp.add(pd); // 碑座（明代原物：缠枝牡丹）
    const alt = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.85, 1.8), dark); alt.position.set(-0.4, L + 0.425, 0); alt.castShadow = true; alt.name = '石供桌'; grp.add(alt);
    const bur = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.45, 16), dark); bur.position.set(0.8, L + 0.225, 0); grp.add(bur); // 香炉
    for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.7, 10), dark); c.position.set(-0.4, L + 0.85 + 0.35, s * 0.65); grp.add(c); } // 烛台
  }

  // ---- 石阶：墓台前沿下到墓门 ----
  let gateS: number;
  {
    const w = 2.4, z0 = T.s1 + 1.1 - 0.02; let lo = h(z0 + 6, 0), st = stairsGeo(w, L + 0.15, lo, 0.32, 0.16, 0.6);
    for (let k = 0; k < 6; k++) { lo = Math.min(h(z0 + st.run + 0.4, -w / 2), h(z0 + st.run + 0.4, 0), h(z0 + st.run + 0.4, w / 2)); st = stairsGeo(w, L + 0.15, lo, 0.32, 0.16, 0.6); }
    const m = new THREE.Mesh(meterUV(st.geo.rotateY(Math.PI / 2), 2), M.slab); m.position.set(z0, 0, 0); m.castShadow = m.receiveShadow = true; m.name = '墓台石阶'; grp.add(m);
    gateS = YQ_GATE_S; // 设计稿 2：平地上，台阶脚到墓门之间是一块院子
  }
  // ---- 墓门、白粉墙（围一圈，墙脚顺着地面）----
  let gateY = -Infinity; for (let t = -3.8; t <= 3.8; t += 0.5) for (const ds of [-0.45, 0.45]) gateY = Math.max(gateY, g(gateS + ds, t));
  {
    const base = new THREE.Mesh(meterUV(new THREE.BoxGeometry(1.3, gateY + 0.14 - (gateY - 1.2), 8.2), 2), M.slab); base.position.set(gateS, (gateY + 0.14 + gateY - 1.2) / 2, 0); base.receiveShadow = true; grp.add(base);
    const gt = tombGate(gateY + 0.12); gt.position.x = gateS; grp.add(gt);
  }
  const wall = createGardenWall({ path: [[gateS, -3.62], [gateS, -20], [T.s0 - 4, -20], [T.s0 - 4, 20], [gateS, 20], [gateS, 3.62]], height: 2.3, thick: 0.4, seed: 17, aged: 0.9 }, g);
  wall.name = '墓园白粉墙'; grp.add(wall);

  // ---- 墙里两座碑亭（照片里从墙头露出屋顶）----
  for (const s of [-1, 1]) {
    const ps = gateS - 4.2, pt = s * 11; let pad = -Infinity, lo = Infinity;
    for (let a = -2.4; a <= 2.4; a += 0.6) for (let b = -2.4; b <= 2.4; b += 0.6) { const y = g(ps + a, pt + b); pad = Math.max(pad, y); lo = Math.min(lo, y); }
    const p = createStelePavilion({ ...DEFAULT_PAVILION, span: 3.4, columnHeight: 3.0, overhang: 1.1, roofHeight: 1.9, baseHeight: 0.5, steps: true, content: 'stele', steleFront: true }, lo - 0.6, pad, { stone: weather, stoneMat, steleMat: new THREE.MeshStandardMaterial({ color: '#55524d', roughness: 0.9 }) });
    p.position.set(ps, 0, pt); p.name = '碑亭'; grp.add(p);
  }

  // ---- 墓门外：一对方石柱、两行石兽、小路；再往东翁仲、石马 [推测：照片外，1922 年记述] ----
  for (const s of [-1, 1]) {
    const ps = gateS + 6.5, pt = s * 4.6, y = g(ps, pt);
    const parts = [new THREE.BoxGeometry(0.75, 0.5, 0.75).translate(0, y + 0.05, 0), new THREE.BoxGeometry(0.36, 4.4, 0.36).translate(0, y + 0.3 + 2.2, 0), new THREE.BoxGeometry(0.46, 0.16, 0.46).translate(0, y + 4.58, 0), new THREE.BoxGeometry(0.3, 0.22, 0.3).translate(0, y + 4.77, 0)];
    const m = new THREE.Mesh(mergeGeometries(parts.map((q) => q.toNonIndexed())), stoneMat); m.position.set(ps, 0, pt); m.castShadow = true; m.name = '方石柱'; grp.add(m);
  }
  const statues: [Parameters<typeof statueGeo>[0], number, number, number][] = [ // [种类, s, |t|, 缩放]
    ['tiger', gateS + 5.5, 6.6, 0.68], ['sheep', gateS + 8.5, 6.4, 0.8], ['tiger', gateS + 11.5, 6.6, 0.68],
    ['horse', gateS + 22, 5.2, 0.95], ['civil', gateS + 28, 5.0, 1.0],
  ];
  // 石像（用户："石头的人马应该是白色的吧"；老照片里石兽颜色很浅）：白石、带一点风化斑，不做纯白（纯白像塑料）
  const wt = stoneSlabTexture(47); wt.repeat.set(0.3, 0.3);
  const statueMat = new THREE.MeshStandardMaterial({ map: wt, color: '#f2efe8', roughness: 0.95, userData: { envScale: 0.3 } });
  const sg: Record<string, THREE.BufferGeometry> = {};
  for (const [k, s, at, sc] of statues) for (const side of [-1, 1]) {
    sg[k] ??= statueGeo(k);
    const m = new THREE.Mesh(sg[k], statueMat); m.scale.setScalar(sc); m.position.set(s, g(s, side * at) - 0.12, side * at); m.rotation.y = side < 0 ? 0 : Math.PI; m.castShadow = true; m.name = `石像生（${k}）`; grp.add(m);
  }
  { // 墓道：照片里一条窄小路（约 0.6 米宽的石板、两边荒草），顺着坡铺，不做平放的条石（坡上一头埋一头翘）
    const pos: number[] = [], uv: number[] = [], idx: number[] = []; let n = 0;
    for (let s = gateS + 0.6; s <= gateS + 70; s += 0.5, n++) for (const t of [-0.32, 0.32]) { pos.push(s, g(s, t) + 0.05, t); uv.push(t / 2, s / 2); }
    for (let k = 0; k < n - 1; k++) { const a = 2 * k; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); pg.setIndex(idx); pg.computeVertexNormals();
    const pm = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: stoneSlabTexture(9), color: '#9c978c', roughness: 1, side: THREE.DoubleSide, userData: { envScale: 0.25 } })); pm.receiveShadow = true; pm.name = '墓道（石板小路）'; grp.add(pm);
  }

  // ---- 树：照片里墓道两边几棵大落叶树（枫香），墙里和山上樟、苦槠 ----
  {
    const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
    const TR: [Species, number, number, number][] = [
      ['sweetgum', gateS + 2, -1.3, 17], ['sweetgum', gateS + 9, 7.6, 18], ['sweetgum', gateS + 1.8, -8.5, 15], ['sweetgum', gateS + 14, -8, 16], ['sweetgum', gateS + 20, 9, 15],
      ['sweetgum', gateS + 3, 13, 14], ['camphor', -20, 9, 13], ['kuzhu', -21, -8, 12], ['camphor', 0, 16, 12], ['kuzhu', 2, -16, 12], ['pine', -26, 2, 15],
    ];
    TR.forEach(([kind, s, t, hgt], i) => {
      const tg = buildSpeciesTree(kind, 400 + i * 41, { height: hgt }), y = g(s, t) - 0.2;
      leaf[kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(kind));
      for (const [geo, mat] of [[tg.trunk, bark], [tg.leaves, leaf[kind]!]] as const) { const m = new THREE.Mesh(geo, mat); m.position.set(s, y, t); m.rotation.y = i * 1.7; m.castShadow = true; grp.add(m); }
    });
  }
  if (label) { const [x, z] = yqWorld(-4, 0); label('于谦墓（七座坟）', x, L + 6, z); const [gx, gz] = yqWorld(gateS, 0); label('墓门', gx, gateY + 7, gz); }
  root.userData = { gateS, gateY, L };
  return root;
}

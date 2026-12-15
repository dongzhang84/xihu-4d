import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createArchBridge } from '../generators/archBridge';
import { createGableHouse } from '../generators/gableHouse';
import { stoneTexture } from '../generators/stonePailou';
import { mergeStatic } from './lingyinPlace';

/**
 * 武林门城外一片（设计稿 7，2026-12-14，只进设计页）。坐标同 createWulinmen：城墙沿 z、x=0，+x 城外；
 * 护城河 x 19–33（水面 y = −0.6），城台外皮 x = 5.5。
 *
 * 照片（明尼苏达大学 Turner 相册）：
 * - 2067"Outside the gate"：单孔半圆石拱桥，两头长踏步，桥头一根带宝顶的石柱；桥那边水岸上一排白墙剥落的旧房子、一座两层木板楼，房前石砌河埠头。
 *   → 桥跨护城河（门正对），房子在城墙和护城河之间那条岸地上，面朝河。
 * - 2259：城楼右边一座多层出檐的石牌坊，高过四周瓦房；墙下一片瓦房。→ 牌坊立在过桥后出城的路上（12-14 和用户定的"桥外出城的路边"）。
 *   拆牌坊的老照片额题"恩纶奕世"，题"武林门前牌坊"，这里就写这四个字 [推测]。旁边一座只剩框架的残坊。
 * - 545：城外岸地上有棚子、晾着的衣服；河上撑竹排。
 * 尺寸全部 [推测]。
 */
const WATER_Y = -0.6;

/** 歇山/庑殿式的石屋顶（牌坊用）：四坡到一道脊，四角起翘 lift；底下一块檐板 */
function stoneRoof(w: number, d: number, h: number, lift: number): THREE.BufferGeometry {
  const hw = w / 2, hd = d / 2, rl = Math.max(0.1, hw - hd * 0.8);
  const E = (sx: number, sz: number) => [sx * hw, lift, sz * hd];
  const M = (sx: number, sz: number) => [sx * hw * (sz ? 0 : 1), 0, sz * hd * (sx ? 0 : 1)];
  const R = (sx: number) => [sx * rl, h, 0];
  const tris: number[][][] = [];
  for (const sz of [-1, 1]) { const a = E(-1, sz), b = M(0, sz), c = E(1, sz), r0 = R(-1), r1 = R(1); tris.push([a, b, r0], [b, r1, r0], [b, c, r1]); }
  for (const sx of [-1, 1]) { const a = E(sx, -1), b = M(sx, 0), c = E(sx, 1), r = R(sx); tris.push([a, b, r], [b, c, r]); }
  const pos: number[] = [];
  for (const t of tris) {
    // 统一朝外（法线 y 分量为正）
    const [p, q, s] = t, n = new THREE.Vector3().crossVectors(new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), new THREE.Vector3(s[0] - p[0], s[1] - p[1], s[2] - p[2]));
    for (const v of n.y >= 0 ? [p, q, s] : [p, s, q]) pos.push(v[0], v[1], v[2]);
  }
  const top = new THREE.BufferGeometry(); top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); top.computeVertexNormals();
  const slab = new THREE.BoxGeometry(w - 0.5, 0.22, d - 0.3).translate(0, -0.08, 0);
  const ridge = new THREE.BoxGeometry(rl * 2 + 0.3, 0.3, 0.22).translate(0, h + 0.1, 0);
  const parts = [top, slab.toNonIndexed(), ridge.toNonIndexed()];
  for (const sx of [-1, 1]) parts.push(new THREE.BoxGeometry(0.18, 0.55, 0.2).translate(sx * (rl + 0.1), h + 0.45, 0).toNonIndexed()); // 脊头吻兽（简化）
  for (const p of parts) { p.deleteAttribute('uv'); }
  return mergeGeometries(parts)!;
}

/** 字牌：深色石面、浅色刻字，从右往左 */
function plaqueTex(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d')!;
  g.fillStyle = '#2f2c28'; g.fillRect(0, 0, 512, 160); g.strokeStyle = '#1c1a18'; g.lineWidth = 10; g.strokeRect(8, 8, 496, 144);
  g.fillStyle = '#b8b0a0'; g.font = '700 96px "Songti SC", "STSong", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const cs = [...text]; cs.forEach((ch, i) => g.fillText(ch, 512 - (512 / cs.length) * (i + 0.5), 84));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** 多层出檐石牌坊：四柱三间，明间两重檐，次间一重檐，檐下一排斗拱。原点台基顶面中心，面宽沿 x，正面 +z */
export function createTieredPailou(text: string, stone: THREE.Material, ruined = false): THREE.Group {
  const g = new THREE.Group(); g.name = ruined ? '残牌坊' : '石牌坊';
  const parts: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y0: number, z = 0, to = parts) => to.push(new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z).toNonIndexed());
  const cx = 1.75, sx = 4.05, P = 0.46;
  box(9.6, 0.3, 2.4, 0, -0.3); // 台基
  if (ruined) {
    // 只剩两根中柱、一道额枋，一根边柱断了半截
    for (const x of [-cx, cx]) { box(P, 6.2, P, x, 0); box(0.9, 1.2, 1.3, x, 0); }
    box(cx * 2 + P, 0.45, 0.4, 0, 4.3); box(cx * 2 + P, 0.35, 0.36, 0, 5.4);
    box(P, 2.6, P, sx, 0); box(0.9, 1.0, 1.3, sx, 0);
    box(0.5, 0.35, 0.4, cx + 0.55, 5.4); // 断枋头
  } else {
    for (const x of [-sx, -cx, cx, sx]) { const H = Math.abs(x) < 2 ? 6.6 : 5.0; box(P, H, P, x, 0); box(0.9, 1.3, 1.3, x, 0); }
    // 明间：额枋、字牌、上枋
    box(cx * 2 + P, 0.5, 0.42, 0, 4.15); box(cx * 2 + P, 0.4, 0.42, 0, 5.85);
    // 次间
    for (const s of [-1, 1]) { box(sx - cx + P, 0.42, 0.4, s * (sx + cx) / 2, 3.25); box(sx - cx, 0.85, 0.24, s * (sx + cx) / 2, 3.67); box(sx - cx + P, 0.36, 0.4, s * (sx + cx) / 2, 4.52); }
    // 斗拱：檐下一排深色小方块
    for (let x = -cx; x <= cx + 1e-6; x += 0.5) box(0.24, 0.3, 0.55, x, 6.25, 0, dark);
    for (const s of [-1, 1]) for (let x = cx + 0.4; x <= sx + 0.2; x += 0.5) box(0.22, 0.26, 0.5, s * x, 4.88, 0, dark);
    // 明间上层：花板小楼一层
    box(2.6, 1.0, 0.3, 0, 7.15); for (const x of [-1.3, 1.3]) box(0.3, 1.0, 0.3, x, 7.15);
    for (let x = -1.0; x <= 1.01; x += 0.5) box(0.22, 0.28, 0.5, x, 8.15, 0, dark);
  }
  const mat = stone;
  const m = new THREE.Mesh(mergeGeometries(parts), mat); m.castShadow = m.receiveShadow = true; m.name = ruined ? '残坊石' : '牌坊石'; g.add(m);
  if (dark.length) { const dm = new THREE.Mesh(mergeGeometries(dark), new THREE.MeshStandardMaterial({ color: '#24221f', roughness: 0.95 })); dm.castShadow = true; dm.name = '牌坊斗拱'; g.add(dm); }
  if (!ruined) {
    const roofMat = new THREE.MeshStandardMaterial({ color: '#2c2a27', roughness: 0.9, side: THREE.DoubleSide });
    const roofs: THREE.BufferGeometry[] = [stoneRoof(4.8, 1.9, 0.8, 0.35).translate(0, 6.62, 0), stoneRoof(3.4, 1.6, 0.85, 0.4).translate(0, 8.5, 0)];
    for (const s of [-1, 1]) roofs.push(stoneRoof(3.0, 1.6, 0.6, 0.3).translate(s * (sx + cx) / 2 + s * 0.15, 5.18, 0));
    const rm = new THREE.Mesh(mergeGeometries(roofs), roofMat); rm.castShadow = true; rm.name = '牌坊石檐'; g.add(rm);
    const pm = new THREE.MeshStandardMaterial({ map: plaqueTex(text), roughness: 0.9 });
    for (const z of [0.215, -0.215]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(cx * 2 - P - 0.1, 1.1), pm); p.position.set(0, 5.25, z); if (z < 0) p.rotation.y = Math.PI; p.name = '牌坊字牌'; g.add(p); }
    const back = new THREE.Mesh(new THREE.BoxGeometry(cx * 2 - P, 1.2, 0.4), mat); back.position.set(0, 5.25, 0); g.add(back);
  }
  return g;
}

/** 木板墙贴图（竖板，6 米宽一张，跟 wallUV 的米制坐标对上） */
let plankCache: THREE.CanvasTexture | null = null;
function plankTex(): THREE.CanvasTexture {
  if (plankCache) return plankCache;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!;
  let sd = 2067; const r = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 24; i++) { const v = 88 + r() * 34; g.fillStyle = `rgb(${v},${v * 0.82},${v * 0.64})`; g.fillRect(i * 512 / 24, 0, 512 / 24, 256); g.fillStyle = 'rgba(30,22,16,.7)'; g.fillRect(i * 512 / 24, 0, 2, 256); }
  for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(40,30,22,${0.05 + r() * 0.1})`; g.fillRect(r() * 512, r() * 256, 3 + r() * 30, 20 + r() * 120); }
  g.fillStyle = 'rgba(35,26,18,.85)'; g.fillRect(0, 122, 512, 8); // 楼层腰枋
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return (plankCache = t);
}

export interface WulinmenOutsideOpts { wallMat: THREE.Material }

export function createWulinmenOutside(o: WulinmenOutsideOpts): THREE.Group {
  const grp = new THREE.Group(); grp.name = '武林门城外';
  const stone = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: '#46433d', roughness: 0.92 }); // 照片里桥、牌坊都是发黑的旧石头

  // ---- 石拱桥：跨护城河，正对城门。单孔半圆券、两头长踏步、矮实心栏板（2067） ----
  const br = createArchBridge({ span: 6, crownHeight: 4.8, length: 30, deckWidth: 3.4, steps: 17, riser: 0.24, tread: 0.42, footHeight: -WATER_Y, ringThickness: 0.55, profile: 'stepped', parapet: { height: 0.55, thickness: 0.22, postSpacing: 2.4 }, vines: 0.25 },
    { wall: o.wallMat, deck: o.wallMat, ring: o.wallMat }, 67); // 桥身同城墙条石（2067 桥和城墙一个颜色）
  br.position.set(26, WATER_Y, 0); br.name = '护城河石拱桥'; grp.add(br);
  { // 桥头宝顶石柱：八角柱、柱头一圈、宝珠（2067 右边）
    const col = [new THREE.BoxGeometry(0.9, 0.5, 0.9).translate(0, 0.25, 0), new THREE.CylinderGeometry(0.2, 0.22, 3.4, 8).translate(0, 2.2, 0), new THREE.CylinderGeometry(0.32, 0.26, 0.28, 8).translate(0, 4.0, 0), new THREE.SphereGeometry(0.24, 10, 8).translate(0, 4.36, 0), new THREE.ConeGeometry(0.09, 0.3, 8).translate(0, 4.72, 0)].map((gg) => { gg.deleteAttribute('uv'); return gg.index ? gg.toNonIndexed() : gg; });
    const m = new THREE.Mesh(mergeGeometries(col), stone); m.position.set(26 + 15.6, 0, 2.6); m.castShadow = true; m.name = '桥头宝顶石柱'; grp.add(m);
  }
  { // 河埠头：岸边石级伸进水里（2067 房前）
    const st: THREE.BufferGeometry[] = [];
    for (const [z0, n] of [[15, 4], [-17, 4]] as const) for (let i = 0; i < n; i++) st.push(new THREE.BoxGeometry(0.55, 0.3, 2.2).translate(19.6 + i * 0.5, -0.2 - i * 0.22, z0).toNonIndexed());
    const m = new THREE.Mesh(mergeGeometries(st), stone); m.receiveShadow = true; m.name = '河埠头'; grp.add(m);
  }

  // ---- 牌坊：过桥后出城路上，加一座残坊 ----
  const pl = createTieredPailou('恩纶奕世', stone); pl.position.set(50, 0, 0); pl.rotation.y = Math.PI / 2; grp.add(pl);
  const ru = createTieredPailou('', stone, true); ru.position.set(60, 0, 0); ru.rotation.y = Math.PI / 2; grp.add(ru);
  { const road = new THREE.Mesh(new THREE.PlaneGeometry(60, 4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#7d725e', roughness: 1 })); road.position.set(71, 0.01, 0); road.receiveShadow = true; road.name = '出城土路'; grp.add(road); }

  // ---- 房子 ----
  const sharedTex = new Map<string, THREE.Texture>();
  const house = (x: number, z: number, rotY: number, p: Parameters<typeof createGableHouse>[0], plank = false) => {
    const h = createGableHouse({ base: 0.2, sink: 0.6, pier: false, ...p });
    if (plank) h.traverse((q) => { const mm = q as THREE.Mesh; const mt = mm.material as THREE.MeshStandardMaterial; if (mm.isMesh && mt?.color?.getHexString() === '7a6650') { mt.map = plankTex(); mt.color.set('#8c7d6c'); mt.needsUpdate = true; } });
    // agedWallTexture 每次给一张新贴图（缓存的是画布），同一种墙换成同一张，才合得起来
    h.traverse((q) => { const mm = q as THREE.Mesh; const mt = mm.material as THREE.MeshStandardMaterial; if (!mm.isMesh || !mt?.map || mt.map === plankCache) return; const k = `${p.agedSeed}|${mt.color.getHexString()}|${(mt.map.image as { width?: number } | undefined)?.width}`; const t = sharedTex.get(k); if (t) { if (t !== mt.map) { mt.map = t; mt.needsUpdate = true; } } else sharedTex.set(k, mt.map); });
    delete h.userData.kind; // 不按单栋合并，整片一起合（同材质跨房子并成一块）
    h.position.set(x, 0, z); h.rotation.y = rotY; grp.add(h);
  };
  const toRiver = Math.PI / 2; // 正面朝 +x（护城河）
  // 城墙和护城河之间的岸地：南边（+z）一排，北边几间。白墙做得很旧（照片里大块剥落）
  house(12.3, 9.5, toRiver, { width: 6.5, depth: 6, wallHeight: 3.2, roofHeight: 1.9, front: 'door', back: 'wall', aged: 0.9, agedSeed: 201, wallColor: '#b8b1a2' });
  house(12.0, 17.5, toRiver, { width: 8.5, depth: 7, wallHeight: 4.6, roofHeight: 2.2, front: 'door', back: 'wall', aged: 0.9, agedSeed: 201, wallColor: '#b8b1a2', sideWindows: false });
  house(12.5, 25.6, toRiver, { width: 5.4, depth: 6, wallHeight: 5.6, roofHeight: 2.2, front: 'door', back: 'wall', wallColor: '#7a6650', aged: 0.3, agedSeed: 203, upperWindows: true }, true); // 两层木板楼
  house(12.3, 33.2, toRiver, { width: 7, depth: 6, wallHeight: 3.4, roofHeight: 1.9, front: 'doorWindows', back: 'wall', aged: 0.9, agedSeed: 201, wallColor: '#b8b1a2' });
  house(12.3, -10.5, toRiver, { width: 8, depth: 6.4, wallHeight: 3.6, roofHeight: 2.0, front: 'doorWindows', back: 'wall', aged: 0.9, agedSeed: 201, wallColor: '#b8b1a2' });
  house(12.6, -19.5, toRiver, { width: 6, depth: 6, wallHeight: 5.4, roofHeight: 2.1, front: 'door', back: 'wall', wallColor: '#7a6650', aged: 0.3, agedSeed: 203, upperWindows: true }, true);
  // 过了河，出城路两边几间
  for (const [x, z, s, w] of [[44, 8.5, 1, 7], [44, -8.5, -1, 6.5], [56.5, 8.5, 1, 8], [57, -8.5, -1, 7.5], [69, 8.5, 1, 6.5]] as const)
    house(x, z, s > 0 ? Math.PI : 0, { width: w, depth: 6, wallHeight: 3.4, roofHeight: 2.0, front: 'doorWindows', back: 'wall', aged: 0.9, agedSeed: 201, wallColor: '#b8b1a2' });

  // ---- 棚子、晾衣竿（545）：北边岸地 ----
  {
    const wood = new THREE.MeshStandardMaterial({ color: '#4b3a2a', roughness: 0.95 });
    const thatch = new THREE.MeshStandardMaterial({ color: '#5e5340', roughness: 1, side: THREE.DoubleSide });
    const posts: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [];
    for (const [x, z, w, d] of [[11, -28, 5, 4], [15.5, -34, 4, 3.5]] as const) {
      for (const [px, pz, h] of [[-w / 2, -d / 2, 2.6], [w / 2, -d / 2, 2.0], [-w / 2, d / 2, 2.6], [w / 2, d / 2, 2.0]]) posts.push(new THREE.BoxGeometry(0.14, h, 0.14).translate(x + px, h / 2, z + pz).toNonIndexed());
      const r = new THREE.PlaneGeometry(w + 0.8, d + 0.6).rotateX(-Math.PI / 2).rotateZ(-Math.atan2(0.6, w)).translate(x, 2.35, z); r.deleteAttribute('uv'); roofs.push(r);
    }
    // 晾衣竿：两根叉杆一根横竿
    for (const z of [-24, -20]) posts.push(new THREE.BoxGeometry(0.08, 2.2, 0.08).translate(16.5, 1.1, z).toNonIndexed());
    posts.push(new THREE.BoxGeometry(0.06, 0.06, 4.2).translate(16.5, 2.15, -22).toNonIndexed());
    const pm = new THREE.Mesh(mergeGeometries(posts.map((p) => { p.deleteAttribute('uv'); return p; })), wood); pm.castShadow = true; pm.name = '棚柱晾竿'; grp.add(pm);
    const rm = new THREE.Mesh(mergeGeometries(roofs), thatch); rm.castShadow = true; rm.name = '草棚顶'; grp.add(rm);
    const cloth = new THREE.MeshStandardMaterial({ color: '#c9c3b4', roughness: 1, side: THREE.DoubleSide });
    const cl: THREE.BufferGeometry[] = [];
    for (const [z, h] of [[-23.3, 1.1], [-22.2, 0.8], [-21, 1.2]] as const) { const c = new THREE.PlaneGeometry(0.9, h).rotateY(Math.PI / 2).translate(16.5, 2.12 - h / 2, z); c.deleteAttribute('uv'); cl.push(c); }
    const cm = new THREE.Mesh(mergeGeometries(cl), cloth); cm.castShadow = true; cm.name = '晾的衣服'; grp.add(cm);
  }
  // ---- 竹排（545）：护城河上两张 ----
  {
    const logs: THREE.BufferGeometry[] = [];
    for (const [z0, L] of [[-30, 9], [36, 7]] as const) for (let i = 0; i < 12; i++) { const c = new THREE.CylinderGeometry(0.07, 0.07, L, 6).rotateX(Math.PI / 2).translate(24 + i * 0.15, WATER_Y + 0.03, z0); c.deleteAttribute('uv'); logs.push(c.toNonIndexed()); }
    const m = new THREE.Mesh(mergeGeometries(logs), new THREE.MeshStandardMaterial({ color: '#6f6346', roughness: 0.9 })); m.name = '竹排'; grp.add(m);
  }

  mergeStatic(grp); // 同材质合并，少绘制次数（房子共用两张做旧贴图 201/203，贴图一样才合得起来）
  return grp;
}

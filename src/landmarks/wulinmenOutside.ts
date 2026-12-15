import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
  if (!text) { const t0 = new THREE.CanvasTexture(c); t0.colorSpace = THREE.SRGBColorSpace; return t0; } // 不写字：素面字牌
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

export interface WulinmenOutsideOpts {
  wallMat: THREE.Material;
  /** 城墙外皮到护城河岸那条岸地（离城门中心沿城外方向的距离，米）：[城墙外皮, 河岸] */
  berm: [number, number];
  /** 过了河、桥落地的地方（离城门中心多远） */
  across: number;
  /** 护城河水面高（同 groundAt 的高程） */
  waterY: number;
  /** 地面高（坐标同设计页：x 城外方向、z 沿墙）。不给 = 平地 0 */
  groundAt?: (x: number, z: number) => number;
  /** 出城土路的材质（主地图用城里巷子那一份，和城里的路一个样） */
  roadMat?: THREE.Material;
  /** 房子墙色、做旧程度（主地图跟城里院落一样：#dcd7cc，做旧轻） */
  houseWall?: string;
  houseAged?: number;
}

export function createWulinmenOutside(o: WulinmenOutsideOpts): THREE.Group {
  const grp = new THREE.Group(); grp.name = '武林门城外';
  const stone = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: '#46433d', roughness: 0.92 }); // 照片里牌坊是发黑的旧石头
  const gAt = o.groundAt ?? (() => 0);
  const [b0, b1] = o.berm, A = o.across, WY = o.waterY;
  /** 一块地面上几个点里最低的（房子、牌坊放在最低处，台基往下伸，不悬空） */
  const lowAt = (x: number, z: number, hx: number, hz: number) => Math.min(gAt(x, z), gAt(x - hx, z - hz), gAt(x + hx, z - hz), gAt(x - hx, z + hz), gAt(x + hx, z + hz));

  // 石拱桥、桥头宝顶石柱先不做（12-14 用户：照片 2067 那座桥和城门差不多平行，跨的是另一条河，不是出门正对护城河这座）
  { // 河埠头：岸边石级伸进水里（2067 房前）
    const st: THREE.BufferGeometry[] = [];
    for (const z0 of [15, -17]) { const top = gAt(b1 - 0.3, z0); for (let i = 0; i < 4; i++) st.push(new THREE.BoxGeometry(0.55, 0.3, 2.2).translate(b1 - 1.4 + i * 0.5, top - 0.2 - i * Math.max(0.2, (top - WY) / 3.2), z0).toNonIndexed()); }
    const m = new THREE.Mesh(mergeGeometries(st), stone); m.receiveShadow = true; m.name = '河埠头'; grp.add(m);
  }

  // ---- 牌坊：过河后出城路上，只一座、额上不写字 ----
  // （12-14 用户：字没查到就先别写。"恩纶奕世"出自一张出处不明的拆牌坊照片，形制和 2259 这座对不上；2259 里也没有第二座残框，是我读错了）
  const pl = createTieredPailou('', stone); pl.position.set(A + 9, lowAt(A + 9, 0, 1.2, 4.8), 0); pl.rotation.y = Math.PI / 2; grp.add(pl);
  { // 出城土路：贴着地面一段段走（主地图地面有起伏）。用城里巷子那份土路材质：要顶点色（没有就是黑的）、贴图坐标 = (横向米, 顺路米)。
    // 路边不齐：每段半宽随机 1.6–2.4 米；边上一条顶点色偏草绿、偏暗，和草地过渡（12-14 用户："看你那条路，没有画好吧？只是一个色块"）
    const L = 60, n = 40, cols = [-1, -0.6, 0.6, 1];
    let sd = 1915; const r = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
    const hw = Array.from({ length: n + 1 }, (_, k) => (k === 0 ? 2.6 : 1.6 + r() * 0.8));
    const P: number[] = [], C: number[] = [], U: number[] = [];
    const vtx = (k: number, c: number) => {
      const x = A + (L * k) / n, w = hw[k] * c, y = gAt(x, w) + 0.3; // 主地图上高度函数比看得见的草地略低，贴得太低会被草地盖住
      P.push(x, y, w); U.push(w, x);
      const e = Math.abs(c) > 0.9 ? 1 : 0; C.push(e ? 0.72 : 1, e ? 0.78 : 0.97, e ? 0.6 : 0.92);
    };
    for (let k = 0; k < n; k++) for (let q = 0; q < cols.length - 1; q++) {
      const quad: [number, number][] = [[k, cols[q]], [k, cols[q + 1]], [k + 1, cols[q + 1]], [k, cols[q]], [k + 1, cols[q + 1]], [k + 1, cols[q]]];
      for (const [kk, cc] of quad) vtx(kk, cc);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals();
    const road = new THREE.Mesh(g, o.roadMat ?? new THREE.MeshStandardMaterial({ color: '#7d725e', roughness: 1, vertexColors: true })); road.receiveShadow = true; road.name = '出城土路'; road.userData.noCastShadow = true; grp.add(road);
  }

  // ---- 房子 ----
  const WALL = o.houseWall ?? '#b8b1a2', AG = o.houseAged ?? 0.9;
  const sharedTex = new Map<string, THREE.Texture>();
  const house = (x: number, z: number, rotY: number, p: Parameters<typeof createGableHouse>[0], plank = false) => {
    const h = createGableHouse({ base: 0.2, sink: 0.8, pier: false, ...p });
    if (plank) h.traverse((q) => { const mm = q as THREE.Mesh; const mt = mm.material as THREE.MeshStandardMaterial; if (mm.isMesh && mt?.color?.getHexString() === '7a6650') { mt.map = plankTex(); mt.color.set('#8c7d6c'); mt.needsUpdate = true; } });
    // agedWallTexture 每次给一张新贴图（缓存的是画布），同一种墙换成同一张，才合得起来
    h.traverse((q) => { const mm = q as THREE.Mesh; const mt = mm.material as THREE.MeshStandardMaterial; if (!mm.isMesh || !mt?.map || mt.map === plankCache) return; const k = `${p.agedSeed}|${mt.color.getHexString()}|${(mt.map.image as { width?: number } | undefined)?.width}`; const t = sharedTex.get(k); if (t) { if (t !== mt.map) { mt.map = t; mt.needsUpdate = true; } } else sharedTex.set(k, mt.map); });
    delete h.userData.kind; // 不按单栋合并，整片一起合（同材质跨房子并成一块）
    const ry = Math.abs(Math.sin(rotY)) > 0.5; // 转了 90°：面阔沿 z
    h.position.set(x, lowAt(x, z, (ry ? p.depth : p.width) / 2, (ry ? p.width : p.depth) / 2), z); h.rotation.y = rotY; grp.add(h);
  };
  const W = { wallColor: WALL, aged: AG, agedSeed: 201 }, PLANK = { wallColor: '#7a6650', aged: 0.3, agedSeed: 203 };
  const toRiver = Math.PI / 2; // 正面朝 +x（护城河）
  // 城墙和护城河之间的岸地：房子贴着河岸、面朝河（2067）。岸地太窄（< 9 米）就不放
  if (b1 - b0 >= 9) {
    const hx = (d: number) => b1 - 1.2 - d / 2;
    house(hx(6), 9.5, toRiver, { width: 6.5, depth: 6, wallHeight: 3.2, roofHeight: 1.9, front: 'door', back: 'wall', ...W });
    house(hx(7), 17.5, toRiver, { width: 8.5, depth: 7, wallHeight: 4.6, roofHeight: 2.2, front: 'door', back: 'wall', sideWindows: false, ...W });
    house(hx(6), 25.6, toRiver, { width: 5.4, depth: 6, wallHeight: 5.6, roofHeight: 2.2, front: 'door', back: 'wall', upperWindows: true, ...PLANK }, true); // 两层木板楼
    house(hx(6), 33.2, toRiver, { width: 7, depth: 6, wallHeight: 3.4, roofHeight: 1.9, front: 'doorWindows', back: 'wall', ...W });
    house(hx(6.4), -10.5, toRiver, { width: 8, depth: 6.4, wallHeight: 3.6, roofHeight: 2.0, front: 'doorWindows', back: 'wall', ...W });
    house(hx(6), -19.5, toRiver, { width: 6, depth: 6, wallHeight: 5.4, roofHeight: 2.1, front: 'door', back: 'wall', upperWindows: true, ...PLANK }, true);
  }
  // 过了河，出城路两边几间
  for (const [dx, z, s, w] of [[3, 8.5, 1, 7], [3, -8.5, -1, 6.5], [15.5, 8.5, 1, 8], [16, -8.5, -1, 7.5], [28, 8.5, 1, 6.5]] as const)
    house(A + dx, z, s > 0 ? Math.PI : 0, { width: w, depth: 6, wallHeight: 3.4, roofHeight: 2.0, front: 'doorWindows', back: 'wall', ...W });

  // ---- 棚子、晾衣竿（545）：北边岸地 ----
  {
    const wood = new THREE.MeshStandardMaterial({ color: '#4b3a2a', roughness: 0.95 });
    const thatch = new THREE.MeshStandardMaterial({ color: '#5e5340', roughness: 1, side: THREE.DoubleSide });
    const posts: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [];
    for (const [x, z, w, d] of [[b1 - 8, -28, 5, 4], [b1 - 3.5, -34, 4, 3.5]] as const) {
      const y = lowAt(x, z, w / 2, d / 2);
      for (const [px, pz, h] of [[-w / 2, -d / 2, 2.6], [w / 2, -d / 2, 2.0], [-w / 2, d / 2, 2.6], [w / 2, d / 2, 2.0]]) posts.push(new THREE.BoxGeometry(0.14, h + 0.5, 0.14).translate(x + px, y + h / 2 - 0.25, z + pz).toNonIndexed());
      const r = new THREE.PlaneGeometry(w + 0.8, d + 0.6).rotateX(-Math.PI / 2).rotateZ(-Math.atan2(0.6, w)).translate(x, y + 2.35, z); r.deleteAttribute('uv'); roofs.push(r);
    }
    // 晾衣竿：两根叉杆一根横竿
    const PX = b1 - 2.5, py = gAt(PX, -22);
    for (const z of [-24, -20]) posts.push(new THREE.BoxGeometry(0.08, 2.6, 0.08).translate(PX, py + 0.9, z).toNonIndexed());
    posts.push(new THREE.BoxGeometry(0.06, 0.06, 4.2).translate(PX, py + 2.15, -22).toNonIndexed());
    const pm = new THREE.Mesh(mergeGeometries(posts.map((p) => { p.deleteAttribute('uv'); return p; })), wood); pm.castShadow = true; pm.name = '棚柱晾竿'; grp.add(pm);
    const rm = new THREE.Mesh(mergeGeometries(roofs), thatch); rm.castShadow = true; rm.name = '草棚顶'; grp.add(rm);
    const cloth = new THREE.MeshStandardMaterial({ color: '#c9c3b4', roughness: 1, side: THREE.DoubleSide });
    const cl: THREE.BufferGeometry[] = [];
    for (const [z, h] of [[-23.3, 1.1], [-22.2, 0.8], [-21, 1.2]] as const) { const c = new THREE.PlaneGeometry(0.9, h).rotateY(Math.PI / 2).translate(PX, py + 2.12 - h / 2, z); c.deleteAttribute('uv'); cl.push(c); }
    const cm = new THREE.Mesh(mergeGeometries(cl), cloth); cm.castShadow = true; cm.name = '晾的衣服'; grp.add(cm);
  }
  // ---- 竹排（545）：护城河上两张 ----
  {
    const logs: THREE.BufferGeometry[] = [];
    for (const [z0, L] of [[-30, 9], [36, 7]] as const) for (let i = 0; i < 12; i++) { const c = new THREE.CylinderGeometry(0.07, 0.07, L, 6).rotateX(Math.PI / 2).translate((b1 + A - 4) / 2 - 1 + i * 0.15, WY + 0.03, z0); c.deleteAttribute('uv'); logs.push(c.toNonIndexed()); }
    const m = new THREE.Mesh(mergeGeometries(logs), new THREE.MeshStandardMaterial({ color: '#6f6346', roughness: 0.9 })); m.name = '竹排'; grp.add(m);
  }

  mergeStatic(grp); // 同材质合并，少绘制次数（房子共用两张做旧贴图 201/203，贴图一样才合得起来）
  return grp;
}

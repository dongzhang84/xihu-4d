import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from './hall';
import { ageWalls } from './gardenWall';

/**
 * 平湖秋月（1915 年前后）：临水石台、二层重檐御书楼、楼前回纹矮栏、白墙围起的御碑亭、楼后长屋。
 * 依据：二我轩 1911（Gallica btv1b8432328m f45）、二我轩明信片（1910s）、Gamble 1918 俯拍
 * （docs/research/平湖秋月.md）。尺寸全部 [推测]。
 * 本地坐标：原点在石台中心、湖面高度；+z 是正面（朝外湖），+x 往白堤一侧。
 */
export interface PinghuParams {
  platform: { halfX: number; z0: number; z1: number; top: number };
  terrace: { x0: number; x1: number; z0: number; z1: number };
  mainHall: {
    z: number; width: number; depth: number; storey1: number; storey2: number; upperInset: number;
    skirtOver: number; roofOver: number; roofHeight: number; lift: number;
  };
  railing: { inset: number; height: number };
}

export interface PinghuMaterials {
  stoneWall: THREE.Material;
  stoneDeck: THREE.Material;
}

function box(sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const b = new THREE.BoxGeometry(sx, sy, sz);
  b.translate(x, y, z);
  return b;
}

export function createPinghuQiuyue(p: PinghuParams, m: PinghuMaterials): THREE.Group {
  const g = new THREE.Group();
  // 石台：条石驳岸，顶面略高于水
  const P = p.platform;
  const stonePlatform = (x0: number, x1: number, z0: number, z1: number) => {
    const plat = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, P.top + 1.6, z1 - z0), m.stoneWall);
    plat.position.set((x0 + x1) / 2, (P.top - 1.6) / 2, (z0 + z1) / 2);
    g.add(plat);
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.4, z1 - z0 - 0.4), m.stoneDeck);
    deck.rotation.x = -Math.PI / 2;
    deck.position.set((x0 + x1) / 2, P.top + 0.03, (z0 + z1) / 2); // 离台面 3 厘米，免得闪
    g.add(deck);
  };
  stonePlatform(-P.halfX, P.halfX, P.z0, P.z1);
  // 门前平台：门厅坐在上面，从石台后边接到白堤堤头，四边条石驳岸（用户：连着白堤的陆地太突兀、太假）
  const T = p.terrace;
  stonePlatform(T.x0, T.x1, T.z0, T.z1 + 0.05);

  // 石栏杆：沿石台前面、两侧一整圈；后边被主楼台基占着，只围台基两边露出来的部分（用户 2026-12-01：栏杆应该围绕整个平台）
  const R = p.railing, rail: THREE.BufferGeometry[] = [];
  const railSeg = (ax: number, az: number, bx: number, bz: number) => {
    const L = Math.hypot(bx - ax, bz - az), along = Math.abs(bx - ax) > Math.abs(bz - az);
    const n = Math.max(1, Math.round(L / 2));
    const at = (t: number) => [ax + (bx - ax) * t, az + (bz - az) * t];
    for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); rail.push(box(0.22, R.height + 0.15, 0.22, x, P.top + (R.height + 0.15) / 2, z)); }
    const [mx, mz] = at(0.5);
    rail.push(along ? box(L, 0.12, 0.18, mx, P.top + R.height, mz) : box(0.18, 0.12, L, mx, P.top + R.height, mz));
    rail.push(along ? box(L, 0.1, 0.1, mx, P.top + 0.18, mz) : box(0.1, 0.1, L, mx, P.top + 0.18, mz));
    const m2 = Math.max(1, Math.round(L / 0.5));
    for (let i = 1; i < m2; i++) { const [x, z] = at(i / m2); rail.push(box(0.06, R.height - 0.25, 0.06, x, P.top + 0.18 + (R.height - 0.25) / 2, z)); }
  };
  const ex = P.halfX - R.inset, ez0 = P.z0 + R.inset, ez1 = P.z1 - R.inset;
  const baseHalf = (p.mainHall.width + 2.8) / 2 + 0.3;
  railSeg(-ex, ez1, ex, ez1);
  railSeg(-ex, ez0, -ex, ez1);
  railSeg(ex, ez0, ex, ez1);
  railSeg(-ex, ez0, -baseHalf, ez0);
  railSeg(baseHalf, ez0, ex, ez0);
  g.add(new THREE.Mesh(mergeGeometries(rail), m.stoneDeck));

  // 御书楼：构件库"杭州厅堂/楼阁"（src/generators/hall.ts）两层重檐、5 开间、一圈外廊、前后格子长窗中间开门、匾
  // （底层照今天的平湖秋月：用户 2026-12-01 说和过去差不多）
  const H = p.mainHall, y0 = P.top + 0.35; // 台明 0.35
  const ver = 1.0; // 外廊进深
  const base = new THREE.Mesh(new THREE.BoxGeometry(H.width + 2 * ver + 0.8, 0.35, H.depth + 2 * ver + 0.8), m.stoneWall);
  base.position.set(0, P.top + 0.175, H.z);
  g.add(base);
  const hall = createHall({
    width: H.width, depth: H.depth, bays: 5, storeys: 2, storey1: H.storey1, storey2: H.storey2, upperInset: H.upperInset,
    skirtOver: H.skirtOver, veranda: ver, roofOver: H.roofOver, roofHeight: H.roofHeight, lift: H.lift,
    front: 'lattice', back: 'lattice', doorBays: [2], plaque: '平湖秋月',
    aged: 0.3, agedSeed: 41, // 轻度做旧（2026-12-02 用户：稍微做旧一点点）
  });
  hall.position.set(0, y0, H.z);
  g.add(hall);

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.userData.kind = '临水平台'; // 自查用
  return g;
}

/** 白墙围院：四面墙，正面（+z）中间留门洞，墙头盖瓦 */
export function createWalledCourt(size: number, height: number, door = 1.6, aged = 0): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#cbc6b8', roughness: 0.95 });
  const cap = new THREE.MeshStandardMaterial({ color: '#1a1b1c', roughness: 0.9 });
  const h = size / 2, t = 0.3, ws: THREE.BufferGeometry[] = [], cs: THREE.BufferGeometry[] = [];
  const seg = (sx: number, sz: number, x: number, z: number) => {
    ws.push(box(sx, height, sz, x, height / 2, z));
    cs.push(box(sx + 0.3, 0.18, sz + 0.3, x, height + 0.09, z));
  };
  seg(size, t, 0, -h);
  seg(t, size, -h, 0);
  seg(t, size, h, 0);
  const side = (size - door) / 2;
  seg(side, t, -(door / 2 + side / 2), h);
  seg(side, t, door / 2 + side / 2, h);
  const wm = new THREE.Mesh(mergeGeometries(ws), white), cm = new THREE.Mesh(mergeGeometries(cs), cap);
  if (aged) ageWalls(wm, aged, 43); // 轻度做旧
  g.add(wm, cm);
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

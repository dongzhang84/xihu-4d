import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createGardenWall } from '../generators/gardenWall';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial, barkMaterial } from '../scene/vegetation';
import { createStonePath } from '../generators/stonePath';

/**
 * 雷峰夕照寺（约 1915）设计稿 1（2026-12-06，用户："你这个夕照寺只能靠想象力了。我们来建个模吧。注意啊，它是个寺庙，可能就是一个小的寺庙，是白墙的，不是那种黄颜色的大寺庙"）。
 * 依据只有两样（docs/research/雷峰夕照寺.md）：二我轩约 1910 明信片《雷峰夕照寺》——湖边一道长白墙院落，墙中段一块更高的白色屋身；
 * 1916、1937 地图和用户给的约 1930 地图（标"夕照寺"）——塔北脚湖岸、两组房子围成院落。殿的样子、几进都是 [推测]：照同时期江南小寺做。
 * 本地坐标：x 沿岸往东，z 往山里（往南），水在 z < 0，y = 0 是水面，岸上地面 Y。坐南朝北，正对湖。
 */
export const XZ = {
  Y: 1.0,
  /** 院子范围（墙中线）：x ±22，z 4（临湖墙）到 40（后墙） */
  wall: { x: 22, z0: 4, z1: 40, h: 3.4 },
  gate: { z: 4, width: 9, depth: 5.6 },
  hall: { z: 21, width: 13, depth: 10 },
  back: { z: 33.5, width: 15, depth: 8, terrace: 1.2 },
  wings: [{ x: -15.5, z: 13 }, { x: 15.5, z: 13 }],
};

export function createXizhaosi(o: { stone: THREE.Material; ground?: (x: number, z: number) => number }): THREE.Group {
  const grp = new THREE.Group(); grp.name = '夕照寺';
  const Y = XZ.Y, ground = o.ground ?? (() => Y), WHITE = '#d6d1c5';
  const shadow = (obj: THREE.Object3D) => obj.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();

  // 临湖条石驳岸（砌到水下 1.5）、门前石埠头（三级下到水面）
  {
    const parts = [box(52, Y + 1.5, 0.8, 0, (Y - 1.5) / 2, 0.4)];
    for (let k = 0; k < 3; k++) parts.push(box(5, Y + 1.5 - k * 0.33, 0.6, 0, (Y - k * 0.33 - 1.5) / 2, -0.3 - k * 0.6)); // 每级砌到水下
    const m = new THREE.Mesh(mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; })), o.stone); m.name = '驳岸、石埠头'; shadow(m); grp.add(m);
  }
  // 山门：三开间白墙门屋，当中一樘门（关着），匾"夕照寺"（从右往左）。createHall 正面朝 +z，转 180° 朝湖
  {
    const G = XZ.gate, hall = createHall({ width: G.width, depth: G.depth, bays: 3, storeys: 1, storey1: 3.6, roofOver: 1.0, roofHeight: 2.4, lift: 0.35, front: 'lattice', back: 'lattice', plainFront: ['wall', 'door', 'wall'], plainBack: ['wall', 'door', 'wall'], plaque: '夕照寺', wallColor: WHITE, aged: 0.45, agedSeed: 71 });
    hall.position.set(0, Y + 0.45, G.z); hall.rotation.y = Math.PI; hall.name = '山门'; shadow(hall); grp.add(hall);
    const pl = new THREE.Mesh(box(G.width + 0.8, 0.5, G.depth + 0.8, 0, Y + 0.2, G.z), o.stone); pl.name = '山门台基'; shadow(pl); grp.add(pl);
    const st = new THREE.Mesh(mergeGeometries([box(3.2, 0.3, 0.5, 0, Y + 0.15, G.z - G.depth / 2 - 0.65), box(3.2, 0.3, 0.5, 0, Y + 0.15, G.z + G.depth / 2 + 0.65)].map((g) => { g.deleteAttribute('uv'); return g; })), o.stone);
    st.name = '山门踏步'; shadow(st); grp.add(st);
  }
  // 院墙：从山门东山墙绕院子一圈到西山墙，墙线走山门进深正中，两头各伸进山墙 0.1（规矩：院墙和山门不留缝）
  {
    const W = XZ.wall, gx = XZ.gate.width / 2 - 0.1;
    grp.add(createGardenWall({ path: [[gx, W.z0], [W.x, W.z0], [W.x, W.z1], [-W.x, W.z1], [-W.x, W.z0], [-gx, W.z0]], height: W.h, thick: 0.45, seed: 61, aged: 0.6 }, ground));
  }
  // 院里方砖地（比地面高 6 厘米），中轴石板甬道
  {
    const W = XZ.wall, d = XZ.back.z - XZ.back.depth / 2 - 1 - (W.z0 + 0.3);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * W.x - 0.6, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#66645e', roughness: 0.95 }));
    floor.position.set(0, Y + 0.06, W.z0 + 0.3 + d / 2); floor.receiveShadow = true; floor.name = '方砖地'; grp.add(floor);
    const m = createStonePath([[[0, XZ.gate.z + XZ.gate.depth / 2 + 0.9], [0, XZ.hall.z - XZ.hall.depth / 2 - 1.2]]], 2.2, () => Y + 0.12, o.stone);
    if (m) { m.name = '甬道'; grp.add(m); }
  }
  // 大殿：三开间单檐，前面格扇门（关着），两山、背面白墙。殿名没有资料，不挂匾
  {
    const H = XZ.hall, hall = createHall({ width: H.width, depth: H.depth, bays: 3, storeys: 1, storey1: 4.6, roofOver: 1.4, roofHeight: 3.6, lift: 0.6, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'kanchuang'], wallColor: WHITE, aged: 0.4, agedSeed: 72 });
    hall.position.set(0, Y + 0.75, H.z); hall.rotation.y = Math.PI; hall.name = '大殿'; shadow(hall); grp.add(hall);
    const pl = new THREE.Mesh(box(H.width + 1.2, 0.8, H.depth + 1.2, 0, Y + 0.35, H.z), o.stone); pl.name = '大殿台基'; shadow(pl); grp.add(pl);
    const st = new THREE.Mesh(mergeGeometries([0, 1].map((k) => box(3.6, 0.25 * (k + 1), 0.4, 0, Y + 0.125 * (k + 1), H.z - H.depth / 2 - 0.6 - 0.8 + k * 0.4)).map((g) => { g.deleteAttribute('uv'); return g; })), o.stone);
    st.name = '大殿踏步'; shadow(st); grp.add(st);
  }
  // 东西厢房（寮房）：硬山白墙，门窗朝院里
  for (const w of XZ.wings) {
    const h = createGableHouse({ width: 10, depth: 5, wallHeight: 3.2, roofHeight: 1.6, front: 'doorWindows', back: 'wall', wallColor: WHITE, base: 0.3, sink: 0.6, aged: 0.5, agedSeed: w.x > 0 ? 73 : 74, pier: false, sideWindows: true }, o.stone);
    h.position.set(w.x, Y + 0.3, w.z); h.rotation.y = w.x < 0 ? Math.PI / 2 : -Math.PI / 2; h.name = '厢房'; shadow(h); grp.add(h);
  }
  // 后楼：两层白墙楼，坐在靠山的条石台上（明信片墙中段那块高出来的白色屋身 [推测]）
  {
    const B = XZ.back, top = Y + B.terrace;
    const t = new THREE.Mesh(box(B.width + 2, B.terrace + 0.6, B.depth + 2.4, 0, top - (B.terrace + 0.6) / 2, B.z), o.stone); t.name = '后楼台'; shadow(t); grp.add(t);
    const sd = new THREE.Mesh(mergeGeometries([0, 1, 2, 3].map((k) => box(2.8, (k + 1) * 0.3, 0.35, 0, Y + ((k + 1) * 0.3) / 2, B.z - B.depth / 2 - 1.2 - 0.35 * (4 - k) + 0.175)).map((g) => { g.deleteAttribute('uv'); return g; })), o.stone);
    sd.name = '后楼台阶'; shadow(sd); grp.add(sd);
    const hall = createHall({ width: B.width, depth: B.depth, bays: 5, storeys: 2, storey1: 3.6, storey2: 3.2, upperInset: 0, skirtOver: 0.9, roofOver: 1.2, roofHeight: 3.0, lift: 0.5, front: 'lattice', back: 'wall', plainFront: ['win', 'wall', 'door', 'wall', 'win'], plainBack: ['wall', 'wall', 'wall', 'wall', 'wall'], upperPlain: true, upperWin: { front: 'all', back: 'alt' }, wallColor: WHITE, aged: 0.45, agedSeed: 75 });
    hall.position.set(0, top, B.z); hall.rotation.y = Math.PI; hall.name = '后楼'; shadow(hall); grp.add(hall);
  }
  // 树：院里两棵（高矮差一倍），院外山坡上几棵大树，湖边一棵柳
  {
    const bark = barkMaterial(), trees: { x: number; z: number; shape: string; h: number }[] = [
      { x: -8, z: 12, shape: 'big', h: 13 }, { x: 8.5, z: 15, shape: 'mid', h: 6.5 },
      { x: -27, z: 30, shape: 'broad', h: 18 }, { x: 28, z: 22, shape: 'mid', h: 11 }, { x: 14, z: 46, shape: 'big', h: 16 }, { x: -12, z: 47, shape: 'mid', h: 9 },
      { x: 17, z: 1.8, shape: 'willow', h: 9 },
    ];
    trees.forEach((t, i) => {
      const base = SHAPES[t.shape] ?? SHAPES.mid, k = t.h / base.height;
      const { trunk, leaves } = buildTree({ ...base, height: t.h, crownRadius: base.crownRadius * k, trunkRadius: base.trunkRadius * k * 1.3 }, 1300 + i * 13);
      const tree = new THREE.Group();
      if (trunk) tree.add(new THREE.Mesh(trunk, bark));
      tree.add(new THREE.Mesh(leaves, leafMaterial()));
      tree.position.set(t.x, ground(t.x, t.z) - 0.1, t.z); tree.rotation.y = i * 1.7; tree.name = '树'; shadow(tree); grp.add(tree);
    });
  }
  return grp;
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createGardenWall } from '../generators/gardenWall';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial, barkMaterial } from '../scene/vegetation';
import { stoneSlabTexture, meterUV } from './siteKit';
import { ashlarTexture } from './zhanggongci';
import { squareTileTexture } from '../generators/paving';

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
  hall: { z: 19.5, width: 13, depth: 10 }, // 12-06 往前挪 1.5 米：后面留出后门踏步和到后楼的甬道
  back: { z: 34.5, width: 15, depth: 8, terrace: 1.2 },
  wings: [{ x: -15.5, z: 13 }, { x: 15.5, z: 13 }],
};

export function createXizhaosi(o: { stone: THREE.Material; ground?: (x: number, z: number) => number; Y?: number; foundation?: boolean }): THREE.Group {
  const grp = new THREE.Group(); grp.name = '夕照寺';
  // 主地图（2026-12-06 "去 3D 的大图上先打个地基"）：Y 给寺址整平后的地面高；foundation 只放驳岸、石埠头、条石路、台基、踏步、后楼台、院子铺地（12-17 起青砖，原碎石）和甬道，房子、院墙、树后放
  const Y = o.Y ?? XZ.Y, FD = !!o.foundation, ground = o.ground ?? (() => Y), WHITE = '#d6d1c5';
  const shadow = (obj: THREE.Object3D) => obj.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
  // 石头质感（12-06 用户："甬道和房子的基座，应该是石头质感的，你现在完全是灰色的色块"）：台基、台壁、驳岸用条石错缝台壁（张公祠同一张），
  // 踏步、甬道、石埠头面用长条石铺面，院子满铺（12-06 用户："院子里怎么还是有外面的草地……要么铺砖，要么是那种碎石的"，先做碎石，12-17 改青砖，见下）
  const ashlar = new THREE.MeshStandardMaterial({ map: ashlarTexture(41), color: '#8d8a83', roughness: 0.95 });
  const slab = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(17), color: '#8e8a83', roughness: 0.93 });
  // 院子青砖（12-17 用户："地面画成青砖的地面"——原来的浅灰碎石逆光看一片白，宣传片 12 秒那个角度尤其明显）：
  // 方砖墁地（张公祠同一张贴图），颜色压得比张公祠深，反光压低，逆光也是灰的
  const brick = new THREE.MeshStandardMaterial({ map: squareTileTexture(), color: '#8a8984', roughness: 0.97, userData: { envScale: 0.3 } });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, scale = 1) => meterUV(new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(), scale);
  const mesh = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string) => { const m = new THREE.Mesh(mergeGeometries(parts), mat); m.name = name; shadow(m); grp.add(m); return m; };

  // 临湖条石驳岸（砌到水下 1.5）、门前石埠头（三级下到水面，长条石）、埠头到山门一段条石路
  {
    mesh([box(52, Y + 1.5, 0.8, 0, (Y - 1.5) / 2, 0.4)], ashlar, '驳岸');
    const st: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) st.push(box(5, Y + 1.5 - k * 0.33, 0.6, 0, (Y - k * 0.33 - 1.5) / 2, -0.3 - k * 0.6, 4)); // 每级砌到水下
    mesh(st, slab, '石埠头');
    const z0 = 0.8, z1 = XZ.gate.z - XZ.gate.depth / 2 - 0.9;
    mesh([box(3.2, 0.14, z1 - z0, 0, Y + 0.02, (z0 + z1) / 2, 4)], slab, '门前条石路');
  }
  // 山门：三开间白墙门屋，当中一樘门（关着），匾"夕照寺"（从右往左）。createHall 正面朝 +z，转 180° 朝湖
  {
    const G = XZ.gate, hall = createHall({ width: G.width, depth: G.depth, bays: 3, storeys: 1, storey1: 3.6, roofOver: 1.0, roofHeight: 2.4, lift: 0.35, front: 'lattice', back: 'lattice', plainFront: ['wall', 'door', 'wall'], plainBack: ['wall', 'door', 'wall'], plaque: '夕照寺', wallColor: WHITE, aged: 0.45, agedSeed: 71 });
    if (!FD) { hall.position.set(0, Y + 0.45, G.z); hall.rotation.y = Math.PI; hall.name = '山门'; shadow(hall); grp.add(hall); }
    mesh([box(G.width + 0.8, 0.9, G.depth + 0.8, 0, Y, G.z)], ashlar, '山门台基'); // 往下埋 0.45
    mesh([box(3.2, 0.3, 0.5, 0, Y + 0.15, G.z - G.depth / 2 - 0.65, 4), box(3.2, 0.3, 0.5, 0, Y + 0.15, G.z + G.depth / 2 + 0.65, 4)], slab, '山门踏步');
  }
  // 院墙：从山门东山墙绕院子一圈到西山墙，墙线走山门进深正中，两头各伸进山墙 0.1（规矩：院墙和山门不留缝）
  {
    const W = XZ.wall, gx = XZ.gate.width / 2 - 0.1;
    if (!FD) grp.add(createGardenWall({ path: [[gx, W.z0], [W.x, W.z0], [W.x, W.z1], [-W.x, W.z1], [-W.x, W.z0], [-gx, W.z0]], height: W.h, thick: 0.45, seed: 61, aged: 0.6 }, ground));
  }
  // 院子：院墙里面满铺青砖（比地面高 6 厘米；12-17 前是浅灰细碎石），中轴条石甬道（山门到大殿踏步，比砖面高 8 厘米）
  {
    const W = XZ.wall, t = 0.225, x0 = -W.x + t, x1 = W.x - t, z0 = W.z0 + t, z1 = W.z1 - t;
    const g = meterUV(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate(0, Y + 0.06, (z0 + z1) / 2), 1);
    const fl = new THREE.Mesh(g, brick); fl.receiveShadow = true; fl.name = '青砖铺地'; grp.add(fl);
    const a = XZ.gate.z + XZ.gate.depth / 2 + 0.9, b = XZ.hall.z - XZ.hall.depth / 2 - 1.4;
    mesh([box(2.2, 0.2, b - a, 0, Y + 0.04, (a + b) / 2, 4)], slab, '甬道');
  }
  // 大殿：三开间单檐，前面格扇门（关着），两山白墙，背面白墙当中开一樘门（通后楼）。殿名没有资料，不挂匾
  {
    const H = XZ.hall, hall = createHall({ width: H.width, depth: H.depth, bays: 3, storeys: 1, storey1: 4.6, roofOver: 1.4, roofHeight: 3.6, lift: 0.6, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'kanchuang'], plainBack: ['wall', 'door', 'wall'] /* 12-06 用户："大殿为什么没有后门？没有后门你怎么走到第二个房子里面去" */, wallColor: WHITE, aged: 0.4, agedSeed: 72 });
    if (!FD) { hall.position.set(0, Y + 0.75, H.z); hall.rotation.y = Math.PI; hall.name = '大殿'; shadow(hall); grp.add(hall); }
    mesh([box(H.width + 1.2, 1.2, H.depth + 1.2, 0, Y + 0.15, H.z)], ashlar, '大殿台基'); // 台面 Y+0.75，往下埋 0.45
    mesh([0, 1].map((k) => box(3.6, 0.25 * (k + 1) + 0.3, 0.4, 0, Y + 0.125 * (k + 1) - 0.15, H.z - H.depth / 2 - 0.6 - 0.8 + k * 0.4, 4)), slab, '大殿踏步');
    mesh([0, 1].map((k) => box(3.0, 0.25 * (k + 1) + 0.3, 0.4, 0, Y + 0.125 * (k + 1) - 0.15, H.z + H.depth / 2 + 0.6 + 0.8 - k * 0.4, 4)), slab, '大殿后门踏步');
    // 后门踏步到后楼台阶一段条石甬道
    const a2 = H.z + H.depth / 2 + 0.6 + 1.0, b2 = XZ.back.z - XZ.back.depth / 2 - 1.2 - 1.4;
    if (b2 > a2) mesh([box(2.2, 0.2, b2 - a2, 0, Y + 0.04, (a2 + b2) / 2, 4)], slab, '后院甬道');
  }
  // 东西厢房（寮房）：硬山白墙，门窗朝院里
  for (const w of XZ.wings) {
    if (FD) { mesh([box(5.8, 0.9, 10.8, w.x, Y - 0.15, w.z)], ashlar, '厢房台基'); continue; } // 地基：台明
    const h = createGableHouse({ width: 10, depth: 5, wallHeight: 3.2, roofHeight: 1.6, front: 'doorWindows', back: 'wall', wallColor: WHITE, base: 0.3, sink: 0.6, aged: 0.5, agedSeed: w.x > 0 ? 73 : 74, pier: false, sideWindows: true }, ashlar);
    h.position.set(w.x, Y + 0.3, w.z); h.rotation.y = w.x < 0 ? Math.PI / 2 : -Math.PI / 2; h.name = '厢房'; shadow(h); grp.add(h);
  }
  // 后楼：两层白墙楼，坐在靠山的条石台上（明信片墙中段那块高出来的白色屋身 [推测]）
  {
    const B = XZ.back, top = Y + B.terrace;
    mesh([box(B.width + 2, B.terrace + 0.6, B.depth + 2.4, 0, top - (B.terrace + 0.6) / 2, B.z)], ashlar, '后楼台');
    mesh([0, 1, 2, 3].map((k) => box(2.8, (k + 1) * 0.3 + 0.3, 0.35, 0, Y + ((k + 1) * 0.3) / 2 - 0.15, B.z - B.depth / 2 - 1.2 - 0.35 * (4 - k) + 0.175, 4)), slab, '后楼台阶');
    const hall = createHall({ width: B.width, depth: B.depth, bays: 5, storeys: 2, storey1: 3.6, storey2: 3.2, upperInset: 0, skirtOver: 0.9, roofOver: 1.2, roofHeight: 3.0, lift: 0.5, front: 'lattice', back: 'wall', plainFront: ['win', 'wall', 'door', 'wall', 'win'], plainBack: ['wall', 'wall', 'wall', 'wall', 'wall'], upperPlain: true, upperWin: { front: 'all', back: 'alt' }, wallColor: WHITE, aged: 0.45, agedSeed: 75 });
    if (!FD) { hall.position.set(0, top, B.z); hall.rotation.y = Math.PI; hall.name = '后楼'; shadow(hall); grp.add(hall); }
  }
  if (!FD) // 树：院里两棵（高矮差一倍），院外山坡上几棵大树，湖边一棵柳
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

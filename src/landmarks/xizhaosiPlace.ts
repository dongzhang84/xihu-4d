import * as THREE from 'three';
import { createXizhaosi, XZ } from './xizhaosi';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { meterUV } from './siteKit';
import { ashlarTexture } from './zhanggongci';

/**
 * 主地图放雷峰夕照寺（2026-12-06，用户审过 design/xizhaosi.html 设计稿 3："感觉可以了，你去 3D 的大图上先打个地基吧"）。
 * 位置：塔北脚伸进湖里的小岬（主地图现在的地形就是这个岬，协德堂在岬尖），寺贴岬的西北岸，驳岸临湖，正面朝西北、背靠夕照山（塔在东南约 250 米）。
 * 1937 年地图推出的点 (−198, 2793) 在今天填宽了的岬中间，离水八九十米，和明信片"湖边一道长白墙"对不上，所以往西北挪约 60 米到岸上。
 * 地面：寺址现在 2–5 米（高的多半是树冠算进了地形），整平到湖面上 2 米，四周 25 米 smoothstep 接回原地形；驳岸外面压到水下 1.5 米。
 */
export const XZ_PLACE = { o: [-262, 2737] as [number, number], rot: Math.PI / 4, Y: 2.0 };

export function placeXizhaosi(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[], stone: THREE.Material, opt: { foundation: boolean; grass: THREE.Material }): THREE.Group {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry, pa = geo.getAttribute('position') as THREE.BufferAttribute;
  const [ox, oz] = XZ_PLACE.o, c = Math.cos(XZ_PLACE.rot), s = Math.sin(XZ_PLACE.rot), Y = XZ_PLACE.Y;
  // 世界 → 本地（rotation.y = rot：world = (lx c + lz s, −lx s + lz c) + o）
  const toL = (x: number, z: number): [number, number] => { const dx = x - ox, dz = z - oz; return [dx * c - dz * s, dx * s + dz * c]; };
  const FX = XZ.wall.x + 14, FZ1 = XZ.wall.z1 + 14, R = 25; // 整平范围：院墙外 14 米（12.5 米格子的三角不会从院里冒上来），再 25 米接回
  // 驳岸里侧的草地面（白云庵平台同样做法，12-06）：主地形 12.5 米一格，驳岸是一条斜直线，外侧格点压到水下、里侧抬到岸高，
  // 中间的三角面两头插值，驳岸里侧好几米落到水面下（第一次截图驳岸东北头立在水里）。草地面和驳岸一样长，盖住这一带网格
  const PAD_X = 26, PAD_Z = 14;
  const ss = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  let changed = 0;
  const i0 = Math.floor((ox - 120 - mt.x0) / mt.cell), i1 = Math.ceil((ox + 120 - mt.x0) / mt.cell), j0 = Math.floor((oz - 120 - mt.z0) / mt.cell), j1 = Math.ceil((oz + 120 - mt.z0) / mt.cell);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * mt.nx + i, [lx, lz] = toL(pa.getX(k), pa.getZ(k)), h = pa.getY(k);
    let y = h;
    if (lz < 0.8) { if (Math.abs(lx) <= PAD_X + 1 && lz > -14) y = Math.min(h, -1.5); } // 驳岸外：湖（只到驳岸两头；原来压到 ±36 米，驳岸两头外面的岸削出一道陡坎，草地边露一道直坎，12-06）
    else if (lz < PAD_Z && Math.abs(lx) <= PAD_X) y = Y - 0.3; // 驳岸里侧草地面底下：压低 0.3，网格三角不从草地里钻出来
    else {
      const d = Math.max(0, Math.abs(lx) - FX, lz - FZ1); // 离整平范围的距离
      if (d < R) y = Y - 0.02 + (h - (Y - 0.02)) * ss(d / R);
    }
    if (Math.abs(y - h) > 0.01) { pa.setY(k, y); changed++; }
  }
  if (changed) { pa.needsUpdate = true; recomputeTerrainNormals(geo); }
  // 植被：整平范围加接回带里的随机树、灌木缩成 0
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
  let hid = 0;
  for (const vg of vegGroups) vg.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return; let hit = false;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
      if (Math.abs(p.x - ox) > 130 || Math.abs(p.z - oz) > 130) continue;
      const [lx, lz] = toL(p.x, p.z);
      if (lz > -16 && Math.abs(lx) < FX + R && lz < FZ1 + R) { o.setMatrixAt(i, zero); hit = true; hid++; }
    }
    if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  });
  const g = createXizhaosi({ stone, Y, foundation: opt.foundation });
  {
    // 12-17 门前湖边一条闪（用户："前面湖边……还在闪"）：草地原来从 z=0.4、整宽 2·PAD_X 铺，和临湖驳岸（z 0–0.8）、两头收头（宽 0.8）的顶面同在 Y，叠面。
    // 改成从驳岸后沿 z=0.8 起、两边让开收头，草地和条石顶面接缝不重叠
    const PW = 2 * (PAD_X - 0.8), PD = PAD_Z - 0.8;
    const pg = new THREE.PlaneGeometry(PW, PD).rotateX(-Math.PI / 2).translate(0, Y, (PAD_Z + 0.8) / 2);
    const uv = pg.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * PW) / 6, (uv.getY(k) * PD) / 6);
    const pad = new THREE.Mesh(pg, opt.grass); pad.receiveShadow = true; pad.name = '驳岸里侧草地'; g.add(pad); // 青砖院（12-17 前碎石）在 Y+0.06，高 6 厘米，不叠面
    // 驳岸两头往岸里拐的条石收头（白云庵平台三面驳岸同法）：草地平台两侧边砌到水下，不悬在两头外面斜下去的岸上（12-06 盖房子时看到草地边一道直坎）
    const T = 0.8, ends = [-1, 1].map((sx) => meterUV(new THREE.BoxGeometry(T, Y + 1.5, PAD_Z).translate(sx * (PAD_X - T / 2 + 0.0), (Y - 1.5) / 2, PAD_Z / 2).toNonIndexed(), 1));
    const rw = new THREE.Mesh(mergeGeometries(ends), new THREE.MeshStandardMaterial({ map: ashlarTexture(43), color: '#8d8a83', roughness: 0.95 }));
    rw.name = '驳岸收头'; rw.castShadow = true; rw.receiveShadow = true; g.add(rw);
  }
  g.position.set(ox, 0, oz); g.rotation.y = XZ_PLACE.rot;
  g.userData.terrainChanged = changed; g.userData.vegHidden = hid;
  return g;
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createStelePavilion, type PavilionParams } from '../generators/pavilion';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createGardenWall } from '../generators/gardenWall';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial } from '../scene/vegetation';

/**
 * 曲院风荷（1915）设计稿（2026-12-03，待审）：跨虹桥西头湖边的御碑亭；岳湖北岸一排白墙房子、临水白色矮栏、两层格窗楼、翘角小亭、驳岸、树。
 * 世界坐标；groundAt 给地面高度（预览页是平地）。参数 data/features/quyuan.json，调研 docs/调研/曲院风荷.md。
 */
export interface QuyuanData {
  shore: { line: [number, number][] };
  stelePavilion: { x: number; z: number; facing: [number, number]; params: PavilionParams };
  railing: { path: [number, number][]; height: number };
  buildings: { name: string; kind: 'hall' | 'house' | 'pavilion'; x: number; z: number; rot: number; hall?: HallParams; house?: GableHouseParams; params?: PavilionParams }[];
  walls: { path: [number, number][]; height: number }[];
  trees: { x: number; z: number; shape: string; h: number }[];
}

export function createQuyuan(d: QuyuanData, o: { groundAt: (x: number, z: number) => number; stone: THREE.Material }): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '曲院风荷';
  const g = o.groundAt;
  const white = new THREE.MeshStandardMaterial({ color: '#d4d0c6', roughness: 0.95 });

  // 驳岸：沿岸线一道块石墙，顶比地面高 0.1，往下砌到水下 1.5
  {
    const parts: THREE.BufferGeometry[] = [];
    const L = d.shore.line;
    for (let k = 0; k < L.length - 1; k++) {
      const [ax, az] = L[k], [bx, bz] = L[k + 1], len = Math.hypot(bx - ax, bz - az);
      let top = 0.3; for (let t = 0; t <= 1; t += 0.1) top = Math.max(top, g(ax + (bx - ax) * t, az + (bz - az) * t) + 0.1); // 驳岸顶取沿线地面最高处
      const b = new THREE.BoxGeometry(0.8, top + 1.5, len + 0.8);
      b.rotateY(Math.atan2(bx - ax, bz - az));
      b.translate((ax + bx) / 2, (top - 1.5) / 2, (az + bz) / 2);
      parts.push(b.toNonIndexed());
    }
    const m = new THREE.Mesh(mergeGeometries(parts), o.stone);
    m.castShadow = m.receiveShadow = true;
    m.name = '驳岸';
    grp.add(m);
  }
  // 临水白色矮栏：顺岸线走，方望柱约每 2 米一根，上下两道扶手，中间镂空花板（一格一格的白框）
  {
    const R = d.railing, H = R.height, parts: THREE.BufferGeometry[] = [];
    for (let s0 = 0; s0 < R.path.length - 1; s0++) {
      const [ax, az] = R.path[s0], [bx, bz] = R.path[s0 + 1], len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az);
      const at = (t: number) => [ax + (bx - ax) * t, az + (bz - az) * t] as const;
      const put = (geo: THREE.BufferGeometry, t: number, y: number) => { geo.rotateY(ang); const [x, z] = at(t); geo.translate(x, g(x, z) + y, z); parts.push(geo.toNonIndexed()); };
      const n = Math.max(1, Math.round(len / 2));
      for (let i = 0; i <= n; i++) put(new THREE.BoxGeometry(0.2, H + 0.15, 0.2), i / n, (H + 0.15) / 2);
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, tm = (t0 + t1) / 2, seg = len / n;
        put(new THREE.BoxGeometry(0.14, 0.1, seg), tm, H - 0.05); // 上扶手
        put(new THREE.BoxGeometry(0.14, 0.08, seg), tm, 0.12); // 下枋
        for (let k = 0; k < 3; k++) { // 花板：三个空心方框
          const tt = t0 + ((k + 0.5) / 3) * (t1 - t0), w = seg / 3 - 0.12, hh = H - 0.35;
          for (const [sw, sh, dy, dz] of [[0.06, 0.05, hh / 2, 0], [0.06, 0.05, -hh / 2, 0], [0.06, hh, 0, w / 2], [0.06, hh, 0, -w / 2]] as const) {
            const bx2 = new THREE.BoxGeometry(sw, sh, dz === 0 ? w : 0.05);
            bx2.translate(0, 0, dz);
            put(bx2, tt, 0.2 + hh / 2 + dy + 0.02);
          }
        }
      }
    }
    const m = new THREE.Mesh(mergeGeometries(parts), white);
    m.castShadow = true;
    m.name = '临水白色矮栏';
    grp.add(m);
  }
  // 房子
  // 坡上的房子：地基按四个角（和中心）地面的最高处定，往下伸到最低处以下（2026-12-03 放进主地图，岸边是陡坎）
  const footprint = (x: number, z: number, w: number, dp: number, rotDeg: number) => {
    const c = Math.cos(THREE.MathUtils.degToRad(rotDeg)), sn = Math.sin(THREE.MathUtils.degToRad(rotDeg)), hs: number[] = [g(x, z)];
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const lx = (u * w) / 2, lz = (v * dp) / 2; hs.push(g(x + lx * c + lz * sn, z - lx * sn + lz * c)); }
    return { hi: Math.max(...hs), lo: Math.min(...hs) };
  };
  for (const b of d.buildings) {
    let obj: THREE.Object3D, y: number;
    if (b.kind === 'hall') {
      const f = footprint(b.x, b.z, b.hall!.width + 1, b.hall!.depth + 1, b.rot);
      obj = createHall(b.hall!); y = f.hi + 0.4;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(b.hall!.width + 0.8, f.hi + 0.4 - (f.lo - 0.6), b.hall!.depth + 0.8), o.stone); // 台明
      plinth.position.set(b.x, (f.hi + 0.4 + f.lo - 0.6) / 2, b.z); plinth.rotation.y = THREE.MathUtils.degToRad(b.rot); plinth.castShadow = plinth.receiveShadow = true;
      grp.add(plinth);
    } else if (b.kind === 'house') {
      const f = footprint(b.x, b.z, b.house!.width, b.house!.depth, b.rot);
      obj = createGableHouse({ ...b.house!, base: 0.4, sink: f.hi - f.lo + 0.8 }, o.stone); y = f.hi + 0.4;
    } else {
      const f = footprint(b.x, b.z, b.params!.span + 2, b.params!.span + 2, b.rot);
      obj = createStelePavilion(b.params!, f.lo - 0.6, f.hi, { stone: (o.stone as THREE.MeshStandardMaterial).map ?? new THREE.Texture(), stoneMat: o.stone }); obj.position.set(b.x, 0, b.z); obj.rotation.y = THREE.MathUtils.degToRad(b.rot); obj.name = b.name; grp.add(obj); continue;
    }
    obj.position.set(b.x, y, b.z);
    obj.rotation.y = THREE.MathUtils.degToRad(b.rot);
    obj.name = b.name;
    obj.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
    grp.add(obj);
  }
  for (const w of d.walls) grp.add(createGardenWall({ path: w.path, height: w.height, thick: 0.35, seed: 41, aged: 0.6 }, g));
  // 御碑亭（碑面朝湖、台阶朝湖）
  {
    const sp = d.stelePavilion, [fx, fz] = sp.facing, f = footprint(sp.x, sp.z, sp.params.span + 2.5, sp.params.span + 2.5, 0);
    const pav = createStelePavilion(sp.params, f.lo - 0.6, f.hi, { stone: (o.stone as THREE.MeshStandardMaterial).map ?? new THREE.Texture(), stoneMat: o.stone });
    pav.position.set(sp.x, 0, sp.z);
    pav.rotation.y = Math.atan2(-fz, fx);
    pav.name = '曲院风荷御碑亭';
    grp.add(pav);
  }
  // 树
  const bark = new THREE.MeshStandardMaterial({ color: '#4a3f35', roughness: 0.95, userData: { vege: true } });
  d.trees.forEach((t, i) => {
    const base = SHAPES[t.shape] ?? SHAPES.mid, k = t.h / base.height;
    const { trunk, leaves } = buildTree({ ...base, height: t.h, crownRadius: base.crownRadius * k, trunkRadius: base.trunkRadius * k }, 700 + i * 13);
    const tree = new THREE.Group();
    if (trunk) tree.add(new THREE.Mesh(trunk, bark));
    tree.add(new THREE.Mesh(leaves, leafMaterial()));
    tree.position.set(t.x, g(t.x, t.z) - 0.1, t.z);
    tree.traverse((m) => { if (m instanceof THREE.Mesh) m.castShadow = true; });
    grp.add(tree);
  });
  return grp;
}

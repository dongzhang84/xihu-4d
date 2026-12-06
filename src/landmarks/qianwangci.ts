import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createGardenWall } from '../generators/gardenWall';
import { createStonePath } from '../generators/stonePath';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial, barkMaterial } from '../scene/vegetation';
import { slabTexture } from '../generators/courtyard';

/**
 * 钱王祠（表忠观），约 1915 年（2026-12-03 设计稿，按 1928 年 1:5000《杭州市近旁图·吴山》；考据 docs/research/钱王祠.md）。
 * 本地坐标：原点 = 山门前墙线中点，Z 沿中轴往里，X 横向（往里看左手为正 = 北侧；three.js 面朝 +Z 时 +X 在左手），y = 0 地面。
 */
export interface QianwangciData {
  wall: { path: [number, number][]; height: number; aged: number };
  bazi: { inner: number; outer: [number, number]; height: number };
  innerWalls: { path: [number, number][]; height: number }[];
  gate: { x: number; z: number; house: GableHouseParams; plaque?: string };
  halls: { name: string; x: number; z: number; rot: number; hall?: HallParams; house?: GableHouseParams; terrace?: number }[];
  paths: { width: number; lines: [number, number][][] };
  sidePaths?: { width: number; lines: [number, number][][] };
  trees: { x: number; z: number; shape: string; h: number }[];
  /** 后门（12-06：朝南山路开的墙门——构件库院墙的墙门：门垛、一对木门、两坡瓦门头，屋脊顺墙）；width = 门洞宽；approach = 门外甬道（主场景里按地形铺，见 main.ts） */
  backGate?: { x: number; z: number; width: number; approach: { width: number; lines: [number, number][][] } };
}

const WALL = '#d8d3c7';

/** 匾：深色底、金色字。text 按阅读顺序给，画的时候从右往左排（第一个字在最右边） */
function plaqueTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2c2a26'; g.fillRect(0, 0, 256, 96);
  g.strokeStyle = '#8a6d3b'; g.lineWidth = 6; g.strokeRect(4, 4, 248, 88);
  g.fillStyle = '#c9a75c'; g.font = '600 60px "Songti SC", "STSong", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = [...text], step = 220 / chars.length; // 匾额一律从右往左写：第一个字在最右边（12-03 用户：所有匾额从右向左写）
  chars.forEach((ch, i) => g.fillText(ch, 128 + 110 - step * (i + 0.5), 50));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createQianwangci(D: QianwangciData, o: { stone: THREE.Material; paving?: THREE.Material }): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '钱王祠';
  const ground = () => 0;
  const shadow = (obj: THREE.Object3D) => obj.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });

  // 院墙（外圈）、院里分隔墙
  const B = D.backGate, gates = B ? [{ a: [B.x - B.width / 2, B.z] as [number, number], b: [B.x + B.width / 2, B.z] as [number, number] }] : undefined;
  grp.add(createGardenWall({ path: D.wall.path, height: D.wall.height, thick: 0.45, seed: 71, color: WALL, aged: D.wall.aged, gates }, ground));
  D.innerWalls.forEach((w, i) => grp.add(createGardenWall({ path: w.path, height: w.height, thick: 0.4, seed: 72 + i, color: WALL, aged: D.wall.aged }, ground)));
  // 山门八字墙：从山门两边斜着往外、往前伸（今天留下的原物就是这道墙）
  for (const s of [-1, 1]) {
    grp.add(createGardenWall({ path: [[s * D.bazi.inner, 0], [s * D.bazi.outer[0], D.bazi.outer[1]]], height: D.bazi.height, thick: 0.6, seed: 80 + s, color: WALL, aged: 0.4 }, ground));
  }
  // 山门：三间硬山，前后门关着（1929 照片门屋硬山）；门上挂匾
  {
    const G = D.gate, h = createGableHouse({ ...G.house, wallColor: WALL, base: 0.45, sink: 0.6 }, o.stone);
    h.position.set(G.x, 0, G.z); h.rotation.y = Math.PI; h.name = '山门'; shadow(h); grp.add(h);
    if (G.plaque) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.95), new THREE.MeshStandardMaterial({ map: plaqueTexture(G.plaque), roughness: 0.7 }));
      pl.position.set(G.x, G.house.wallHeight - 1.0, G.z - G.house.depth / 2 - 0.06); /* 匾顶比墙顶低 0.525（12-03 用户：山门屋檐上一条白线——匾顶高过墙顶、从檐下戳出瓦面，W02。墙从地面 0 算起，台基 base 不加在墙上；第一次改时多加了 0.45，还是戳出） */ pl.rotation.y = Math.PI; pl.name = '山门匾'; grp.add(pl);
    }
  }
  // 殿（歇山，带月台）和厢房（硬山）
  for (const h of D.halls) {
    let obj: THREE.Object3D;
    const r = THREE.MathUtils.degToRad(h.rot);
    if (h.hall) {
      const T = h.terrace ?? 0.5;
      const pl = new THREE.Mesh(new THREE.BoxGeometry(h.hall.width + 1.2, T, h.hall.depth + 1.2), o.stone);
      pl.position.set(h.x, T / 2, h.z); pl.rotation.y = r; shadow(pl); grp.add(pl);
      // 殿前月台 + 中间踏步
      const fwd = new THREE.Vector3(Math.sin(r), 0, Math.cos(r)), dd = h.hall.depth / 2 + 0.6;
      const pt = new THREE.Mesh(new THREE.BoxGeometry(h.hall.width * 0.6, T - 0.05, 4), o.stone);
      pt.position.set(h.x + fwd.x * (dd + 2), (T - 0.05) / 2, h.z + fwd.z * (dd + 2)); pt.rotation.y = r; shadow(pt); grp.add(pt);
      const n = Math.max(2, Math.round(T / 0.16));
      for (let k = 0; k < n; k++) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(3.2, (T * (n - k)) / n, 0.32), o.stone);
        const dz = dd + 4 + 0.16 + k * 0.32;
        st.position.set(h.x + fwd.x * dz, (T * (n - k)) / n / 2, h.z + fwd.z * dz); st.rotation.y = r; shadow(st); grp.add(st);
      }
      obj = createHall({ ...h.hall, wallColor: WALL });
      obj.position.set(h.x, T, h.z);
    } else {
      obj = createGableHouse({ ...h.house!, wallColor: WALL, base: 0.35, sink: 0.6 }, o.stone);
      obj.position.set(h.x, 0, h.z);
    }
    obj.rotation.y = r; obj.name = h.name; shadow(obj); grp.add(obj);
  }
  // 院里铺地（12-03 用户："里面是草地吗，一般应该是铺砖吧？"）：院墙里整片小块石板错缝（同净慈寺庭院，courtyard.ts slabTexture，一张 4 米），
  // 偏浅偏黄；中轴甬道是深色条石，和院子区分开。院墙外仍是草地。依据：江南祠庙院落一般石板、方砖铺地；1928 年图院墙里没有草地符号 [推测]
  const xs = D.wall.path.map((q) => q[0]), zs = D.wall.path.map((q) => q[1]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), bz0 = Math.min(...zs), bz1 = Math.max(...zs);
  {
    const w = bx1 - bx0, d = bz1 - bz0, g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
    g.translate((bx0 + bx1) / 2, 0.03, (bz0 + bz1) / 2); /* 铺地顶 0.03；甬道、小径顶 0.10，树池土面 0.09（12-03 用户：地砖闪烁——原来铺地 0.02、甬道 0.03、树池 0.035，只差 1 厘米；Z01 至少错开 5 厘米） */
    const uv = g.getAttribute('uv') as THREE.BufferAttribute, pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, pos.getX(k) / 4, pos.getZ(k) / 4);
    const floor = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: slabTexture(), color: '#c9c3b6', roughness: 0.95 }));
    floor.receiveShadow = true; floor.name = '院里铺地'; grp.add(floor);
  }
  // 院里的树长在方形树池里：2.4 米见方的土面 + 一圈矮石沿
  const soil = new THREE.MeshStandardMaterial({ color: '#4a3d2e', roughness: 1 }), curbs: THREE.BufferGeometry[] = [];
  for (const t of D.trees) {
    if (t.x < bx0 || t.x > bx1 || t.z < bz0 || t.z > bz1) continue;
    const pit = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), soil);
    pit.position.set(t.x, 0.09, t.z); pit.receiveShadow = true; grp.add(pit);
    for (const [dx, dz, w, d] of [[0, -1.25, 2.7, 0.2], [0, 1.25, 2.7, 0.2], [-1.25, 0, 0.2, 2.3], [1.25, 0, 0.2, 2.3]]) curbs.push(new THREE.BoxGeometry(w, 0.2, d).translate(t.x + dx, 0.1, t.z + dz));
  }
  if (curbs.length) { const m = new THREE.Mesh(mergeGeometries(curbs), o.stone); m.name = '树池'; shadow(m); grp.add(m); }
  // 中轴甬道（宽石板）、旁边小径
  const pave = o.paving ?? o.stone;
  { const m = createStonePath(D.paths.lines, D.paths.width, () => 0.07, pave); if (m) { m.name = '中轴甬道'; grp.add(m); } }
  if (D.sidePaths) { const m = createStonePath(D.sidePaths.lines, D.sidePaths.width, () => 0.07, pave); if (m) { m.name = '小径'; grp.add(m); } }
  // 大树
  const bark = barkMaterial();
  D.trees.forEach((t, i) => {
    const base = SHAPES[t.shape] ?? SHAPES.mid, k = t.h / base.height;
    const { trunk, leaves } = buildTree({ ...base, height: t.h, crownRadius: base.crownRadius * k, trunkRadius: base.trunkRadius * k * 1.3 }, 1300 + i * 13);
    const tree = new THREE.Group();
    if (trunk) tree.add(new THREE.Mesh(trunk, bark));
    tree.add(new THREE.Mesh(leaves, leafMaterial()));
    tree.position.set(t.x, -0.1, t.z); tree.rotation.y = i * 1.3; shadow(tree); grp.add(tree);
  });
  return grp;
}

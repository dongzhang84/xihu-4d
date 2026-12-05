import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { createStelePavilion } from '../generators/pavilion';
import { createGardenWall } from '../generators/gardenWall';
import { createCorridor } from '../generators/corridor';
import { createTaihuStone } from '../generators/taihuStone';
import { buildSpeciesTree, speciesLeafTexture, SPECIES, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import type { YueData, YueMats, yueGround } from './yuewang';

/**
 * 文澜阁（孤山南麓，1880 光绪重建，约 1915；2026-12-04 设计稿 design/wenlange.html，独立页面，不进主地图）。
 * 考据 docs/research/文澜阁.md，数据 data/features/wenlange.json。地基用岳王庙那一套（yuewang.ts）。
 * 中轴自南而北：临湖大门、垂花门、狮象群假山（山洞、山上亭）、御座房、大池和仙人峰、月台、文澜阁（两层重檐，“文瀾閣”匾）。
 * 东边：东南碑亭、太乙分青室、御碑亭（隔墙月门）；西边：曲廊。
 * 坐标：x = u（顺孤山路朝东）、z = v（朝湖），y = 标高。
 */
type Named = { name: string; c: [number, number]; hall: HallParams };
export interface WenlanData {
  gate: Named; chuihua: Named; yuzuo: Named; hall: Named;
  side: { name: string; c: [number, number]; kind: 'pav' | 'hall'; hall?: HallParams }[];
  corridor: { name: string; path: [number, number][] };
  rockery: { rocks: [number, number, number][]; cave: { u: number; v: number; w: number; h: number }; ting: { c: [number, number]; h: number } };
  xianrenfeng: { c: [number, number]; h: number };
  trees: { kind: Species; c: [number, number]; h: number }[];
}
const WALL = '#d6d1c4';
/** 用到的太湖石（高度、种子）：生成前要 await prebuildTaihu(这张单子)（踩坑 P05） */
export function wenlangeRocks(D: WenlanData): [number, number][] {
  const R = D.rockery;
  return [...R.rocks.map(([, , h], i) => [h, 700 + i * 13] as [number, number]), [1.4, 941], [R.cave.h + 0.3, 949], [R.cave.h + 0.3, 951], [D.xianrenfeng.h, 1880]];
}

export function createWenlange(D: YueData & WenlanData, M: YueMats, G: ReturnType<typeof yueGround>): THREE.Group {
  const grp = new THREE.Group(); grp.name = '文澜阁';
  const baseTop = (name: string, c: [number, number]) => { const b = D.bases.find((q) => q.name === name); return G.ground(c[0], c[1]) + (b ? b.h : 0); };
  const place = (o: THREE.Object3D, h: Named) => { o.position.set(h.c[0], baseTop(h.name, h.c), h.c[1]); o.name = h.name; grp.add(o); };

  // 院墙
  D.walls.forEach((w, i) => {
    const wall = createGardenWall({ path: w.path, height: w.h, thick: 0.4, seed: 500 + i, color: WALL, aged: 0.5, footAtMin: true, gates: w.gates?.map(([a, b]) => ({ a, b })) }, (u, v) => G.ground(u, v));
    wall.name = w.name; grp.add(wall);
  });
  // 中轴建筑
  place(createHall({ ...D.gate.hall, wallColor: WALL }), D.gate);
  place(createHall({ ...D.chuihua.hall, wallColor: WALL }), D.chuihua);
  place(createHall({ ...D.yuzuo.hall, wallColor: WALL }), D.yuzuo);
  // 文澜阁：木作墨绿（今按记载恢复的绿色主调；1915 年老照片是黑白的，色相 [推测]）
  place(createHall({ ...D.hall.hall, woodColor: '#3e4f43', wallColor: WALL }), D.hall);

  // 东侧碑亭、太乙分青室
  const wallTex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/stone/wall.jpg`); wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping; wallTex.colorSpace = THREE.SRGBColorSpace;
  for (const s of D.side) {
    const y = baseTop(s.name, s.c);
    if (s.kind === 'pav') {
      const p = createStelePavilion({ sides: 4, span: 3.4, columnHeight: 3.0, overhang: 1.0, roofHeight: 2.0, baseHeight: 0.05, steps: false, content: 'stele', steleFront: true }, y - 0.5, y - 0.05, { stone: wallTex });
      p.rotation.y = Math.PI / 2; // 碑面朝南（+v）
      p.position.set(s.c[0], 0, s.c[1]); p.name = s.name; grp.add(p);
    } else { const h = createHall({ ...s.hall!, wallColor: WALL }); h.position.set(s.c[0], y, s.c[1]); h.name = s.name; grp.add(h); }
  }
  // 西侧曲廊
  { const c = D.corridor, cor = createCorridor({ path: c.path, width: 2.0, height: 2.6, roofHeight: 0.9 }); cor.position.y = G.ground(c.path[0][0], c.path[0][1]) + 0.05; cor.name = c.name; grp.add(cor); }

  // 狮象群假山：一排太湖石，正中留山洞（上面横一块石梁），西峰上一座小亭（趣亭）
  {
    const R = D.rockery;
    R.rocks.forEach(([u, v, h], i) => { const st = createTaihuStone(h, 700 + i * 13); st.position.set(u, G.ground(u, v) - 0.15, v); st.rotation.y = i * 1.91; st.name = '假山石'; grp.add(st); });
    const C = R.cave, y = G.ground(C.u, C.v);
    const lintel = createTaihuStone(1.4, 941); lintel.scale.set(1.9, 0.7, 1.3); lintel.position.set(C.u, y + C.h, C.v); lintel.name = '山洞石梁'; grp.add(lintel);
    for (const s of [-1, 1]) { const jamb = createTaihuStone(C.h + 0.3, 950 + s); jamb.position.set(C.u + s * (C.w / 2 + 0.7), y - 0.1, C.v); grp.add(jamb); }
    const T = R.ting, ty = G.ground(T.c[0], T.c[1]) + T.h - 0.6;
    const ting = createStelePavilion({ sides: 6, span: 2.4, columnHeight: 2.3, overhang: 0.7, roofHeight: 1.6, baseHeight: 0.2, steps: false, content: 'none' }, ty - 1.2, ty, { stone: wallTex });
    ting.position.set(T.c[0], 0, T.c[1]); ting.name = '假山上亭'; grp.add(ting);
  }
  // 仙人峰：池中一峰独耸
  { const X = D.xianrenfeng, st = createTaihuStone(X.h, 1880); st.position.set(X.c[0], D.pools[0].bottom - 0.1, X.c[1]); st.name = '仙人峰'; grp.add(st); }
  // 池岸石栏杆：沿池边一圈望柱 + 栏板（阁前月台临池，石栏围岸 [照片]）
  {
    const P = D.pools[0], poly = P.poly!, parts: THREE.BufferGeometry[] = [], y = G.ground(poly[0][0], poly[0][1]) + 0.05;
    for (let i = 0; i < poly.length; i++) {
      const [a, b] = [poly[i], poly[(i + 1) % poly.length]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.6)), ang = Math.atan2(b[0] - a[0], b[1] - a[1]);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n, x0 = a[0] + (b[0] - a[0]) * t0, z0 = a[1] + (b[1] - a[1]) * t0, xm = a[0] + (b[0] - a[0]) * (t0 + t1) / 2, zm = a[1] + (b[1] - a[1]) * (t0 + t1) / 2;
        parts.push(new THREE.BoxGeometry(0.16, 0.85, 0.16).translate(x0, y + 0.42, z0));
        parts.push(new THREE.BoxGeometry(0.1, 0.45, L / n - 0.16).rotateY(ang).translate(xm, y + 0.32, zm));
        parts.push(new THREE.BoxGeometry(0.14, 0.08, L / n - 0.1).rotateY(ang).translate(xm, y + 0.66, zm));
      }
    }
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(parts), M.stone), { name: '池岸石栏' }));
  }
  // 树
  {
    const bark = barkMaterial(), mats = new Map<string, THREE.Material>();
    D.trees.forEach((t, i) => {
      const [u, v] = t.c, y = G.ground(u, v), tree = new THREE.Group();
      if (!mats.has(t.kind)) mats.set(t.kind, createLeafMaterial(SPECIES[t.kind].tint, speciesLeafTexture(t.kind)));
      const { trunk, leaves } = buildSpeciesTree(t.kind, 4100 + i * 37, { height: t.h, detail: 'high' });
      tree.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(t.kind)!));
      tree.position.set(u, y - 0.1, v); tree.rotation.y = i * 2.3; tree.name = `树·${t.kind}`; grp.add(tree);
    });
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

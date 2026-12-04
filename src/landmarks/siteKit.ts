import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { buildTree, SHAPES } from '../generators/tree';
import { barkMaterial, createLeafMaterial, leafMaterial } from '../scene/vegetation';

/**
 * 景点里常用的小件（2026-12-04 刘庄、灵隐寺起用）：台阶、台阶两边的实心栏板、厅堂 + 台明 + 台阶、贴地树。
 * 叠面（Z01）在这里就处理好：台阶是一整块挤出体（侧面一张，不是一级一个盒子，相邻盒子侧面同平面）；最上一级比台明低一级，最下一级比地面高一级。
 */
type P2 = [number, number];

/**
 * 一段台阶：从 u = 0（台明 / 高台边）往 +z 走下去，hi 是上面的面高，lo 是下面的地面高，宽 w（x 向居中）。
 * 每级高 ≤ rise、踏面 tread；第一级踏面比 hi 低一级、最后一级比 lo 高一级（都不和上下的面同高）；底下埋到 lo − bury。
 * 返回几何和水平长度（run）。
 */
export function stairsGeo(w: number, hi: number, lo: number, tread = 0.32, rise = 0.16, bury = 0.4): { geo: THREE.BufferGeometry; run: number } {
  const n = Math.max(2, Math.ceil((hi - lo) / rise)), h = (hi - lo) / n;
  const sh = new THREE.Shape();
  sh.moveTo(0, lo - bury); sh.lineTo(0, hi - h);
  for (let i = 0; i < n - 1; i++) { sh.lineTo((i + 1) * tread, hi - (i + 1) * h); if (i < n - 2) sh.lineTo((i + 1) * tread, hi - (i + 2) * h); }
  sh.lineTo((n - 1) * tread, lo - bury); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false });
  // 形状在 xy（x = 往外走的距离 u），挤出沿 z；转成：u → +z，宽 → x
  g.translate(0, 0, -w / 2); g.rotateY(-Math.PI / 2);
  return { geo: g, run: (n - 1) * tread };
}

/** 台阶两边的实心石栏板（顺坡）+ 方望柱带柱帽：照刘庄 Ar01-033 门亭前的石阶 */
export function stairParapets(w: number, hi: number, lo: number, run: number, t = 0.22, h = 0.75): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape(); sh.moveTo(0, lo - 0.3); sh.lineTo(0, hi + h); sh.lineTo(run, lo + h); sh.lineTo(run, lo - 0.3); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.translate(0, 0, -t / 2); g.rotateY(-Math.PI / 2); g.translate(s * (w / 2 + t / 2), 0, 0);
    parts.push(g.toNonIndexed());
    for (const [u, y] of [[0.12, hi], [run - 0.05, lo]] as const) { // 望柱：比栏板宽 6 厘米、高 25 厘米，柱帽再宽一圈
      parts.push(new THREE.BoxGeometry(t + 0.06, h + 0.55, t + 0.06).translate(s * (w / 2 + t / 2), y + (h + 0.55) / 2 - 0.3, u).toNonIndexed());
      parts.push(new THREE.BoxGeometry(t + 0.14, 0.1, t + 0.14).translate(s * (w / 2 + t / 2), y + h + 0.3, u).toNonIndexed());
    }
  }
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }))!;
}

/**
 * 厅堂 + 台明 + 台阶（本地坐标：正面朝 +z，原点在台明底下地面中心，地面 y = 0）。
 * 台明每边比墙宽 0.3（有外廊时比廊柱宽 0.3），高 plinth；台明顶面另放一块 6 厘米石板（比台明边多出 2 厘米，顶面不和台明盒子顶面同高）。
 * steps：'front' 只正面，'both' 前后都有；台阶宽 stepW（不给 = 面阔的 0.4，最多 6 米）。
 */
export function hallOnPlinth(hp: HallParams, o: { plinth?: number; steps?: 'front' | 'both' | 'none'; stepW?: number; stone: THREE.Material; floor?: THREE.Material; name?: string; noHall?: boolean }): THREE.Group {
  const g = new THREE.Group(); g.name = o.name ?? '殿';
  const ph = o.plinth ?? 0.6, ver = hp.veranda ?? 0, PW = hp.width + 2 * ver + 0.6, PD = hp.depth + 2 * ver + 0.6;
  if (!o.noHall) { const hall = createHall(hp); hall.position.y = ph; if (o.name) hall.name = o.name; g.add(hall); } /* noHall：只要台明和台阶（先打地基那一版） */
  const base = new THREE.Mesh(new THREE.BoxGeometry(PW, ph - 0.06 + 1.0, PD).translate(0, (ph - 0.06 - 1.0) / 2, 0), o.stone); base.name = '台明'; g.add(base);
  const top = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.04, 0.06, PD + 0.04).translate(0, ph - 0.03, 0), o.floor ?? o.stone); top.name = '台明面'; g.add(top);
  const sw = o.stepW ?? Math.min(6, hp.width * 0.4);
  const st = stairsGeo(sw, ph, 0);
  const parts: THREE.BufferGeometry[] = [];
  if ((o.steps ?? 'front') !== 'none') parts.push(st.geo.clone().translate(0, 0, PD / 2 + 0.02));
  if (o.steps === 'both') parts.push(st.geo.clone().rotateY(Math.PI).translate(0, 0, -PD / 2 - 0.02));
  if (parts.length) { const m = new THREE.Mesh(mergeGeometries(parts), o.stone); m.name = '台阶'; g.add(m); }
  g.userData.footprint = { w: PW, d: PD, run: st.run };
  g.traverse((q) => { if (q instanceof THREE.Mesh) { q.castShadow = true; q.receiveShadow = true; } });
  return g;
}

/** 一棵树（tree.ts 的形状），落在 groundAt 上（埋 5 厘米） */
let bark: THREE.Material | null = null;
export function treeAt(kind: keyof typeof SHAPES, seed: number, s: number, x: number, z: number, y: number, tint?: string): THREE.Group {
  bark ??= barkMaterial();
  const { trunk, leaves } = buildTree(SHAPES[kind], seed);
  const t = new THREE.Group();
  if (trunk) t.add(new THREE.Mesh(trunk, bark));
  t.add(new THREE.Mesh(leaves, tint ? createLeafMaterial(tint) : leafMaterial()));
  t.scale.setScalar(s); t.rotation.y = seed * 1.3; t.position.set(x, y - 0.05, z);
  t.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  return t;
}

/** 折线往外偏 d（左手法向，(−dz, dx)），端点按相邻两段的平均法向 */
export function offsetLine(p: P2[], d: number): P2[] {
  return p.map((q, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [q[0] - ((b[1] - a[1]) / l) * d, q[1] + ((b[0] - a[0]) / l) * d];
  });
}

/**
 * 沿折线的条石驳岸：一整条挤出（顶面 + 朝外的立面 + 两头端面），顶 y = top，砌到 bottom。外侧 = 左手法向一侧（side = 1）或右手（−1）。
 * 一整个网格，转角不叠（不是一段一个盒子）。
 */
export function embankment(p: P2[], width: number, top: number, bottom: number, side: 1 | -1): THREE.BufferGeometry {
  const inner = p, outer = offsetLine(p, side * width);
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i + 1 < p.length; i++) {
    const i0 = [inner[i][0], top, inner[i][1]], i1 = [inner[i + 1][0], top, inner[i + 1][1]], o0 = [outer[i][0], top, outer[i][1]], o1 = [outer[i + 1][0], top, outer[i + 1][1]];
    quad(i0, i1, o1, o0); // 顶面
    quad(o0, o1, [o1[0], bottom, o1[2]], [o0[0], bottom, o0[2]]); // 外立面
  }
  for (const k of [0, p.length - 1]) { const i0 = [inner[k][0], top, inner[k][1]], o0 = [outer[k][0], top, outer[k][1]]; quad(i0, o0, [o0[0], bottom, o0[2]], [i0[0], bottom, i0[2]]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

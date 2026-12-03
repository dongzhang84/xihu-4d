import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createTaihuStone } from '../generators/taihuStone';
import { createBeamBridge, type BeamBridgeParams } from '../generators/beamBridge';
import { createFlatBridge } from '../generators/flatBridge';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial } from '../scene/vegetation';
import { createRoundWindow } from './roundWindow';
import { buildIslandLand } from './santanLand';
import { createStelePavilion } from '../generators/pavilion';

/**
 * 花港观鱼（约 1915 年）和玉带桥的拼装。参数在 data/features/huagang.json、yudaiqiao.json，依据见 docs/research/花港观鱼.md、玉带桥.md。
 * 只用构件库的构件：杭州厅堂（碑亭）、硬山白墙房子、太湖石、多孔石梁桥、树。
 */
type XZ = { x: number; z: number };
export interface HuagangData {
  ground: number;
  pavilion: XZ & { facing: [number, number]; width: number; depth: number; hall: Omit<HallParams, 'width' | 'depth'>; windowR: number; door: 'front' | 'back'; stele?: { base: number[]; body: number[]; head: number[] } };
  houses: (XZ & { name: string; facing: [number, number]; house?: GableHouseParams; hall?: HallParams })[];
  rocks: (XZ & { height: number; seed: number })[];
  walls: { path: [number, number][]; height: number; broken?: number[] }[];
  paths: { path: [number, number][]; width: number }[];
  stakes: { path: [number, number][]; spacing: number; height: number; base?: number };
  trees: (XZ & { shape: string; scale: number })[];
  /** H1-1 古鱼池（OSM 轮廓）：水面高、池外平地高、压顶宽、池外平地宽 */
  estates?: {
    cangshan: XZ & { name: string; sides: number; span: number; rock: XZ & { height: number; seed: number } };
    jiang: XZ & { name: string; facing: [number, number]; width: number; depth: number; hall: Omit<HallParams, 'width' | 'depth'>; wall: { path: [number, number][]; gate: [number, number][]; height: number } };
  };
  fishPond?: { ring: [number, number][]; water: number; ground: number; coping: number; landBuffer: number };
  dingxiang: { path: [number, number][]; width: number; deckY: number; rail: 'stone' | 'wood' };
}

export interface Ctx {
  heightAt: (x: number, z: number) => number;
  stone: THREE.Material; // 条石（台基、路）
  wallStone: THREE.Material; // 块石墙
  /** 草地贴图（池外平地用） */
  grass?: THREE.Texture;
  /** 落岸用：陆地（地形、苏堤堤面）返回地面高，水返回 null（定香桥两头砌桥台，R2-2） */
  landAt?: (x: number, z: number) => number | null;
}

const rot = (x: number, z: number, f: [number, number]) => Math.atan2(f[0] - x, f[1] - z); // 正面（+z）朝 f 点

export function createHuagang(d: HuagangData, c: Ctx): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '花港观鱼';
  const G = d.ground;
  // 一块地面的高低：坡地上建筑按最高点放（台基不埋进坡里），台基往下伸到最低点以下
  const range = (x: number, z: number, r: number) => {
    let lo = Infinity, hi = -Infinity;
    for (const [dx, dz] of [[0, 0], [r, r], [r, -r], [-r, r], [-r, -r], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      const h = Math.max(G, c.heightAt(x + dx, z + dz));
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    return { lo, hi };
  };

  // ---- 御碑亭：单间、四面墙、歇山飞檐；三面墙当中各一个圆窗，一面开门 ----
  {
    const p = d.pavilion;
    const hall = createHall({ width: p.width, depth: p.depth, ...p.hall });
    const g = new THREE.Group();
    g.add(hall);
    hall.position.y = 0.45;
    // 照片里脊上是镂空花脊、两头没有大正吻：把 createHall 的正吻藏掉（只改这一座，不动构件）
    hall.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.BoxGeometry && o.geometry.parameters.height === 0.9 && o.geometry.parameters.width === 0.3) {
        o.visible = false;
      }
    });
    // 圆窗：两山墙外皮在 x = ±w/2，背面墙外皮在 z = −d/2（贴在外皮外 6 厘米，见 roundWindow.ts）
    const wy = 0.45 + p.hall.storey1 * 0.5;
    const winAt: [number, number, number][] = [[p.width / 2, 0, Math.PI / 2], [-p.width / 2, 0, -Math.PI / 2], [0, -p.depth / 2, Math.PI]];
    if (p.hall.sides !== 'open') for (const [x, z, ry] of winAt) {
      const w = createRoundWindow(p.windowR);
      w.position.set(x, wy, z);
      w.rotation.y = ry;
      g.add(w);
    }
    // 无字碑（H2-1：亭子四面敞开，正中立碑；按惯例不刻字）：方碑座、碑身、圆头碑首，灰石，碑面朝亭子正面
    if (p.stele) {
      const [bw, bh, bd] = p.stele.base, [sw, sh, sd] = p.stele.body, [hw2, hh, hd2] = p.stele.head;
      const y0 = 0.45;
      const base = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), c.stone); base.position.y = y0 + bh / 2;
      const body = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd), c.stone); body.position.y = y0 + bh + sh / 2;
      // 碑首：下半截方、上面半圆（圆头碑）
      const headShape = new THREE.Shape();
      headShape.moveTo(-hw2 / 2, 0); headShape.lineTo(hw2 / 2, 0); headShape.lineTo(hw2 / 2, hh - hw2 / 2 * 0.6);
      headShape.absellipse(0, hh - hw2 / 2 * 0.6, hw2 / 2, hw2 / 2 * 0.6, 0, Math.PI, false);
      headShape.lineTo(-hw2 / 2, 0);
      const hg = new THREE.ExtrudeGeometry(headShape, { depth: hd2, bevelEnabled: false, curveSegments: 12 });
      hg.translate(0, y0 + bh + sh, -hd2 / 2);
      const head = new THREE.Mesh(mergeVertices(hg), c.stone); // 带索引：和方块一样，后面按材质合并时不出错
      for (const m of [base, body, head]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    }
    // 台明：条石，比墙宽 0.5，顶面 0.45 高（墙脚落在上面），往下伸进地面
    const gr = range(p.x, p.z, p.width / 2 + 0.5);
    const deep = gr.hi - gr.lo + 0.8;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(p.width + 1.0, 0.45 + deep, p.depth + 1.0), c.stone);
    plinth.position.y = 0.45 - 0.02 - (0.45 + deep) / 2;
    g.add(plinth);
    // 门前一级踏步
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 0.5), c.stone);
    step.position.set(0, 0.11 - 0.01, p.depth / 2 + 0.5 + 0.25);
    g.add(step);
    g.position.set(p.x, (gr.lo + gr.hi) / 2 + 0.15, p.z); // 坡地：按高低中间放，上坡一侧墙脚埋进地里一点，下坡一侧台基不至于像城墙（G06）
    g.rotation.y = rot(p.x, p.z, p.facing);
    g.userData.kind = '亭';
    grp.add(g);
  }

  // ---- 房子：硬山白墙（gableHouse）或厅堂 ----
  for (const h of d.houses) {
    const hr = range(h.x, h.z, Math.max(h.house?.width ?? h.hall!.width, h.house?.depth ?? h.hall!.depth) / 2);
    const y = (hr.lo + hr.hi) / 2 + 0.15; // 同碑亭（G06）
    let o: THREE.Object3D;
    if (h.house) {
      o = createGableHouse({ ...h.house, sink: hr.hi - hr.lo + 0.8 }, c.stone);
      o.position.set(h.x, y + (h.house.base ?? 0.3), h.z);
    } else {
      const hp = h.hall!;
      const g = new THREE.Group();
      g.add(createHall(hp));
      g.children[0].position.y = 0.4;
      const dp = hr.hi - hr.lo + 0.8;
      const pl = new THREE.Mesh(new THREE.BoxGeometry(hp.width + 1.0, 0.4 + dp, hp.depth + 1.0), c.stone);
      pl.position.y = 0.4 - 0.02 - (0.4 + dp) / 2;
      g.add(pl);
      g.userData.kind = '房屋';
      g.position.set(h.x, y, h.z);
      o = g;
    }
    o.rotation.y = rot(h.x, h.z, h.facing);
    o.name = h.name;
    grp.add(o);
  }

  // ---- H1-4：藏山阁（高庄留下的亭子）、蒋庄主楼和白墙围院（1915 年已有的私家庄园，B 级轮廓对） ----
  if (d.estates) {
    const cs = d.estates.cangshan;
    const g0 = Math.max(G, c.heightAt(cs.x, cs.z));
    const pav = createStelePavilion({ sides: cs.sides, span: cs.span, columnHeight: 3.0, overhang: 1.0, roofHeight: 2.2, baseHeight: 0.45, steps: true, content: 'none' }, g0 - 0.8, g0, { stone: (c.stone as THREE.MeshStandardMaterial).map!, stoneMat: c.stone });
    pav.position.set(cs.x, 0, cs.z);
    pav.name = cs.name;
    grp.add(pav);
    const rk = createTaihuStone(cs.rock.height, cs.rock.seed);
    rk.position.set(cs.rock.x, Math.max(G, c.heightAt(cs.rock.x, cs.rock.z)) - 0.3, cs.rock.z);
    grp.add(rk);
    const jg = d.estates.jiang;
    const jr = range(jg.x, jg.z, Math.max(jg.width, jg.depth) / 2 + 1.5);
    const hg = new THREE.Group();
    hg.add(createHall({ width: jg.width, depth: jg.depth, ...jg.hall }));
    hg.children[0].position.y = 0.45;
    const dp = jr.hi - jr.lo + 0.8, ver = jg.hall.veranda ?? 0;
    const pl = new THREE.Mesh(new THREE.BoxGeometry(jg.width + 2 * ver + 1.0, 0.45 + dp, jg.depth + 2 * ver + 1.0), c.stone);
    pl.position.y = 0.45 - 0.02 - (0.45 + dp) / 2;
    hg.add(pl);
    hg.position.set(jg.x, (jr.lo + jr.hi) / 2 + 0.15, jg.z);
    hg.rotation.y = rot(jg.x, jg.z, jg.facing);
    hg.name = jg.name;
    hg.userData.kind = '房屋';
    grp.add(hg);
    // 白墙围院：墙脚、墙顶都顺着地面连续走（H2-3 用户：墙顶斜着上去，不要一级一级的台阶），墙顶一道黑瓦压顶；门口留空
    const white = new THREE.MeshStandardMaterial({ color: '#c9c4b6', roughness: 0.95, side: THREE.DoubleSide });
    const capMat = new THREE.MeshStandardMaterial({ color: '#1b1c1d', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
    const W = jg.wall, [ga, gb] = W.gate;
    // 沿墙线每 1 米取一点（门口断开成几段）
    const runs: [number, number][][] = [];
    let cur: [number, number][] = [];
    const inGate = (x: number, z: number) => Math.abs(x - ga[0]) < 0.6 && z > Math.min(ga[1], gb[1]) && z < Math.max(ga[1], gb[1]);
    for (let i = 0; i < W.path.length - 1; i++) {
      const [ax, az] = W.path[i], [bx, bz] = W.path[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) {
        const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
        if (inGate(x, z)) { if (cur.length > 1) runs.push(cur); cur = []; continue; }
        cur.push([x, z]);
      }
    }
    if (cur.length > 1) runs.push(cur);
    /** 沿折线放样一条带子：half 半厚，y0、y1 是每点的底和顶 */
    const ribbon = (pts: [number, number][], half: number, y0: number[], y1: number[]) => {
      const pos: number[] = [];
      const nrm = (i: number) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
      const P = (i: number, sg: number, y: number) => { const [nx, nz] = nrm(i); return [pts[i][0] + nx * half * sg, y, pts[i][1] + nz * half * sg]; };
      const quad = (a: number[], b: number[], c2: number[], d2: number[]) => pos.push(...a, ...b, ...c2, ...a, ...c2, ...d2);
      for (let i = 0; i < pts.length - 1; i++) {
        for (const sg of [-1, 1]) quad(P(i, sg, y0[i]), P(i + 1, sg, y0[i + 1]), P(i + 1, sg, y1[i + 1]), P(i, sg, y1[i]));
        quad(P(i, -1, y1[i]), P(i + 1, -1, y1[i + 1]), P(i + 1, 1, y1[i + 1]), P(i, 1, y1[i]));
      }
      for (const e of [0, pts.length - 1]) quad(P(e, -1, y0[e]), P(e, 1, y0[e]), P(e, 1, y1[e]), P(e, -1, y1[e])); // 两头封口
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return g;
    };
    for (const pts of runs) {
      // 地面高度沿墙稍微平滑（前后各 2 米平均），墙顶是一条顺滑的斜线
      const g0 = pts.map(([x, z]) => Math.max(G, c.heightAt(x, z)));
      const gs = g0.map((_, i) => { let s2 = 0, n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(g0.length - 1, i + 2); k++) { s2 += g0[k]; n++; } return s2 / n; });
      const wall = new THREE.Mesh(ribbon(pts, 0.15, gs.map((y) => y - 0.8), gs.map((y) => y + W.height)), white);
      const cap = new THREE.Mesh(ribbon(pts, 0.28, gs.map((y) => y + W.height), gs.map((y) => y + W.height + 0.18)), capMat);
      wall.castShadow = cap.castShadow = true;
      grp.add(wall, cap);
    }
    // 园门（H3-2，用户：这里要加一个门）：门口两边白粉门垛、一对深色木门（关着）、上面一个小黑瓦双坡门头 [推测：杭州网说原来对着定香桥的是铁门，
    // 这里按 1915 年前后江南园门常见的做法]
    {
      const gx = (ga[0] + gb[0]) / 2, gz = (ga[1] + gb[1]) / 2, gw = Math.hypot(gb[0] - ga[0], gb[1] - ga[1]);
      const gy = Math.max(G, c.heightAt(gx, gz)), H = W.height + 0.7;
      const gate = new THREE.Group();
      const woodDoor = new THREE.MeshStandardMaterial({ color: '#3a2219', roughness: 0.85 });
      for (const sg of [-1, 1]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(0.6, H + 0.8, 0.6), white); // 门垛：比墙高 0.7
        pier.position.set(0, (H + 0.8) / 2 - 0.8, sg * (gw / 2 + 0.05));
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.08, H - 0.4, gw / 2 - 0.25), woodDoor);
        leaf.position.set(0, (H - 0.4) / 2, sg * (gw / 4 - 0.05));
        gate.add(pier, leaf);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, gw + 0.7), white); // 门上横梁（白粉）
      lintel.position.set(0, H - 0.25, 0);
      gate.add(lintel);
      // 双坡门头：屋脊沿墙走，两坡朝门里门外
      for (const sg of [-1, 1]) {
        const slope = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, gw + 1.6), capMat);
        slope.rotation.z = sg * 0.5;
        slope.position.set(sg * 0.5, H + 0.2, 0);
        gate.add(slope);
      }
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, gw + 1.7), capMat);
      ridge.position.set(0, H + 0.48, 0);
      gate.add(ridge);
      gate.position.set(gx, gy, gz);
      gate.rotation.y = Math.atan2(gb[0] - ga[0], gb[1] - ga[1]); // 局部 z 沿墙
      gate.name = '蒋庄园门';
      gate.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
      grp.add(gate);
    }
  }
  // ---- 古鱼池（H1-1）：按 OSM way 161451426 的轮廓和位置（碑西北，约 28 × 24 米，御碑在池子东南角）。
  //      池岸一圈条石（压顶 1 米宽，从水下砌上来），池里水面比地面低 0.2；池外一圈 8 米宽的平地（H1-2：池和西里湖之间隔一条地，
  //      12.5 米格子表现不了，同三潭印月岛面的做法：细格子距离场切出平顺边，临水的边砌块石驳岸到水下）----
  if (d.fishPond) {
    const q = d.fishPond, ring = q.ring as [number, number][];
    const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    // 往外 / 往里平移（各点沿离中心的方向，池子近似凸，够用）
    const shift = (r: [number, number][], dd: number) => r.map(([x, z]) => { const L = Math.hypot(x - cx, z - cz); return [x + ((x - cx) / L) * dd, z + ((z - cz) / L) * dd] as [number, number]; });
    const far: [number, number][] = [[cx - 1e4, cz - 1e4], [cx - 1e4 + 1, cz - 1e4], [cx - 1e4 + 1, cz - 1e4 + 1]];
    const grassMat = new THREE.MeshStandardMaterial({ map: c.grass ?? null, roughness: 1, color: new THREE.Color().setRGB(0.95, 1.3, 0.8, THREE.LinearSRGBColorSpace) });
    const wallMat = (c.wallStone as THREE.MeshStandardMaterial).clone(); wallMat.side = THREE.DoubleSide;
    // 池外平地：池轮廓往外 landBuffer 米，减去池子
    const land = buildIslandLand({ outer: shift(ring, q.landBuffer), pond: ring, holes: [], top: q.ground, grass: grassMat, wall: wallMat });
    // 池岸压顶：池轮廓往里 1 米的一圈条石，比平地高 3 厘米；内沿竖墙砌到水下
    const coping = buildIslandLand({ outer: ring, pond: shift(ring, -q.coping), holes: [], top: q.ground + 0.03, grass: c.stone, wall: wallMat });
    const pg = new THREE.Group();
    pg.add(land.surface, land.walls, coping.surface, coping.walls);
    // 水面：水位高于湖面时单独做一块深色水；水位 0 时直接露出西湖湖面（H3-5：同一种水面材质，有倒影、细浪，池底地形已压到水下）
    if (q.water > 0.01) {
      const water = buildIslandLand({ outer: shift(ring, -q.coping + 0.02), pond: far, holes: [], top: q.water, grass: new THREE.MeshStandardMaterial({ color: '#2a3a36', roughness: 0.35, metalness: 0 }), wall: wallMat, wallBottom: q.water + 0.03 });
      pg.add(water.surface);
    }
    pg.userData.kind = '临水平台';
    pg.name = '古鱼池';
    grp.add(pg);
  }

  // ---- 定香桥：苏堤到园子的直平桥（库里的石板平桥；形制 [推测]） ----
  {
    const q = d.dingxiang;
    const br = createFlatBridge({ path: q.path, width: q.width, deckY: q.deckY, rail: q.rail, span: 3.2, ...(c.landAt ? { ends: { start: 'land' as const, end: 'land' as const }, landAt: c.landAt } : {}) }, { deck: c.stone, pier: c.wallStone });
    br.name = '定香桥';
    grp.add(br);
  }

  // ---- 太湖石（假山） ----
  for (const r of d.rocks) {
    const rk = createTaihuStone(r.height, r.seed);
    rk.position.set(r.x, Math.max(G, c.heightAt(r.x, r.z)) - 0.3, r.z);
    grp.add(rk);
  }

  // ---- 残墙：白粉剥落的砖墙，一段段，顶上参差（broken 给出每段的高度系数） ----
  {
    const brick = new THREE.MeshStandardMaterial({ color: '#4a443e', roughness: 0.97 });
    for (const w of d.walls) {
      for (let i = 0; i < w.path.length - 1; i++) {
        const [ax, az] = w.path[i], [bx, bz] = w.path[i + 1], L = Math.hypot(bx - ax, bz - az);
        const n = Math.max(1, Math.round(L / 1.5));
        for (let k = 0; k < n; k++) {
          const f = w.broken ? w.broken[(i * 7 + k) % w.broken.length] : 1;
          if (f <= 0) continue;
          const h = w.height * f, t0 = k / n, t1 = (k + 1) / n;
          const cx = ax + (bx - ax) * (t0 + t1) / 2, cz = az + (bz - az) * (t0 + t1) / 2;
          const y = Math.max(G, c.heightAt(cx, cz));
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, h + 0.5, L / n + 0.01 * (k % 2)), brick);
          b.position.set(cx, y - 0.5 + (h + 0.5) / 2, cz);
          b.rotation.y = Math.atan2(bx - ax, bz - az);
          grp.add(b);
        }
      }
    }
  }

  // ---- 条石小路：一块块条石，铺在地面上 3 厘米，块与块之间留缝 ----
  {
    const parts: THREE.Mesh[] = [];
    for (const pth of d.paths) {
      for (let i = 0; i < pth.path.length - 1; i++) {
        const [ax, az] = pth.path[i], [bx, bz] = pth.path[i + 1], L = Math.hypot(bx - ax, bz - az);
        const n = Math.max(1, Math.round(L / 1.1));
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          const s = new THREE.Mesh(new THREE.BoxGeometry(pth.width, 0.16, L / n - 0.12), c.stone);
          s.position.set(x, Math.max(G, c.heightAt(x, z)) + 0.03 - 0.08 + 0.04, z);
          s.rotation.y = Math.atan2(bx - ax, bz - az) + ((k * 37) % 5 - 2) * 0.01;
          parts.push(s);
        }
      }
    }
    parts.forEach((m) => grp.add(m));
  }

  // ---- 岸边一排木桩（护岸的桩，露出水面半米多） ----
  {
    const wood = new THREE.MeshStandardMaterial({ color: '#4b4036', roughness: 0.95 });
    const sp = d.stakes;
    for (let i = 0; i < sp.path.length - 1; i++) {
      const [ax, az] = sp.path[i], [bx, bz] = sp.path[i + 1], L = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(L / sp.spacing));
      for (let k = 0; k < n; k++) {
        const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const h = sp.height * (0.85 + 0.3 * (((k * 53) % 7) / 7));
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, h + 1.5, 6), wood);
        m.position.set(x, (sp.base ?? 0) + (h - 1.5) / 2, z);
        m.rotation.z = (((k * 31) % 5) - 2) * 0.02;
        grp.add(m);
      }
      // 桩顶横木
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, L), wood);
      rail.position.set((ax + bx) / 2, (sp.base ?? 0) + sp.height * 0.75, (az + bz) / 2);
      rail.rotation.y = Math.atan2(bx - ax, bz - az);
      grp.add(rail);
    }
  }

  // ---- 树（老照片里是几棵高大的落叶树；场景是春天，长着叶子） ----
  {
    const bark = new THREE.MeshStandardMaterial({ color: '#4a3f35', roughness: 0.95, userData: { vege: true } });
    d.trees.forEach((t, i) => {
      const { trunk, leaves } = buildTree(SHAPES[t.shape], 500 + i * 13);
      const tree = new THREE.Group();
      if (trunk) tree.add(new THREE.Mesh(trunk, bark));
      tree.add(new THREE.Mesh(leaves, leafMaterial()));
      tree.position.set(t.x, Math.max(G, c.heightAt(t.x, t.z)) - 0.1, t.z);
      tree.scale.setScalar(t.scale);
      tree.rotation.y = i * 1.9;
      grp.add(tree);
    });
  }

  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

export interface YudaiData {
  x: number; z: number; heading: number;
  bridge: BeamBridgeParams;
}

/** 玉带桥：多孔石梁桥，桥轴沿 heading（度，从北顺时针） */
export function createYudai(d: YudaiData, mats: { wall: THREE.Material; deck: THREE.Material; vine?: THREE.Material }): THREE.Group {
  const g = createBeamBridge(d.bridge, mats);
  g.name = '玉带桥';
  g.position.set(d.x, 0, d.z);
  // 构件桥轴沿 +x；heading 从北（−z）顺时针：桥轴方向 (sin h, −cos h)
  const h = THREE.MathUtils.degToRad(d.heading);
  g.rotation.y = Math.atan2(Math.cos(h), Math.sin(h));
  return g;
}

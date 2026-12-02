import * as THREE from 'three';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createTaihuStone } from '../generators/taihuStone';
import { createBeamBridge, type BeamBridgeParams } from '../generators/beamBridge';
import { createFlatBridge } from '../generators/flatBridge';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial } from '../scene/vegetation';
import { createRoundWindow } from './roundWindow';

/**
 * 花港观鱼（约 1915 年）和玉带桥的拼装。参数在 data/features/huagang.json、yudaiqiao.json，依据见 docs/research/花港观鱼.md、玉带桥.md。
 * 只用构件库的构件：杭州厅堂（碑亭）、硬山白墙房子、太湖石、多孔石梁桥、树。
 */
type XZ = { x: number; z: number };
export interface HuagangData {
  ground: number;
  pavilion: XZ & { facing: [number, number]; width: number; depth: number; hall: Omit<HallParams, 'width' | 'depth'>; windowR: number; door: 'front' | 'back' };
  houses: (XZ & { name: string; facing: [number, number]; house?: GableHouseParams; hall?: HallParams })[];
  rocks: (XZ & { height: number; seed: number })[];
  walls: { path: [number, number][]; height: number; broken?: number[] }[];
  paths: { path: [number, number][]; width: number }[];
  stakes: { path: [number, number][]; spacing: number; height: number };
  trees: (XZ & { shape: string; scale: number })[];
  pond: XZ & { w: number; d: number; facing: [number, number] };
  dingxiang: { path: [number, number][]; width: number; deckY: number; rail: 'stone' | 'wood' };
}

export interface Ctx {
  heightAt: (x: number, z: number) => number;
  stone: THREE.Material; // 条石（台基、路）
  wallStone: THREE.Material; // 块石墙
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
    for (const [x, z, ry] of winAt) {
      const w = createRoundWindow(p.windowR);
      w.position.set(x, wy, z);
      w.rotation.y = ry;
      g.add(w);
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

  // ---- 鱼池：条石池岸围一方水，池岸高出地面 0.35；池里水面在池岸顶下 0.2（坡地上按最高点，池身往下伸到最低点以下） ----
  {
    const q = d.pond, pr = range(q.x, q.z, Math.max(q.w, q.d) / 2 + 0.6);
    const top = pr.hi + 0.35, bot = pr.lo - 0.6, T = 0.5;
    const pg = new THREE.Group();
    for (const [sx, sz, lx, lz] of [[q.w + 2 * T, T, 0, q.d / 2 + T / 2], [q.w + 2 * T, T, 0, -q.d / 2 - T / 2], [T, q.d, q.w / 2 + T / 2, 0], [T, q.d, -q.w / 2 - T / 2, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(sx, top - bot, sz), c.stone);
      b.position.set(lx, (top + bot) / 2, lz);
      pg.add(b);
    }
    const wmat = new THREE.MeshStandardMaterial({ color: '#26302a', roughness: 0.55, metalness: 0 });
    const w = new THREE.Mesh(new THREE.PlaneGeometry(q.w, q.d), wmat);
    w.rotation.x = -Math.PI / 2;
    w.position.y = top - 0.2;
    // 池身（水面下的暗色内壁和池底），比水面低 5 厘米以上，不叠面
    const body = new THREE.Mesh(new THREE.BoxGeometry(q.w - 0.02, top - 0.25 - bot, q.d - 0.02), new THREE.MeshStandardMaterial({ color: '#1c241f', roughness: 1 }));
    body.position.y = (top - 0.25 + bot) / 2;
    pg.add(w, body);
    pg.position.set(q.x, 0, q.z);
    pg.rotation.y = rot(q.x, q.z, q.facing);
    pg.userData.kind = '临水平台';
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
        m.position.set(x, (h - 1.5) / 2, z);
        m.rotation.z = (((k * 31) % 5) - 2) * 0.02;
        grp.add(m);
      }
      // 桩顶横木
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, L), wood);
      rail.position.set((ax + bx) / 2, sp.height * 0.75, (az + bz) / 2);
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

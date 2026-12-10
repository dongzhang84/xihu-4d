import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { rng } from './tree';

/**
 * 构件库：太湖石（立峰）。2026-12-02 入库，三潭印月九狮石第一次用；花港观鱼的假山也用它。
 * 形制：江南园林水中立峰——单块竖长石峰，上大下小、略歪，"瘦、漏、透、皱"：水蚀出来的圆滑凹窝、几个真正穿透的洞、细碎皱纹；
 * 底下压一圈块石，半截在水里；中灰，凹处、底面更暗，水线以下发黑。
 * 依据：布里斯托 GJ01-058（1905–1911，九曲桥旁的太湖石）、活佛照相馆明信片《三潭印月九曲橋》（1910s）。
 *
 * 做法（2026-12-02 用户："假山怎么到处镂空的"）：原来几块二十面体各自推拉顶点，二十面体的三角形不共用顶点，
 * 加了随机凹陷后接缝处裂开，处处漏光。改成隐式造型：几团椭球沿一条歪扭的脊柱平滑并起来，挖几条穿透的洞，加皱纹噪声，
 * 用 Marching Cubes 一次抽出封闭表面（整块连在一起，不会裂）。原点在湖面（或地面）。
 */
/** 后台线程预先算好的太湖石（2026-12-03 加载优化：主线程现场算 6 块要 2 秒）。
 * 开页面时 prebuildTaihu() 把清单交给后台线程（taihuStone.worker.ts）按清单顺序算，和主线程的下载、生成同时进行；
 * 每个景点生成前只等它自己用的那几块（再调一次 prebuildTaihu(自己的清单)，已经在算的不重复算），createTaihuStone 直接取结果。
 * Worker 跑的是同一个 taihuStoneArrays，同一个 V8，结果逐位相同。键 = `高度|种子`。
 * 2026-12-04 加载第二轮：原来一块一个后台线程、全部算完一起 resolve。郭庄假山 30 多块不在清单里，主线程现算 5.8 秒（踩坑 P05）；
 * 直接塞进清单的话三潭印月前要等全部算完，卡死只是挪个地方。改成几个后台线程排队算、每块各自一个 Promise，按需等待。
 * 查不到（没登记）：开发模式直接报错，线上版打警告后现场算（画面一样，只是慢）。 */
export type TaihuArrays = { pos: Float32Array; nrm: Float32Array; col: Float32Array; idx: Uint16Array | Uint32Array };
const baked = new Map<string, TaihuArrays>();
const pending = new Map<string, Promise<void>>();
export const taihuKey = (height: number, seed: number) => `${height}|${seed}`;
/** 全部出齐以后清掉（2026-12-09 手机第 2 步：表里的数组就是石头几何体用的那份，放几何体时表还拿着，手机精简版上约 170 MB 一直放不掉） */
export function clearTaihuCache() { baked.clear(); pending.clear(); }
type Job = { h: number; s: number; done: () => void };
/* 几个后台线程，开局就把整张清单按顺序轮流分下去（每个线程自己按收到的顺序算）：不等主线程空下来再派下一块，主线程忙着生成景点时后台也不停 */
type Wk = { w: Worker; jobs: Job[] };
const pool: Wk[] = [];
let noWorker = false;
const POOL = Math.max(1, Math.min(8, ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4) - 2));
function dispatch(job: Job) {
  if (!noWorker && pool.length < POOL) {
    try {
      const wk: Wk = { w: new Worker(new URL('./taihuStone.worker.ts', import.meta.url), { type: 'module' }), jobs: [] };
      wk.w.onmessage = (e: MessageEvent<TaihuArrays>) => {
        const j = wk.jobs.shift()!; baked.set(taihuKey(j.h, j.s), e.data); j.done();
        if (!wk.jobs.length) { wk.w.terminate(); pool.splice(pool.indexOf(wk), 1); } // 这个线程的活干完了，不留着
      };
      wk.w.onerror = () => { wk.w.terminate(); pool.splice(pool.indexOf(wk), 1); noWorker = true; for (const j of wk.jobs.splice(0)) j.done(); }; // 失败就留给主线程现场算
      pool.push(wk);
    } catch { noWorker = true; }
  }
  if (!pool.length) { job.done(); return; } // 没有后台线程：留给主线程现场算
  const wk = pool.reduce((a, b) => (b.jobs.length < a.jobs.length ? b : a));
  wk.jobs.push(job); wk.w.postMessage([job.h, job.s]);
}
/** 把这些石头交给后台线程（已经算好、已经在算的不重复），返回"这几块都算完了"。开局调一次排全部，每个景点生成前再调一次只等自己的 */
export function prebuildTaihu(list: [number, number][]): Promise<void> {
  const waits: Promise<void>[] = [];
  for (const [h, s] of list) {
    const k = taihuKey(h, s);
    if (baked.has(k)) continue;
    let p = pending.get(k);
    if (!p) { p = new Promise<void>((res) => dispatch({ h, s, done: res })); pending.set(k, p); }
    waits.push(p);
  }
  return Promise.all(waits).then(() => undefined);
}

export function createTaihuStone(height = 3.6, seed = 7): THREE.Group {
  const grp = new THREE.Group();
  let arr = baked.get(taihuKey(height, seed));
  if (!arr) { // 没预先算（新加了石头没进清单，或生成前没等它）
    const msg = `太湖石 ${taihuKey(height, seed)} 没有在后台预先算好：用到它的景点要把（高度、种子）加进 main.ts 的 prebuildTaihu 清单，生成前 await prebuildTaihu(自己的清单)（踩坑 P05）`;
    if (import.meta.env.DEV && !noWorker) throw new Error(msg);
    console.warn(msg + '。现场生成，画面一样，只是慢');
    arr = taihuStoneArrays(height, seed);
  }
  const { pos, nrm, col, idx } = arr;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, userData: { envScale: 0.35 } }); // 天光压低，不泛白
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  grp.add(mesh);
  return grp;
}

/** 太湖石的顶点位置、法线、颜色（纯计算，不碰 DOM；主线程和后台线程共用这一份）。 */
export function taihuStoneArrays(height = 3.6, seed = 7): TaihuArrays {
  const r = rng(seed);

  // ---- 造型：椭球（中心、半径）+ 穿透的洞（胶囊） ----
  type Blob = { c: THREE.Vector3; rad: THREE.Vector3 };
  const blobs: Blob[] = [];
  // 表面的深凹窝（"漏"）：石峰表面挖几个球形窝
  const pits: { c: THREE.Vector3; rad: number }[] = [];
  // 底座块石：一圈扁块，半截在水里
  const nb = 5 + Math.floor(r() * 3);
  for (let k = 0; k < nb; k++) {
    const a = (k / nb) * Math.PI * 2 + r() * 0.8, d = 0.55 + r() * 0.45;
    blobs.push({ c: new THREE.Vector3(Math.cos(a) * d, 0.0 + r() * 0.1, Math.sin(a) * d), rad: new THREE.Vector3(0.45 + r() * 0.3, 0.3 + r() * 0.15, 0.4 + r() * 0.3) });
  }
  // 石峰：沿脊柱往上，越往上越宽（上大下小），略歪
  const n = 8;
  let x = 0, z = 0;
  const spine: THREE.Vector3[] = [];
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1);
    // 左右交错地歪：轮廓一节一节收放（"瘦""皱"），不是一根直柱
    x += (k % 2 ? 1 : -1) * (0.12 + r() * 0.16) + (t > 0.5 ? 0.05 : 0); z += (r() - 0.5) * 0.22;
    const y = 0.45 + t * (height - 0.85);
    const w = 0.26 + t * 0.3 + r() * 0.14;
    const c = new THREE.Vector3(x, y, z);
    spine.push(c);
    blobs.push({ c, rad: new THREE.Vector3(w * (0.9 + r() * 0.45), (height / n) * (0.8 + r() * 0.35), w * (0.6 + r() * 0.3)) });
  }
  // 侧面伸出的一两块（"云头"）
  for (let k = 0; k < 3; k++) {
    const c = spine[3 + k * 2 > n - 1 ? n - 1 : 3 + k * 2].clone().add(new THREE.Vector3((k ? -1 : 1) * (0.45 + r() * 0.2), 0.1, (r() - 0.5) * 0.3));
    blobs.push({ c, rad: new THREE.Vector3(0.32 + r() * 0.1, 0.26 + r() * 0.1, 0.28 + r() * 0.08) });
  }
  // 穿透的洞：横穿石峰的胶囊，2–3 个，在中上部
  const holes: { a: THREE.Vector3; b: THREE.Vector3; rad: number }[] = [];
  const nh = 3 + (r() < 0.5 ? 1 : 0);
  for (let k = 0; k < nh; k++) {
    const c = spine[2 + Math.floor(r() * (n - 3))].clone().add(new THREE.Vector3((r() - 0.5) * 0.2, (r() - 0.5) * 0.3, 0));
    const ang = r() * Math.PI, dir = new THREE.Vector3(Math.cos(ang), (r() - 0.5) * 0.5, Math.sin(ang)).normalize();
    holes.push({ a: c.clone().addScaledVector(dir, -1.5), b: c.clone().addScaledVector(dir, 1.5), rad: 0.16 + r() * 0.12 });
  }

  for (let k = 0; k < 7; k++) {
    const c = spine[1 + Math.floor(r() * (n - 1))], b = blobs.find((q2) => q2.c === c)!;
    const a = r() * Math.PI * 2;
    pits.push({ c: c.clone().add(new THREE.Vector3(Math.cos(a) * b.rad.x * 1.05, (r() - 0.5) * b.rad.y, Math.sin(a) * b.rad.z * 1.05)), rad: 0.12 + r() * 0.12 });
  }

  // ---- 隐式函数：d < 0 在石头里（近似距离，米） ----
  const hash = (i: number, j: number, k: number) => { const h = Math.sin(i * 127.1 + j * 311.7 + k * 74.7 + seed * 13.3) * 43758.5453; return h - Math.floor(h); };
  const vnoise = (px: number, py: number, pz: number) => {
    const i = Math.floor(px), j = Math.floor(py), k = Math.floor(pz);
    const fx = px - i, fy = py - j, fz = pz - k;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    return l(l(l(hash(i, j, k), hash(i + 1, j, k), ux), l(hash(i, j + 1, k), hash(i + 1, j + 1, k), ux), uy),
      l(l(hash(i, j, k + 1), hash(i + 1, j, k + 1), ux), l(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), ux), uy), uz) * 2 - 1;
  };
  const smin = (a: number, b: number, k: number) => { const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k)); return b + (a - b) * h - k * h * (1 - h); };
  const segDist = (p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) => {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / (abx * abx + aby * aby + abz * abz)));
    return Math.hypot(p.x - a.x - abx * t, p.y - a.y - aby * t, p.z - a.z - abz * t);
  };
  const sdf = (p: THREE.Vector3) => {
    let d = Infinity;
    for (const b of blobs) {
      const qx = (p.x - b.c.x) / b.rad.x, qy = (p.y - b.c.y) / b.rad.y, qz = (p.z - b.c.z) / b.rad.z;
      const e = (Math.hypot(qx, qy, qz) - 1) * Math.min(b.rad.x, b.rad.y, b.rad.z);
      d = d === Infinity ? e : smin(d, e, 0.22);
    }
    // 水蚀凹窝（大尺度）+ 皱纹（小尺度）
    // 起伏用"脊状"噪声（1 − |n|）：水蚀出来的棱和沟
    d += 0.14 * vnoise(p.x * 1.6, p.y * 1.6, p.z * 1.6) + 0.07 * (0.5 - Math.abs(vnoise(p.x * 3.5, p.y * 3.5, p.z * 3.5))) + 0.025 * vnoise(p.x * 7, p.y * 7, p.z * 7);
    for (const h of holes) d = Math.max(d, h.rad - segDist(p, h.a, h.b));
    for (const q2 of pits) d = Math.max(d, q2.rad - p.distanceTo(q2.c));
    return d;
  };

  // ---- Marching Cubes：在包围盒里取样，抽出封闭表面 ----
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const b of blobs) { lo.min(b.c.clone().sub(b.rad)); hi.max(b.c.clone().add(b.rad)); }
  lo.subScalar(0.3); hi.addScalar(0.3);
  const ctr = lo.clone().add(hi).multiplyScalar(0.5), half = hi.clone().sub(lo).multiplyScalar(0.5);
  const RES = 56;
  const mc = new MarchingCubes(RES, new THREE.MeshBasicMaterial(), false, false, 120000);
  mc.isolation = 0;
  mc.reset();
  const p = new THREE.Vector3();
  for (let k = 0; k < RES; k++) for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    // 格点 i → 归一化坐标 (i − RES/2)/(RES/2) ∈ [−1, 1)，和 MarchingCubes 输出顶点同一套
    p.set(ctr.x + ((i - RES / 2) / (RES / 2)) * half.x, ctr.y + ((j - RES / 2) / (RES / 2)) * half.y, ctr.z + ((k - RES / 2) / (RES / 2)) * half.z);
    mc.field[i + j * RES + k * RES * RES] = -sdf(p); // 石头里为正
  }
  mc.update();
  let cnt = mc.count;
  const pos = new Float32Array(cnt * 3);
  for (let v = 0; v < cnt; v++) {
    pos[v * 3] = ctr.x + mc.positionArray[v * 3] * half.x;
    pos[v * 3 + 1] = ctr.y + mc.positionArray[v * 3 + 1] * half.y;
    pos[v * 3 + 2] = ctr.z + mc.positionArray[v * 3 + 2] * half.z;
  }
  mc.geometry.dispose();
  // 去掉漂在外面的碎块：按共用顶点把三角形连成块，只留大的（噪声和洞会切出小粒，飘在石头旁边）
  {
    const key = (v: number) => `${Math.round(pos[v * 3] * 1e4)},${Math.round(pos[v * 3 + 1] * 1e4)},${Math.round(pos[v * 3 + 2] * 1e4)}`;
    const id = new Map<string, number>(), parent: number[] = [];
    const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    const vid = (v: number) => { const k = key(v); let i = id.get(k); if (i === undefined) { i = parent.length; parent.push(i); id.set(k, i); } return i; };
    const tri: number[] = [];
    for (let t = 0; t < cnt / 3; t++) {
      const a = vid(t * 3), b = vid(t * 3 + 1), c2 = vid(t * 3 + 2);
      parent[find(b)] = find(a); parent[find(c2)] = find(a);
      tri.push(a);
    }
    const size = new Map<number, number>();
    for (const a of tri) { const r0 = find(a); size.set(r0, (size.get(r0) ?? 0) + 1); }
    const keep = Math.max(...size.values()) * 0.05;
    let w = 0;
    for (let t = 0; t < tri.length; t++) if ((size.get(find(tri[t])) ?? 0) >= keep) { pos.copyWithin(w * 9, t * 9, t * 9 + 9); w++; }
    cnt = w * 3;
  }
  // 法线：按隐式函数梯度（三角形各自算的法线是平的，梯度法线圆滑，石面是水蚀的圆角）
  // （原来先 computeVertexNormals 再逐个覆盖；每个顶点都被覆盖，直接写数组，结果相同）
  const nrmA = new Float32Array(cnt * 3);
  const q = new THREE.Vector3(), e = 0.02;
  const col = new Float32Array(cnt * 3);
  for (let v = 0; v < cnt; v++) {
    q.set(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    const gx = sdf(p.set(q.x + e, q.y, q.z)) - sdf(p.set(q.x - e, q.y, q.z));
    const gy = sdf(p.set(q.x, q.y + e, q.z)) - sdf(p.set(q.x, q.y - e, q.z));
    const gz = sdf(p.set(q.x, q.y, q.z + e)) - sdf(p.set(q.x, q.y, q.z - e));
    const L = Math.hypot(gx, gy, gz) || 1;
    const nx = gx / L, ny = gy / L, nz = gz / L;
    nrmA[v * 3] = nx; nrmA[v * 3 + 1] = ny; nrmA[v * 3 + 2] = nz;
    // 颜色：中灰石；凹处（沿法线出去 0.25 米还靠近石头）、朝下的面更暗；水线以下发黑、略带绿
    const occ = Math.max(0, Math.min(1, 1 - sdf(p.set(q.x + nx * 0.25, q.y + ny * 0.25, q.z + nz * 0.25)) / 0.25));
    let c = 0.42 + 0.06 * vnoise(q.x * 3, q.y * 3, q.z * 3) + 0.04 * vnoise(q.x * 9, q.y * 9, q.z * 9) - 0.16 * occ - 0.07 * Math.max(0, -ny);
    let gr = 0;
    // 水线一带（湖面以上半米）发黑、略带绿：水渍和青苔
    if (q.y < 0.55) { const w = Math.min(1, (0.55 - q.y) / 0.45); c *= 1 - 0.5 * w; gr = 0.02 * w; }
    col[v * 3] = c * 0.98; col[v * 3 + 1] = c + gr; col[v * 3 + 2] = c * 0.92;
  }
  // 颜色是 sRGB 值，转线性
  for (let v = 0; v < col.length; v++) col[v] = Math.pow(Math.max(0, col[v]), 2.2);
  return dedupTaihu(pos.slice(0, cnt * 3), nrmA, col);
}

/**
 * 去重加索引（2026-12-10 手机精简 3D 和加载 Part V 8.4 第一条）：Marching Cubes 抽出来的面每个三角形各存三个顶点，
 * 同一个顶点在相邻的六个左右三角形里各存一遍。全场 73 块太湖石 453 万个顶点里，位置不同的只有 75.6 万个，同一位置上法线、颜色也完全相同。
 * 按位置、法线、颜色九个数逐位相同合并，改用索引：三角形一个不变（顺序、朝向都不变），画面逐像素相同，全场约 156 MB → 43 MB。
 * 顶点少于 65536 个用 16 位索引
 */
function dedupTaihu(pos: Float32Array, nrm: Float32Array, col: Float32Array): TaihuArrays {
  const n = pos.length / 3;
  const pu = new Uint32Array(pos.buffer, pos.byteOffset, n * 3), nu = new Uint32Array(nrm.buffer, nrm.byteOffset, n * 3), cu = new Uint32Array(col.buffer, col.byteOffset, n * 3);
  const map = new Map<string, number>(), remap = new Uint32Array(n);
  let u = 0;
  for (let i = 0; i < n; i++) {
    const a = 3 * i;
    const k = `${pu[a]},${pu[a + 1]},${pu[a + 2]},${nu[a]},${nu[a + 1]},${nu[a + 2]},${cu[a]},${cu[a + 1]},${cu[a + 2]}`;
    let j = map.get(k);
    if (j === undefined) { j = u++; map.set(k, j); }
    remap[i] = j;
  }
  const P = new Float32Array(u * 3), N = new Float32Array(u * 3), C = new Float32Array(u * 3);
  for (let i = 0; i < n; i++) { const j = remap[i], a = 3 * i, b = 3 * j; P[b] = pos[a]; P[b + 1] = pos[a + 1]; P[b + 2] = pos[a + 2]; N[b] = nrm[a]; N[b + 1] = nrm[a + 1]; N[b + 2] = nrm[a + 2]; C[b] = col[a]; C[b + 1] = col[a + 1]; C[b + 2] = col[a + 2]; }
  const idx = u < 65536 ? new Uint16Array(n) : new Uint32Array(n);
  idx.set(remap);
  return { pos: P, nrm: N, col: C, idx };
}

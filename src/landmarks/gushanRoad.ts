import * as THREE from 'three';
import { yueFrame, yueGround, type YueData } from './yuewang';
import type { GushanParkData } from './gushanPark';
import type { YulouData } from './yulou';
import { createFanghe, fangheGround, zigPoints } from './fanghe';
import { pathTexture } from './jingciTemple';
import parkData from '../../data/features/gushanpark.json';
import yulouData from '../../data/features/yulou.json';
import wenlanData from '../../data/features/wenlange.json';
import zjlibData from '../../data/features/zjlib.json';
import roadData from '../../data/features/gushanroad.json';
import xilingqiao from '../../data/features/xilingqiao.json';

/**
 * 孤山路（环孤山一圈的石板游步道，约 1915）：线位、路面高度、路两边的地形、路面网格。设计稿（design/gushanroad.html）和主地图（gushanRoadPlace.ts）共用。
 * 考据 docs/research/孤山路.md，线位 data/features/gushanroad.json（世界坐标）。
 * H：自然地形（各景点整平以前）。baidi：白堤中线（public/data/geo.json）。
 * 路面高度：经过俞楼、孤山公园、放鹤亭整平过的地方取它们的地面；其余取地形下包络再顺一顺；两头钉在西泠桥、九曲桥桥面、白堤堤面的高度。
 * 路两边接回原地形按高差放坡，不陡于 1:6（12-04 用户：要缓缓，不要挖山）。
 */
export interface GushanRoad { name: string; w: number; p: THREE.Vector2[]; y: number[]; s: number[]; wv: number[]; bl: number[] }
export function gushanRoadModel(H: (x: number, z: number) => number, baidiAll: [number, number][]) {
  // ---- 三处已有的景点：各自的整平地面 ----
  const PD = parkData as unknown as YueData & GushanParkData, YD = yulouData as unknown as YueData & YulouData;
  const WD = wenlanData as unknown as YueData; // 文澜阁：门前接孤山路，路面要取它的地面（2026-12-04 进主地图）
  const ZD = zjlibData as unknown as YueData; // 浙江图书馆孤山馆舍：门前接孤山路（2026-12-05 主地图先打地基）
  const sites = [PD, YD, WD, ZD].map((D) => { const F = yueFrame(D); return { D, F, G: yueGround(D, (u, v) => H(...F.toWorld(u, v))) }; });
  const FG = fangheGround(H);
  /** 景点整平以后的地面（世界坐标）；flag：这里有没有被景点改过 */
  const siteGround = (x: number, z: number): [number, boolean] => {
    const h0 = H(x, z);
    for (const s of sites) { const [u, v] = s.F.toLocal(x, z); const g = s.G.ground(u, v); if (Math.abs(g - h0) > 0.05) return [g, true]; }
    const g = FG.ground(x, z); if (Math.abs(g - h0) > 0.05) return [g, true];
    return [h0, false];
  };

  // ---- 两座桥的桥头：路在桥头先顺着桥的方向走 6 米，再圆滑地拐（12-04 用户：和放鹤亭下的桥、西泠桥下来都要 smooth 连接）----
  const XP = xilingqiao.placement, xq = xilingqiao.states[0].params;
  const xAx = [Math.sin(THREE.MathUtils.degToRad(XP.heading)), -Math.cos(THREE.MathUtils.degToRad(XP.heading))]; // 桥轴，往东南（孤山那头）为正
  const xEnd: [number, number] = [XP.x + xAx[0] * (xq.length / 2 - 0.3), XP.z + xAx[1] * (xq.length / 2 - 0.3)]; // 东南头桥面末端（主地图那 6 米落地石板由路来接）
  const xFootY = xq.footHeight - 0.04; // 路面顶 = y + 0.06，和桥面末端齐平
  const Z = zigPoints(), unit = (a: number[], b: number[]) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
  // 九曲桥桥面在岸上那段不搭（桥面从岸线往岸上 0.4 米才开始），路要接到桥面真正的端头：先搭一遍放鹤亭读桥的 userData.ends
  const fhProbe = createFanghe({ groundAt: FG.ground, top: FG.top, padY: FG.padY });
  type BEnd = { end: 'start' | 'end'; landing: [number, number, number]; head: { dx: number; dz: number } };
  const bEnds = ((fhProbe.getObjectByName('九曲桥')?.userData.ends ?? []) as BEnd[]);
  const bStart = bEnds.find((e) => e.end === 'start'), bEnd = bEnds.find((e) => e.end === 'end');
  // 端头位置、往桥里的方向（head.dx 朝岸外，取反）；读不到就退回桥线端点
  const zA = bStart ? [bStart.landing[0], bStart.landing[2]] : Z[0], zAd = bStart ? [-bStart.head.dx, -bStart.head.dz] : unit(Z[0], Z[1]);
  const zE = bEnd ? [bEnd.landing[0], bEnd.landing[2]] : Z[Z.length - 1], zEd = bEnd ? [bEnd.head.dx, bEnd.head.dz] : unit(Z[Z.length - 2], Z[Z.length - 1]); // 出桥方向 = 朝岸外
  const zDeckY = (bStart?.landing[1] ?? 1.15) - 0.09; // 路面顶比桥面低 3 厘米（不和桥面叠在同一平面上闪）
  const UNDER = 2; // 路往桥面底下伸 2 米：桥面端头不露缝
  zA[0] += zAd[0] * UNDER; zA[1] += zAd[1] * UNDER; zE[0] -= zEd[0] * UNDER; zE[1] -= zEd[1] * UNDER;
  const STUB = 6;
  const BLEND = 4; // 路两边接回的最小宽度（米）
  // 白堤（同主地图 createCauseway：堤面宽 8、高 0.8，中间 0.7 米条石小径；西端多铺 8 米伸进孤山）。孤山路两头在堤上接进这条小径（12-04 用户：从断的地方连到白堤，smooth 相连）
  const bdTail = baidiAll.filter((p) => p[0] < -400);
  // （白堤西端伸进孤山的堤头不用：路在白堤出地面处对接）
  const BD_TOP = 0.8, BD_PATH_W = 0.7;
  // 白堤在孤山东头钻进地里的那一段（从堤头往东到出地面的点 (−570, 724.5)，再往东地形低于堤面）
  const bdOutI = bdTail.findIndex((p) => p[0] === -570 && p[1] === 724.5);
  const bdLand = bdTail.slice(bdOutI, bdTail.length); // 东 → 西（第一点是白堤出地面处）
  const bdNE = unit(bdTail[bdOutI], bdTail[bdOutI - 1]); // 出地面后往东北（断桥方向）
  const fixEnds = (name: string, pts: [number, number][]): [number, number][] => {
    const q = pts.slice();
    if (name.startsWith('南段')) q.splice(0, 2, xEnd, [xEnd[0] + xAx[0] * STUB, xEnd[1] + xAx[1] * STUB]); // 西泠桥头 → 顺桥 6 米 → 接今天线位（去掉原来贴桥的两点）
    if (name.startsWith('北段西')) {
      q.splice(0, 1, xEnd, [xEnd[0] + xAx[0] * STUB, xEnd[1] + xAx[1] * STUB]); // 同一个桥头分岔往东
      q.splice(q.length - 1, 1, [zA[0] - zAd[0] * STUB, zA[1] - zAd[1] * STUB], [zA[0], zA[1]]); // 顺九曲桥第一段的方向进桥头
    }
    if (name.startsWith('北段东')) q.splice(0, 1, [zE[0], zE[1]], [zE[0] + zEd[0] * STUB, zE[1] + zEd[1] * STUB]); // 顺最后一段直桥的方向出桥头
    // 南段：孤山东头白堤埋在地里（地形 4–5 米、堤面 0.8），大地图上这一百米没有路 → 顺白堤原线位沿东岸铺到白堤出地面的地方，再顺堤往东北走 6 米收进堤上石径
    if (name.startsWith('南段')) q.splice(q.length - 1, 1, ...bdLand.slice().reverse()); // 到白堤出地面处 bdOut 为止，头对头接上，不往堤上伸（12-04 用户：对接就可以了，不要覆盖白堤）
    // 北段东：从西北沿东岸下来，最后顺堤向（东北）在堤上收进石径
    // 北段东：最后 5 米正对堤上石径的侧边走过去，停在石径边上（离中线 0.45 米），不沿着石径走
    if (name.startsWith('北段东')) {
      const C = bdTail[bdTail.length - 5], prev = q[q.length - 2]; let n = [bdNE[1], -bdNE[0]];
      if ((prev[0] - C[0]) * n[0] + (prev[1] - C[1]) * n[1] < 0) n = [-n[0], -n[1]]; // 朝小径来的那一侧
      q.splice(q.length - 1, 1, [C[0] + n[0] * 5, C[1] + n[1] * 5], [C[0] + n[0] * 0.45, C[1] + n[1] * 0.45]);
    }
    return q;
  };
  /** Chaikin 割角 4 遍：拐角变圆弧，两头点不动、头尾一段方向不变（桥头顺接） */
  const chaikin = (pts: [number, number][], n = 4): [number, number][] => {
    let p = pts;
    for (let it = 0; it < n; it++) {
      const q: [number, number][] = [p[0]];
      for (let i = 0; i < p.length - 1; i++) {
        const [a, b] = [p[i], p[i + 1]];
        if (i > 0) q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        if (i < p.length - 2) q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      q.push(p[p.length - 1]); p = q;
    }
    return p;
  };

  // ---- 路：按 1 米重采样，算路面高度 ----
  const roads: GushanRoad[] = (roadData.paths as unknown as { name: string; w: number; pts: [number, number][] }[]).map((P0) => {
    const P = { ...P0, pts: chaikin(fixEnds(P0.name, P0.pts)) };
    const p: THREE.Vector2[] = [], s: number[] = [];
    let acc = 0;
    for (let i = 0; i < P.pts.length - 1; i++) {
      const a = new THREE.Vector2(...P.pts[i]), b = new THREE.Vector2(...P.pts[i + 1]), L = a.distanceTo(b), n = Math.max(1, Math.ceil(L));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) { const q = a.clone().lerp(b, k / n); if (p.length) acc += q.distanceTo(p[p.length - 1]); p.push(q); s.push(acc); }
    }
    const base = p.map((q) => siteGround(q.x, q.y)), N = p.length;
    if (P0.name.startsWith('南段') || P0.name.startsWith('北段西')) base[0] = [xFootY, true]; // 桥头钉在桥面末端高度，往后松弛接顺
    if (P0.name.startsWith('北段西')) base[N - 1] = [zDeckY, true]; // 九曲桥西头：和桥面齐平
    const onBaidi = P0.name.startsWith('南段') || P0.name.startsWith('北段东'), taper = P0.name.startsWith('南段'); // 南段收窄到石径宽、头对头接；北段从侧边接，不收
    // 走在露出地面的白堤堤面上的那几米（离堤中线 4.6 米内、原地形低于堤面）：路面顶 0.92，比堤上条石（顶 0.86–0.885）高 3 厘米，不被堤面盖住、也不贴着闪
    const bdDist = (x: number, z: number) => { let d = 1e9; for (let i = 0; i + 1 < bdTail.length; i++) { const [ax, az] = bdTail[i], [bx, bz] = bdTail[i + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return d; };
    if (onBaidi) p.forEach((q, i) => { if (bdDist(q.x, q.y) < 4.6 && H(q.x, q.y) < BD_TOP + 0.3) base[i] = [BD_TOP + 0.03, true]; }); // 路面顶 0.89：高过堤面草地、和堤上条石（0.86–0.885）齐平对接
    if (P0.name.startsWith('北段东')) base[0] = [zDeckY, true]; // 九曲桥东头
    // 下包络（±4 米最低）再平均（±8 米），景点里固定取景点地面，其余松弛几十遍接顺
    const env = base.map((_, i) => Math.min(...base.slice(Math.max(0, i - 4), i + 5).map((b) => b[0])));
    let y = env.map((_, i) => { const w = env.slice(Math.max(0, i - 8), i + 9); return w.reduce((t, v) => t + v, 0) / w.length; });
    for (let it = 0; it < 60; it++) y = y.map((v, i) => (base[i][1] ? base[i][0] : i === 0 || i === N - 1 ? v : (y[i - 1] + v * 2 + y[i + 1]) / 4));
    y = y.map((v, i) => (base[i][1] ? base[i][0] : Math.max(0.7, v)));
    // 上白堤的最后 14 米路宽收到堤上条石小径的宽度（2.5 / 1.5 → 0.7），顺着接进去
    const tot = s[N - 1], wv = s.map((d) => (taper ? P.w + (BD_PATH_W - P.w) * THREE.MathUtils.smoothstep(d, tot - 14, tot) : P.w));
    // 放坡宽度按路在这一点挖（垫）了多深定：不陡于 1:6，最少 4 米、最多 24 米（搜索半径 28 米以内，过了不会一刀切回）。
    // 12-04 修：原来按每个地形点和路面的高差算，路沿山坡走时坡上的点高差大、放坡宽到几十米，整片坡被往下拉，到 28 米搜索半径外又跳回原地形，切出陡坎
    const g0 = p.map((q) => siteGround(q.x, q.y)[0]), bl = y.map((v, i) => Math.min(24, Math.max(BLEND, 6 * Math.abs(g0[i] - v))));
    return { name: P.name, w: P.w, p, y, s, wv, bl };
  });
  // 最近的路点：4 米一格的哈希
  // 2026-12-06 提速（docs/performance/性能诊断和优化-2026-12-06.md 第 10 节第 1 步）：原来格子键是拼出来的字符串，每次查 225 个格子各拼一次、查一次 Map（开局 2.7 秒）。
  // 改成一整块数组（格号直接算下标）；格子到查询点的最近距离已经不小于当前最近距离的整格、整列跳过（比较是严格小于，跳过的格子里不可能有更近的点）。
  // 遍历顺序、比较式和原来一样，结果逐位相同
  const HC = 4;
  let CI0 = Infinity, CI1 = -Infinity, CJ0 = Infinity, CJ1 = -Infinity;
  for (const r of roads) for (const q of r.p) { const i = Math.floor(q.x / HC), j = Math.floor(q.y / HC); CI0 = Math.min(CI0, i); CI1 = Math.max(CI1, i); CJ0 = Math.min(CJ0, j); CJ1 = Math.max(CJ1, j); }
  const NJ = CJ1 - CJ0 + 1, grid: [number, number][][] = [];
  roads.forEach((r, ri) => r.p.forEach((q, i) => { const k = (Math.floor(q.x / HC) - CI0) * NJ + (Math.floor(q.y / HC) - CJ0); (grid[k] ??= []).push([ri, i]); }));
  // 2026-12-06 加载 Part IV 小步 3：从中心格往外找（先找到近的，剪掉的格子多）。距离相同时按原来的遍历次序（列 a、行 b 从 −7 到 7、格内先后）取最先的那个，
  // 剪枝只剪“最近也比当前远”的（严格大于），所以结果和原来逐位相同
  const ORD = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7];
  const nearest = (x: number, z: number): [number, GushanRoad, number] | null => {
    let best: [number, GushanRoad, number] | null = null, bk = Infinity; const ci = Math.floor(x / HC), cj = Math.floor(z / HC);
    for (const a of ORD) {
      const ii = ci + a; if (ii < CI0 || ii > CI1) continue;
      const cx0 = ii * HC, ex = x < cx0 ? cx0 - x : x > cx0 + HC ? x - (cx0 + HC) : 0;
      if (best && ex > best[0]) continue; // 这一列每格都比当前远
      for (const b of ORD) {
        const jj = cj + b; if (jj < CJ0 || jj > CJ1) continue;
        const cell = grid[(ii - CI0) * NJ + (jj - CJ0)]; if (!cell) continue;
        if (best) { const cz0 = jj * HC, ez = z < cz0 ? cz0 - z : z > cz0 + HC ? z - (cz0 + HC) : 0; if (Math.max(ex, ez) > best[0]) continue; }
        const k0 = ((a + 7) * 15 + (b + 7)) * 4096;
        for (let m = 0; m < cell.length; m++) { const [ri, i] = cell[m], q = roads[ri].p[i], d = Math.hypot(q.x - x, q.y - z); if (!best || d < best[0] || (d === best[0] && k0 + m < bk)) { best = [d, roads[ri], i]; bk = k0 + m; } }
      }
    }
    return best;
  };
  const ground = (x: number, z: number) => {
    const [g] = siteGround(x, z), n = nearest(x, z);
    if (!n) return g;
    const [d, r, i] = n, half = r.wv[i] / 2 + 0.4, ry = r.y[i] - 0.04;
    if (d <= half) return ry;
    const capped = g; // 原来路边 20 米内削土包（坡 35%、20 米处一刀切回原地形），切出陡坎 → 去掉（12-04 用户：明显挖山的痕迹）
    // 接回原地形的宽度按高差放坡：不陡于 1:6（挖深 4 米就放 24 米），不切出陡坎（12-04 用户：要缓缓，不要挖山）
    const bl = r.bl[i];
    if (d >= half + bl) return capped;
    return ry + (capped - ry) * THREE.MathUtils.smoothstep(d, half, half + bl);
  };

  /** 路面（浅灰青石板）和两边石沿 */
  const meshes = (): THREE.Group => {
    const grp = new THREE.Group(); grp.name = '孤山路';
  {
    const tex = pathTexture(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    { // 浅灰（12-04 用户：灰色石头颜色太深）：贴图提亮、压低反差，石缝还看得出
      const c = tex.image as HTMLCanvasElement, g = c.getContext('2d')!, im = g.getImageData(0, 0, c.width, c.height), q = im.data;
      for (let i = 0; i < q.length; i += 4) { const l = 0.3 * q[i] + 0.59 * q[i + 1] + 0.11 * q[i + 2], v = 118 + l * 0.62; q[i] = v * 0.98; q[i + 1] = v * 0.99; q[i + 2] = v; }
      g.putImageData(im, 0, 0); tex.needsUpdate = true;
    }
    const mat = new THREE.MeshStandardMaterial({ map: tex, color: '#d6d8d8', roughness: 0.9, userData: { envScale: 0.15 } });
    const edge = new THREE.MeshStandardMaterial({ color: '#6f6c66', roughness: 0.95, userData: { envScale: 0.2 } });
    for (const r of roads) {
      const top: number[] = [], uv: number[] = [], idx: number[] = [], side: number[] = [], sidx: number[] = [], N = r.p.length;
      for (let i = 0; i < N; i++) {
        const a = r.p[Math.max(0, i - 1)], b = r.p[Math.min(N - 1, i + 1)], t = b.clone().sub(a).normalize(), nx = -t.y, nz = t.x, y = r.y[i] + 0.06;
        for (const sg of [-1, 1]) { const x = r.p[i].x + nx * sg * r.wv[i] / 2, z = r.p[i].y + nz * sg * r.wv[i] / 2; top.push(x, y, z); uv.push(sg < 0 ? 0 : 1, r.s[i] / r.w); side.push(x, y, z, x, y - 0.4, z); }
        if (i < N - 1) {
          const k = 2 * i; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); // 朝上
          for (const o of [0, 2]) { const q = 4 * i + o; sidx.push(q, q + 1, q + 4, q + 4, q + 1, q + 5); }
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.name = `路面·${r.name}`; m.receiveShadow = true; grp.add(m);
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(side, 3)); sg.setIndex(sidx); sg.computeVertexNormals();
      const em = new THREE.Mesh(sg, edge); edge.side = THREE.DoubleSide; em.name = `路沿·${r.name}`; grp.add(em);
    }
  }
    return grp;
  };
  const debugPoints = [zA, zE, xEnd] as number[][]; // 桥头（?debug 画红柱）
  return { roads, ground, siteGround, nearest, meshes, FG, debugPoints };
}

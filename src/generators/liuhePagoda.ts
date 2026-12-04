import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 构件：六和塔（八角十三檐楼阁式木檐塔，"外十三内七"）。2026-12-03 新做（景点卡 docs/research/六和塔.md）。
 *
 * 依据：老照片 1900s–1926（Lockhart、二我轩、YMCA、《亜細亜大観》）；尺寸王士伦《杭州六和塔》（《文物》1981）[二手]。
 * - 通高 59.89 米（塔刹 3.55 米，生铁：圆刹座、两层覆莲、宝珠、葫芦）；八角条石塔基高 0.73 米、每边 13 米。
 * - 十三层，每层一圈白墙身 + 红褐柱子、额枋、窗框，墙上一排深色窗（明层大窗、暗层小窗交替）；
 *   每层一圈灰瓦檐，翼角上翘、檐角挂铁铃（13 × 8 = 104 只，用户 12-03 要挂）；顶上八角攒尖（坡比今天陡，1991 年改缓过）。
 * - 颜色按今天的六和塔（用户 12-03："颜色就按照今天的六和塔来做"；第一稿白墙酱红柱，用户："不是白墙啊！偏红色，但是不是大红色"）：
 *   墙身偏红的浅赭色，柱子窗框同色系深一些，檐底檐口黑，深灰瓦。
 * - 层高、收分、出檐、起翘没有测绘数字，按照片比例和总高推 [推测]。
 *
 * 原点：塔基底面中心，y 向上；一个面朝 +z（南，对江）。
 */
export interface LiuhePagodaParams {
  /** 层数（檐数），默认 13 */
  tiers?: number;
  /** 塔基：每边、高，默认 13、0.73 */
  base?: { side?: number; h?: number; below?: number };
  /** 底层 / 顶层墙身外接圆半径，默认 12.6 / 7.6 */
  r0?: number; r1?: number;
  /** 底层层高、每层递减，默认 4.8、0.15 */
  h0?: number; dh?: number;
  /** 顶上攒尖高、塔刹高，默认 4.95、3.55 */
  roofH?: number; spireH?: number;
  /** 挂铃，默认 true */
  bells?: boolean;
}

type V3 = [number, number, number];

/** 瓦面贴图：灰瓦一垄一垄（沿坡方向的条纹），一张 = 2 米 × 2 米 */
let tileTex: THREE.CanvasTexture | null = null;
function tileTexture(): THREE.CanvasTexture {
  if (tileTex) return tileTex;
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d')!;
  g.fillStyle = 'rgb(118,118,114)'; g.fillRect(0, 0, N, N);
  const lanes = 8; // 2 米 8 垄
  for (let k = 0; k < lanes; k++) {
    const x0 = (k / lanes) * N, w = N / lanes;
    const gr = g.createLinearGradient(x0, 0, x0 + w, 0);
    gr.addColorStop(0, 'rgba(40,40,40,0.55)'); gr.addColorStop(0.18, 'rgba(150,150,146,0.35)'); gr.addColorStop(0.5, 'rgba(170,170,165,0.25)'); gr.addColorStop(0.82, 'rgba(120,120,116,0.2)'); gr.addColorStop(1, 'rgba(40,40,40,0.55)');
    g.fillStyle = gr; g.fillRect(x0, 0, w, N);
  }
  for (let y = 0; y < N; y += N / 10) { g.fillStyle = 'rgba(30,30,30,0.18)'; g.fillRect(0, y, N, 2); } // 一片片瓦的搭接
  let sd = 9; const rnd = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
  const im = g.getImageData(0, 0, N, N), d = im.data;
  for (let i = 0; i < N * N; i++) { const v = (rnd() - 0.5) * 18; d[i * 4] += v; d[i * 4 + 1] += v; d[i * 4 + 2] += v; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (tileTex = t);
}

export function createLiuhePagoda(p: LiuhePagodaParams = {}): THREE.Group {
  const T = p.tiers ?? 13, R0 = p.r0 ?? 12.6, R1 = p.r1 ?? 7.6, // 第一稿 11.2 / 7.0 比 1926 照片细高（塔基每边 13 米）
    H0 = p.h0 ?? 4.8, DH = p.dh ?? 0.15;
  const bs = p.base?.side ?? 13, bh = p.base?.h ?? 0.73, bb = p.base?.below ?? 1.5;
  const ROOF = p.roofH ?? 4.95, SPIRE = p.spireH ?? 3.55;
  const grp = new THREE.Group(); grp.name = '六和塔';

  // 材质（今天的六和塔：白墙、红褐木构、灰瓦、深色窗、铁刹铁铃）
  const M = {
    wall: new THREE.MeshStandardMaterial({ color: '#a86c5a', roughness: 0.92 }), // 偏红的浅赭色（c49a86 在太阳下发白只剩一点粉）（12-03 用户："不是白墙啊！偏红色，但是不是大红色"，按用户给的今天照片）
    wood: new THREE.MeshStandardMaterial({ color: '#74402f', roughness: 0.85 }), // 柱子、额枋、窗框：和墙同一色系、深一些（不是醒目的酱红）
    soffit: new THREE.MeshStandardMaterial({ color: '#0d0b0a', roughness: 0.95, side: THREE.DoubleSide }), // 檐底、檐口：黑（24201d 被地面反光照成灰）（12-03 用户："屋檐下是黑色啊，你是白色"；之前 d6d0c6、aaa49b 都错）、檐口：浅灰白（照片里一层层浅色横线）
    tile: new THREE.MeshStandardMaterial({ color: '#6c6b68', map: typeof document !== 'undefined' ? tileTexture() : null, roughness: 0.85, side: THREE.DoubleSide }),
    window: new THREE.MeshStandardMaterial({ color: '#2a211c', roughness: 0.95 }),
    stone: new THREE.MeshStandardMaterial({ color: '#a49d90', roughness: 0.95 }),
    iron: new THREE.MeshStandardMaterial({ color: '#3a3631', roughness: 0.6, metalness: 0.5 }),
  };
  const parts: Record<keyof typeof M, THREE.BufferGeometry[]> = { wall: [], wood: [], soffit: [], tile: [], window: [], stone: [], iron: [] };
  const push = (k: keyof typeof M, g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; if (!n.getAttribute('uv')) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.getAttribute('position').count * 2), 2)); if (!n.getAttribute('normal')) n.computeVertexNormals(); parts[k].push(n); };
  /** 三角形列表（每 3 个点一个三角形）+ uv → 几何 */
  const tris = (pos: number[], uv: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; };

  // 八角：角点在 22.5° + 45°k（从 +x 往 +z 量），面法向在 45°k，k = 2 那个面朝 +z（南）
  const ang = (k: number) => THREE.MathUtils.degToRad(22.5 + 45 * k);
  const corner = (k: number, r: number): [number, number] => [r * Math.cos(ang(k)), r * Math.sin(ang(k))];
  const apo = (r: number) => r * Math.cos(Math.PI / 8); // 外接圆半径 → 边心距

  // ---- 塔基：八角条石台（往下伸进地面） ----
  const RB = bs / (2 * Math.sin(Math.PI / 8));
  { const g = new THREE.CylinderGeometry(RB, RB + 0.15, bh + bb, 8, 1); g.rotateY(Math.PI / 8 - Math.PI / 2 + Math.PI / 8 * 0); g.translate(0, (bh - bb) / 2, 0); alignOct(g); push('stone', g); }
  // 让 CylinderGeometry 的 8 个角对齐到 22.5° + 45°k
  function alignOct(g: THREE.BufferGeometry) { const pa = g.getAttribute('position'); let best = 0; for (let i = 0; i < pa.count; i++) { const a = Math.atan2(pa.getZ(i), pa.getX(i)); if (Math.hypot(pa.getX(i), pa.getZ(i)) > 1e-3) { best = a; break; } } g.rotateY(-(ang(0) - best)); }

  // ---- 各层 ----
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  let y = bh;
  const tierTop: number[] = [], tierR: number[] = [];
  for (let i = 0; i < T; i++) {
    const h = H0 - DH * i, r = lerp(R0, R1, i / (T - 1)), rN = i < T - 1 ? lerp(R0, R1, (i + 1) / (T - 1)) : r * 0.5;
    const y0 = y, y1 = y + h;
    tierTop.push(y1); tierR.push(r);
    const major = i % 2 === 0; // 明层 / 暗层交替：明层大窗
    // 墙身：八角柱（白），每面一排窗（深色，外面一圈红框），角柱、额枋（红）
    { const g = new THREE.CylinderGeometry(r, r, h, 8, 1, true); alignOct(g); g.translate(0, (y0 + y1) / 2, 0); push('wall', g); }
    const ap = apo(r), edge = 2 * r * Math.sin(Math.PI / 8);
    for (let k = 0; k < 8; k++) {
      const aN = THREE.MathUtils.degToRad(45 * k + 45), nx = Math.cos(aN), nz = Math.sin(aN); // 面法向（两个角中间）
      const tx = -nz, tz = nx; // 沿面方向
      const n = major ? (edge > 7 ? 5 : 4) : (edge > 7 ? 4 : 3), ww = major ? edge / (n * 2.4) : edge / (n * 3.2), wh = major ? h * 0.3 : h * 0.17; // 1926 照片：每面一排四五个小窗（第一稿每面三个大窗）
      const wy = y0 + h * (major ? 0.22 : 0.3) + wh / 2;
      for (let j = 0; j < n; j++) {
        const s = (j - (n - 1) / 2) * (edge / n);
        const cx = nx * (ap + 0.03) + tx * s, cz = nz * (ap + 0.03) + tz * s;
        const frame = new THREE.BoxGeometry(ww + 0.3, wh + 0.3, 0.08); frame.rotateY(Math.atan2(nx, nz)); frame.translate(cx, wy, cz); push('wood', frame);
        const win = new THREE.BoxGeometry(ww, wh, 0.1); win.rotateY(Math.atan2(nx, nz)); win.translate(cx + nx * 0.02, wy, cz + nz * 0.02); push('window', win);
      }
      // 额枋：墙顶一道红色横带
      const beam = new THREE.BoxGeometry(edge + 0.1, 0.45, 0.14); beam.rotateY(Math.atan2(nx, nz)); beam.translate(nx * (ap + 0.05), y1 - 0.5, nz * (ap + 0.05)); push('wood', beam);
      // 平板枋下的栏额 / 腰带：墙脚一道细红带
      const sill = new THREE.BoxGeometry(edge + 0.1, 0.55, 0.12); sill.rotateY(Math.atan2(nx, nz)); sill.translate(nx * (ap + 0.05), y0 + 0.45, nz * (ap + 0.05)); // 墙脚一道红腰带，盖住和下一层瓦面交接那一线 push('wood', sill);
    }
    for (let k = 0; k < 8; k++) { const [cx, cz] = corner(k, r); const col = new THREE.BoxGeometry(0.42, h, 0.42); col.rotateY(-ang(k)); col.translate(cx, (y0 + y1) / 2, cz); push('wood', col); }

    // 檐：从上一层墙脚（rN 往里一点）往外往下，三圈（里、中、外），翼角上翘、外伸
    const ov = lerp(2.4, 1.8, i / (T - 1)), drop = 1.45, lift = 0.75, ext = 0.7, th = 0.28;
    const S = 10; // 每面分段
    const rIn = i < T - 1 ? rN - 0.05 : r * 0.98, yIn = y1 + (i < T - 1 ? 0.25 : 0);
    const ring = (rr: number, yy: number, liftK: number, extK: number) => (k: number, t: number): V3 => {
      const a = THREE.MathUtils.lerp(ang(k), ang(k + 1), t);
      const cor = Math.pow(Math.abs(2 * t - 1), 4); // 只在角上
      // 八角边上的点：两角点连线
      const [ax, az] = corner(k, rr + ext * extK * 1), [bx, bz] = corner(k + 1, rr + ext * extK * 1);
      const [ax0, az0] = corner(k, rr), [bx0, bz0] = corner(k + 1, rr);
      const px = lerp(lerp(ax0, bx0, t), lerp(ax, bx, t), cor), pz = lerp(lerp(az0, bz0, t), lerp(az, bz, t), cor);
      void a;
      return [px, yy + lift * liftK * cor, pz];
    };
    const rings = [ring(rIn, yIn, 0, 0), ring(r + 0.1, y1 - 0.25, 0.1, 0.1), ring(r + ov * 0.55, y1 - drop * 0.72, 0.45, 0.45), ring(r + ov, y1 - drop, 1, 1)];
    const top: number[] = [], tuv: number[] = [], bot: number[] = [], buv: number[] = [], fas: number[] = [], fuv: number[] = [];
    for (let k = 0; k < 8; k++) {
      for (let s = 0; s < S; s++) {
        const t0 = s / S, t1 = (s + 1) / S;
        let v0 = 0;
        for (let q = 0; q < rings.length - 1; q++) {
          const a0 = rings[q](k, t0), b0 = rings[q](k, t1), a1 = rings[q + 1](k, t0), b1 = rings[q + 1](k, t1);
          const sl = Math.hypot(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]);
          const u0 = (k * edge + t0 * edge) / 2, u1 = (k * edge + t1 * edge) / 2, w0 = v0 / 2, w1 = (v0 + sl) / 2; v0 += sl;
          top.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1); tuv.push(u0, w0, u1, w0, u1, w1, u0, w0, u1, w1, u0, w1);
          if (q >= 1) { // 檐底（椽子面，红褐），比瓦面低 th
            const d = (v: V3): V3 => [v[0], v[1] - th, v[2]];
            bot.push(...d(a0), ...d(b1), ...d(b0), ...d(a0), ...d(a1), ...d(b1)); buv.push(0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1);
          }
        }
        // 檐口立面（连瓦面外沿和檐底外沿）
        const o0 = rings[3](k, t0), o1 = rings[3](k, t1);
        fas.push(o0[0], o0[1], o0[2], o1[0], o1[1] - th, o1[2], o1[0], o1[1], o1[2], o0[0], o0[1], o0[2], o0[0], o0[1] - th, o0[2], o1[0], o1[1] - th, o1[2]);
        fuv.push(0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1);
      }
      // 檐角挂铃：外圈角点下面一根细杆、一只铃
      if (p.bells !== false) {
        const tip = rings[3](k, 0);
        const rod = new THREE.CylinderGeometry(0.02, 0.02, 0.45, 4); rod.translate(tip[0], tip[1] - th - 0.22, tip[2]); push('iron', rod);
        const bell = new THREE.LatheGeometry([[0, 0], [0.16, 0], [0.15, 0.06], [0.11, 0.22], [0.06, 0.3], [0, 0.32]].map(([a, b]) => new THREE.Vector2(a, b)), 8);
        bell.translate(tip[0], tip[1] - th - 0.45 - 0.32, tip[2]); push('iron', bell);
      }
    }
    push('tile', tris(top, tuv)); push('soffit', tris(bot, buv)); push('soffit', tris(fas, fuv));
    y = y1;
  }

  // ---- 顶上八角攒尖：凹曲面，外圈翼角起翘 ----
  {
    const r = tierR[T - 1], yb = tierTop[T - 1];
    const prof: [number, number, number][] = [[r + 1.7, -1.2, 1], [r * 0.95, 0.0, 0.15], [r * 0.6, ROOF * 0.38, 0], [r * 0.32, ROOF * 0.7, 0], [0.45, ROOF * 0.97, 0], [0, ROOF, 0]];
    const S = 10, lift = 0.9, ext = 0.8, top: number[] = [], tuv: number[] = [];
    const P = (q: number, k: number, t: number): V3 => {
      const [rr, yy, lk] = prof[q], cor = Math.pow(Math.abs(2 * t - 1), 4);
      const [ax, az] = corner(k, rr + ext * lk), [bx, bz] = corner(k + 1, rr + ext * lk), [ax0, az0] = corner(k, rr), [bx0, bz0] = corner(k + 1, rr);
      return [lerp(lerp(ax0, bx0, t), lerp(ax, bx, t), cor), yb + yy + lift * lk * cor, lerp(lerp(az0, bz0, t), lerp(az, bz, t), cor)];
    };
    for (let k = 0; k < 8; k++) for (let s = 0; s < S; s++) {
      const t0 = s / S, t1 = (s + 1) / S; let v0 = 0;
      for (let q = 0; q < prof.length - 1; q++) {
        const a0 = P(q, k, t0), b0 = P(q, k, t1), a1 = P(q + 1, k, t0), b1 = P(q + 1, k, t1), sl = Math.hypot(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]);
        const u0 = (k + t0) * 2.5, u1 = (k + t1) * 2.5, w0 = v0 / 2, w1 = (v0 + sl) / 2; v0 += sl;
        top.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1); tuv.push(u0, w0, u1, w0, u1, w1, u0, w0, u1, w1, u0, w1);
      }
    }
    push('tile', tris(top, tuv));
    // 垂脊：八条，沿角线（深灰，略高出瓦面）
    for (let k = 0; k < 8; k++) {
      const pts = prof.slice(0, 5).map((_, q) => { const v = P(q, k, 0); return new THREE.Vector3(v[0], v[1] + 0.12, v[2]); });
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.13, 5, false); push('iron', g);
    }
    if (p.bells !== false) for (let k = 0; k < 8; k++) { const tip = P(0, k, 0); const bell = new THREE.LatheGeometry([[0, 0], [0.18, 0], [0.16, 0.07], [0.12, 0.25], [0.06, 0.34], [0, 0.36]].map(([a, b]) => new THREE.Vector2(a, b)), 8); bell.translate(tip[0], tip[1] - 0.9, tip[2]); push('iron', bell); const rod = new THREE.CylinderGeometry(0.02, 0.02, 0.5, 4); rod.translate(tip[0], tip[1] - 0.3, tip[2]); push('iron', rod); }
    // 塔刹（生铁）：圆刹座、两层覆莲、宝珠、葫芦、刹杆
    const ys = yb + ROOF - 0.1;
    const sp: [number, number][] = [[0, 0], [0.75, 0], [0.75, 0.3], [0.55, 0.38], [0.85, 0.62], [0.5, 0.78], [0.75, 1.0], [0.38, 1.12], [0.42, 1.35], [0.55, 1.6], [0.42, 1.85], [0.18, 1.95], [0.32, 2.2], [0.36, 2.45], [0.28, 2.7], [0.12, 2.82], [0.08, 3.3], [0.12, 3.4], [0, 3.55]];
    const spire = new THREE.LatheGeometry(sp.map(([a, b]) => new THREE.Vector2(a, b * SPIRE / 3.55)), 16); spire.translate(0, ys, 0); push('iron', spire);
  }

  for (const k of Object.keys(parts) as (keyof typeof M)[]) {
    if (!parts[k].length) continue;
    const g = mergeGeometries(parts[k].map((q) => { for (const a of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a); return q; }))!;
    const m = new THREE.Mesh(g, M[k]); m.castShadow = true; m.receiveShadow = true; m.name = `六和塔-${k}`; grp.add(m);
  }
  grp.userData.height = y + ROOF + SPIRE - 0.1;
  grp.userData.baseRadius = RB;
  return grp;
}

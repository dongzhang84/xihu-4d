import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 倒角石块（2026-12-03 用户："这个牌坊似乎没有什么立体感"）：边上 r 米圆倒角（两段），面上按 step 米细分（凹处压暗按顶点染色，要有顶点）。
 * 做法同 RoundedBoxGeometry：每个面的网格在离边 r 处多一行，顶点往"内缩 r 的盒子"上投影、再沿方向推出 r；法线 = 推出方向。
 */
function stoneBlock(w: number, h: number, d: number, r = 0.03, step = 0.3): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2];
  r = Math.min(r, ...half.map((v) => v * 0.4));
  const co = (hh: number) => { const L = 2 * hh, n = Math.max(1, Math.ceil((L - 2 * r) / step)), a = [-hh, -hh + r]; for (let i = 1; i < n; i++) a.push(-hh + r + ((L - 2 * r) * i) / n); a.push(hh - r, hh); return a; };
  const C = half.map(co);
  const pos: number[] = [], nor: number[] = [];
  const vtx = (p: number[]) => {
    const q = p.map((v, k) => Math.max(-(half[k] - r), Math.min(half[k] - r, v)));
    const dv = p.map((v, k) => v - q[k]), l = Math.hypot(dv[0], dv[1], dv[2]) || 1, n = dv.map((v) => v / l);
    pos.push(q[0] + n[0] * r, q[1] + n[1] * r, q[2] + n[2] * r); nor.push(n[0], n[1], n[2]);
  };
  for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) {
    const u = (a + 1) % 3, v = (a + 2) % 3, U = C[u], V = C[v];
    const P = (i: number, j: number) => { const p = [0, 0, 0]; p[a] = sg * half[a]; p[u] = U[i]; p[v] = V[j]; return p; };
    for (let i = 0; i < U.length - 1; i++) for (let j = 0; j < V.length - 1; j++) {
      const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
      for (const t of sg > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) vtx(q[t]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** 石面贴图（程序画，可平铺，2 米一张）：暖灰底、低频斑驳、细颗粒、从上往下变淡的雨水痕。只画一次 */
let stoneTexCache: THREE.CanvasTexture | null = null;
export function stoneTexture(): THREE.CanvasTexture {
  if (stoneTexCache) return stoneTexCache;
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d')!;
  let sd = 20261203; const rnd = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
  g.fillStyle = 'rgb(208,202,190)'; g.fillRect(0, 0, N, N);
  const wrap = (fn: (ox: number, oy: number) => void) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) fn(ox, oy); };
  // 斑驳：大小不一的明暗团
  for (let k = 0; k < 220; k++) {
    const x = rnd() * N, y = rnd() * N, rr = 12 + rnd() * 50, dark = rnd() < 0.55, a = 0.02 + rnd() * 0.035; // 12-03 第一稿 0.04–0.11、半径 20–110 像迷彩
    wrap((ox, oy) => { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rr); gr.addColorStop(0, dark ? `rgba(70,64,54,${a})` : `rgba(240,236,226,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x + ox - rr, y + oy - rr, rr * 2, rr * 2); });
  }
  // 雨水痕：从某处往下一道深色细痕，越往下越淡
  for (let k = 0; k < 46; k++) {
    const x = rnd() * N, y0 = rnd() * N, L = 60 + rnd() * 260, wd = 1.5 + rnd() * 5, a = 0.06 + rnd() * 0.12;
    wrap((ox, oy) => { const gr = g.createLinearGradient(0, y0 + oy, 0, y0 + oy + L); gr.addColorStop(0, `rgba(45,42,36,${a})`); gr.addColorStop(1, 'rgba(45,42,36,0)'); g.fillStyle = gr; g.fillRect(x + ox + (rnd() - 0.5) * 2, y0 + oy, wd, L); });
  }
  // 颗粒
  const im = g.getImageData(0, 0, N, N), dd = im.data;
  for (let i = 0; i < N * N; i++) { const v = (rnd() - 0.5) * 26 + (rnd() < 0.02 ? -40 : 0); dd[i * 4] += v; dd[i * 4 + 1] += v; dd[i * 4 + 2] += v; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (stoneTexCache = t);
}

/**
 * 构件库：石牌坊（冲天柱式，默认四柱三间）。2026-12-03 入库（柳浪闻莺 / 钱王祠功德坊）。
 *
 * 形制（二我轩 1908–1911 正面、黄炎培《西湖》1922 斜侧近景）：
 * - 方石柱伸出横枋之上（冲天柱），柱顶云冠：一块方帽石、两侧一对卷云（像一对卷角）、顶上宝珠。
 * - 明间高、次间低。每间上枋、字牌（花板）、下枋三层；明间上枋正中一个宝瓶。下枋两端下面一对雀替。
 * - 每根柱脚：方石墩包住柱子，前后各夹一块约 1.5 米高的石，两侧有圆形浮雕（1922 照片）。
 * - 自带条石台基，往下伸进地面（临水时伸到水下）。
 *
 * 尺寸：只有照片比例（1911 那张量：通宽 ≈ 中柱总高；明间 ≈ 0.5 × 中柱高；次间 ≈ 0.5 × 明间；边柱 ≈ 0.87 × 中柱），
 * 绝对尺寸取一般石坊：中柱连云冠 6.5 米、明间 3.2 米（柱中到柱中）、次间 1.6 米 [推测]。
 *
 * 原点：台基顶面中心（柱脚所在平面），x 沿面宽、z 前后（+z 为正面）、y 向上。
 */
export interface StonePailouParams {
  /** 明间柱中距（米），默认 3.2 */
  center?: number;
  /** 次间柱中距，默认 1.6；0 = 只有一间（两柱） */
  side?: number;
  /** 柱子边长，默认 0.34（1911 照片：柱宽约中柱高的 1/20） */
  post?: number;
  /** 中柱总高（台基顶到宝珠顶），默认 6.5 */
  height?: number;
  /** 边柱高 / 中柱高，默认 0.87 */
  sideRatio?: number;
  /** 明间字牌上的字，按书写顺序给（画的时候从右往左排）。默认"功德坊"：
   *  1929《西湖百景》"祠前有石坊，曰'功德坊'"、《西湖志纂》雍正五年李卫"前更立石坊曰功德坊"；照片里额上 3 字、最右一字像"功"。
   *  额上刻的是不是正好这三个字 [推测]（2026-12-03 用户要写真正的中文）。空串 = 不写字 */
  text?: string;
  /** 台基：高出地面多少、往下伸多深、前后进深，默认 0.35、1.5、2.6 */
  base?: { h?: number; below?: number; depth?: number };
}

export function createStonePailou(p: StonePailouParams = {}, stoneMap?: THREE.Texture): THREE.Group {
  const C = p.center ?? 3.2, S = p.side ?? 1.6, PW = p.post ?? 0.34;
  const H = p.height ?? 6.5, HS = H * (p.sideRatio ?? 0.87);
  const bh = p.base?.h ?? 0.35, bb = p.base?.below ?? 1.5, bd = p.base?.depth ?? 2.6;
  const grp = new THREE.Group();
  grp.name = '石牌坊';

  // 石色：老照片里石坊是暖灰（原来偏蓝紫的青灰，看着像一张平的剪纸）。不贴图时线性反照率约 0.06（场景光很强，0.15 已经发白）；
  // 默认贴程序画的石面（stoneTexture，平均线性约 0.6）→ 颜色按它折算。stoneMap 给了就用给的（条石贴图像大理石花纹，一般不用）
  const map = stoneMap ?? (typeof document !== 'undefined' ? stoneTexture() : null);
  const kk = map ? (stoneMap ? 1 / 0.23 : 1 / 0.6) : 1;
  const stone = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(0.07 * kk, 0.062 * kk, 0.05 * kk, THREE.LinearSRGBColorSpace), // 偏暖：背光面主要靠天光（偏蓝），石头本色不暖一点就发青
    map, roughness: 0.93, metalness: 0, vertexColors: true,
  });
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => {
    g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z); parts.push(g.index ? g.toNonIndexed() : g);
  };
  const box = (w: number, h: number, d: number, x: number, y0: number, z = 0, r = 0.03) => add(stoneBlock(w, h, d, r), x, y0 + h / 2, z);

  // ---- 台基（条石，往下伸进地面）----
  const xs = S > 0 ? [-C / 2 - S, -C / 2, C / 2, C / 2 + S] : [-C / 2, C / 2];
  const W = (xs[xs.length - 1] - xs[0]) + 1.6;
  box(W, bh + bb, bd, 0, -bb);
  box(W + 0.3, 0.12, bd + 0.3, 0, bh - 0.12 - 0.02); // 压面石，略出沿

  // ---- 柱子 + 云冠 + 柱脚 ----
  const capH = 0.95; // 云冠（方帽石 + 宝珠）高
  for (const x of xs) {
    const inner = Math.abs(x) < C / 2 + 0.01;
    const h = inner ? H : HS;
    box(PW, h - capH, PW, x, 0); // 柱身
    // 云冠：方帽石（略宽）+ 束腰 + 宝珠
    box(PW + 0.12, 0.22, PW + 0.12, x, h - capH);
    add(new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.09, 0.1], [0.16, 0.26], [0.17, 0.4], [0.12, 0.56], [0.05, 0.68], [0, 0.73]].map(([r, y]) => new THREE.Vector2(r, y)), 10), x, h - capH + 0.22, 0);
    // 两侧卷云（一对卷角，在立面平面里向外上卷）
    for (const s of [-1, 1]) {
      const curl = new THREE.TorusGeometry(0.2, 0.06, 6, 14, Math.PI * 1.3);
      add(curl, x + s * (PW / 2 + 0.16), h - capH + 0.02, 0, 0, 0, s > 0 ? -0.35 : Math.PI + 0.35);
    }
    // 夹杆石：包住柱脚的方石墩，前后再各夹一块高石（1922 照片：柱脚一排带圆形浮雕的高石，约 1.5 米）
    box(PW + 0.22, 0.9, PW + 0.22, x, 0);
    for (const sz of [-1, 1]) {
      const z0 = sz * (PW / 2 + 0.11 + 0.17);
      box(0.5, 1.5, 0.34, x, 0, z0);
      box(0.56, 0.1, 0.4, x, 1.5, z0, 0.02); // 顶上压一道线脚
      // 两侧圆形浮雕：凸出 8 厘米的圆盘，外圈一道凸棱、中间一个圆钮（原来 4 厘米薄片，看不出）
      const rose = [[0, 0.08], [0.05, 0.08], [0.07, 0.05], [0.12, 0.045], [0.15, 0.07], [0.175, 0.06], [0.185, 0]].map(([rr, y]) => new THREE.Vector2(rr, y));
      for (const sx of [-1, 1]) add(new THREE.LatheGeometry(rose, 20), x + sx * 0.25, 0.95, z0, 0, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2);
    }
  }

  // ---- 枋、字牌、雀替 ----
  type Bay = { x0: number; x1: number; top: number };
  const bays: Bay[] = [];
  bays.push({ x0: -C / 2, x1: C / 2, top: H - capH - 0.35 });
  if (S > 0) for (const s of [-1, 1]) bays.push({ x0: s > 0 ? C / 2 : -C / 2 - S, x1: s > 0 ? C / 2 + S : -C / 2, top: HS - capH - 0.35 });
  const plaques: { x: number; y: number; w: number; h: number; main: boolean }[] = [];
  for (const b of bays) {
    const main = b.x0 === -C / 2 && b.x1 === C / 2;
    const L = b.x1 - b.x0 + PW + 0.24; // 枋穿过柱子、两头出头
    const cx = (b.x0 + b.x1) / 2;
    const ub = main ? 0.34 : 0.28, pl = main ? 0.62 : 0.42, lb = main ? 0.32 : 0.26;
    const yU = b.top - ub, yP = yU - pl, yL = yP - lb;
    box(L, ub, 0.3, cx, yU, 0, 0.035); // 上枋
    box(b.x1 - b.x0 - PW, pl, 0.16, cx, yP); // 字牌 / 花板（比枋薄，凹进去）
    box(L, lb, 0.28, cx, yL, 0, 0.035); // 下枋
    // 线脚：上枋顶、下枋底各一道出沿的薄条（侧面看是一层层的，不是一整块）
    box(L + 0.08, 0.06, 0.36, cx, yU + ub, 0, 0.015);
    box(L + 0.04, 0.05, 0.33, cx, yL - 0.05, 0, 0.015);
    // 字牌四周一圈凸框（框比字牌面高出 4 厘米）
    { const iw = b.x1 - b.x0 - PW, fw = 0.07;
      box(iw, fw, 0.24, cx, yP + pl - fw, 0, 0.015); box(iw, fw, 0.24, cx, yP, 0, 0.015);
      for (const sx of [-1, 1]) box(fw, pl - 2 * fw, 0.24, cx + sx * (iw / 2 - fw / 2), yP + fw, 0, 0.015); }
    plaques.push({ x: cx, y: yP + pl / 2, w: b.x1 - b.x0 - PW - 0.14, h: pl - 0.14, main });
    // 雀替：下枋两端下面的三角托
    for (const s of [-1, 1]) {
      const sh = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(main ? 0.6 : 0.4, 0), new THREE.Vector2(0, -(main ? 0.32 : 0.24))]);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: false });
      g.translate(0, 0, -0.09);
      if (s > 0) g.scale(-1, 1, 1);
      add(g, s < 0 ? b.x0 + PW / 2 : b.x1 - PW / 2, yL, 0);
    }
    // 明间上枋正中宝瓶（1922 照片是葫芦形）
    if (main) add(new THREE.LatheGeometry([[0, 0], [0.2, 0], [0.2, 0.08], [0.1, 0.12], [0.22, 0.3], [0.23, 0.42], [0.1, 0.58], [0.07, 0.62], [0.15, 0.72], [0.15, 0.82], [0.06, 0.94], [0.03, 1.0], [0, 1.04]].map(([r, y]) => new THREE.Vector2(r, y)), 12), cx, b.top, 0);
  }

  // ---- 顶点颜色：每块石头深浅略不同 + 凹处压暗 + 柱脚潮湿发暗 + 顶面亮、底面暗（用户："没有什么立体感"）----
  // 凹处：顶点朝向的那一侧 0.6 米内有别的石块（按包围盒算），越近越暗——枋底、柱和枋交接、字牌框里、柱脚夹缝
  {
    const boxes = parts.map((g) => { g.computeBoundingBox(); return g.boundingBox!; });
    let sd = 7; const rnd = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
    const p = new THREE.Vector3(), n = new THREE.Vector3(), cp = new THREE.Vector3(), R = 0.6;
    parts.forEach((g, i) => {
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      const pa = g.getAttribute('position'), na = g.getAttribute('normal'), col = new Float32Array(pa.count * 3);
      const tint = 0.9 + rnd() * 0.18, warm = (rnd() - 0.5) * 0.06;
      // 只看离这一块够近的石块（12-10 加载停顿：原来每个顶点和全部石块比，柳浪闻莺、抱朴道院各 0.35 秒）。
      // 这一块的顶点都在它自己的包围盒里，两盒之间最近也有 R 远的，盒里任何一点到那一块都不小于 R，原来也是跳过，颜色不变。顺序不变
      const bi = boxes[i], gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, b0 - a1, a0 - b1);
      const near = boxes.map((_, j) => j).filter((j) => j !== i && Math.hypot(gap(bi.min.x, bi.max.x, boxes[j].min.x, boxes[j].max.x), gap(bi.min.y, bi.max.y, boxes[j].min.y, boxes[j].max.y), gap(bi.min.z, bi.max.z, boxes[j].min.z, boxes[j].max.z)) < R + 1e-6);
      for (let k = 0; k < pa.count; k++) {
        p.fromBufferAttribute(pa, k); n.fromBufferAttribute(na, k);
        let occ = 1;
        for (const j of near) {
          if (boxes[j].containsPoint(p)) continue;
          const dist = boxes[j].distanceToPoint(p);
          if (dist >= R) continue;
          boxes[j].clampPoint(p, cp); cp.sub(p);
          const facing = dist < 1e-4 ? 1 : cp.divideScalar(dist).dot(n);
          if (facing < -0.2) continue;
          occ *= 1 - 0.42 * (1 - dist / R) ** 2 * Math.max(0.35, facing);
        }
        if (p.y < 0.8 && n.y < 0.5) occ *= 1 - 0.3 * (1 - p.y / 0.8) ** 2; // 贴着台基
        const damp = p.y < 1.2 ? 0.8 + 0.2 * (p.y / 1.2) : 1; // 柱脚往上 1 米多发暗（潮气、青苔）
        const face = n.y > 0.6 ? 1.1 : n.y < -0.6 ? 0.72 : 1; // 顶面亮、底面暗
        const v = Math.max(0.35, occ) * damp * face * tint;
        col[k * 3] = v * (1 + warm); col[k * 3 + 1] = v; col[k * 3 + 2] = v * (1 - warm) * (p.y < 1.2 ? 0.97 : 1);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    });
  }
  // 合并成一个网格（台基、柱、枋、饰件同一种石材）。法线用各块自己的（倒角石块自带；合并后重算会把相邻块的法线搅在一起）
  for (const g of parts) if (!g.getAttribute('normal')) g.computeVertexNormals();
  const merged = mergeGeometries(parts.map((g) => { if (g.getAttribute('uv')) g.deleteAttribute('uv'); return g; }))!;
  // 按世界坐标铺贴图坐标（三向投影的简化：按法向挑两个轴，1 米 = 0.5 张）
  if (map) {
    const pos = merged.getAttribute('position'), nor = merged.getAttribute('normal'), uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
      const [u, v] = ay > ax && ay > az ? [pos.getX(i), pos.getZ(i)] : ax > az ? [pos.getZ(i), pos.getY(i)] : [pos.getX(i), pos.getY(i)];
      uv[i * 2] = u * 0.5; uv[i * 2 + 1] = v * 0.5;
    }
    merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  const mesh = new THREE.Mesh(merged, stone);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = '石牌坊';
  grp.add(mesh);

  // ---- 字牌刻字：正反两面贴一层，阴刻楷书、从右往左，边上一圈阴刻框；字色压暗、略糊（风化）----
  const text = [...(p.text ?? '功德坊')];
  for (const q of plaques.filter((q) => q.main && text.length)) {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * q.h / q.w);
    const ctx = cv.getContext('2d')!;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = 'rgba(20,19,17,0.35)'; ctx.lineWidth = 8; ctx.strokeRect(20, 14, cv.width - 40, cv.height - 28); // 阴刻边框
    const n = text.length, cw = (cv.width - 80) / n, fs = Math.min(cw * 0.78, cv.height * 0.7);
    ctx.font = `${Math.round(fs)}px "Kaiti SC", STKaiti, KaiTi, "楷体", "Songti SC", STSong, SimSun, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.filter = 'blur(1.2px)';
    for (let k = 0; k < n; k++) {
      const x = 40 + cw * (n - 1 - k) + cw / 2, y = cv.height / 2 + fs * 0.04;
      ctx.fillStyle = 'rgba(14,13,11,0.78)'; ctx.fillText(text[k], x, y);
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const sz of [-1, 1]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(q.w - 0.06, q.h - 0.06), m);
      pl.position.set(q.x, q.y, sz * 0.082); if (sz < 0) pl.rotation.y = Math.PI;
      pl.name = '石牌坊字牌'; grp.add(pl);
    }
  }
  return grp;
}

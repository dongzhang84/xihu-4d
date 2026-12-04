import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

  // 石色：老照片里石坊比周围草木亮，青灰（1922 照片）。目标反照率约 0.14；贴图默认是 stone/deck.jpg（平均线性反照率 0.23），按它折算
  const kk = stoneMap ? 1 / 0.23 : 1;
  const stone = new THREE.MeshStandardMaterial({
    color: stoneMap ? new THREE.Color().setRGB(0.14 * kk, 0.137 * kk, 0.128 * kk, THREE.LinearSRGBColorSpace) : new THREE.Color().setRGB(0.062, 0.06, 0.055, THREE.LinearSRGBColorSpace), // 不贴图时：场景光很强，线性反照率 0.06 看着是青灰（0.15 已经发白）
    map: stoneMap ?? null, roughness: 0.92, metalness: 0,
  });
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => {
    g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z); parts.push(g.index ? g.toNonIndexed() : g);
  };
  const box = (w: number, h: number, d: number, x: number, y0: number, z = 0) => add(new THREE.BoxGeometry(w, h, d), x, y0 + h / 2, z);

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
      add(new THREE.BoxGeometry(0.5, 1.5, 0.34), x, 0.75, z0);
      box(0.56, 0.1, 0.4, x, 1.5, z0); // 顶上压一道线脚
      for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 18), x + sx * 0.26, 0.95, z0, 0, 0, Math.PI / 2); // 两侧圆形浮雕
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
    box(L, ub, 0.3, cx, yU); // 上枋
    box(b.x1 - b.x0 - PW, pl, 0.16, cx, yP); // 字牌 / 花板
    box(L, lb, 0.28, cx, yL); // 下枋
    plaques.push({ x: cx, y: yP + pl / 2, w: b.x1 - b.x0 - PW, h: pl, main });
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

  // 合并成一个网格（台基、柱、枋、饰件同一种石材）
  const merged = mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }))!;
  merged.computeVertexNormals();
  // 按世界坐标铺贴图坐标（三向投影的简化：按法向挑两个轴，1 米 = 0.5 张）
  if (stoneMap) {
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
      pl.position.set(q.x, q.y, sz * 0.101); if (sz < 0) pl.rotation.y = Math.PI;
      pl.name = '石牌坊字牌'; grp.add(pl);
    }
  }
  return grp;
}

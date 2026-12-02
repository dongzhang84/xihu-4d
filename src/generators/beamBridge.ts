import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 构件库：多孔石梁桥（2026-12-02 入库，玉带桥第一次用）。
 *
 * 形制（二我轩 1912 明信片《西湖玉带桥 Yutaichchaio Sihu, Hangchow》）：
 * - 三孔（可调），高大的整块方石墩立在水里，墩顶一道略宽的墩帽；墩顶搭条石梁、铺石板桥面，两墩之间几乎平、过墩后往两头缓降；
 * - 两头是长长的块石引桥（实心桥台），从堤面缓坡升到桥面，侧墙爬满藤蔓；
 * - 桥面两侧石栏：方望柱（柱头略大）+ 柱间栏板，偏白灰（用桥面石）；引桥侧墙可选爬藤（mats.vine）。
 * - 2026-12-02 Y1-1：按用户给的今天玉带桥正侧面照片改（墩不收分、加墩帽、栏杆改白灰、加爬藤），只有玉带桥在用。
 *
 * 原点在湖面高度、桥正中；桥轴沿 x，桥宽沿 z。材质沿用拱桥的条石（wall 侧墙桥墩、deck 桥面）。
 */
export interface BeamBridgeParams {
  /** 各孔净跨（从西到东，米） */
  spans: number[];
  /** 桥墩厚（沿桥轴） */
  pier: number;
  /** 桥面宽 */
  width: number;
  /** 桥两端（第一孔外沿）的桥面高、正中的桥面高（离湖面） */
  endY: number;
  crownY: number;
  /** 引桥长、引桥落地处的高（接堤面） */
  ramp: number;
  footY: number;
  /** 梁厚 */
  beam?: number;
  /** 栏杆高、望柱间距 */
  railHeight?: number;
  postSpacing?: number;
  /**
   * 桥头接岸（雁翅驳岸，2026-12-02 Y2-1，照二我轩 1912《西湖玉带桥》、《曲院风荷》跨虹桥）：引桥脚往外再砌 length 米，
   * 两道块石侧墙从桥的侧墙面接出去、往外张开到 outerHalf（接堤的驳岸墙），墙顶从 footY 降到 outerTop（堤面高），
   * 墙脚砌到湖底；两墙之间填实，顶面条石铺到堤面。侧墙上的藤一直爬到这段墙。拱桥、梁桥都能用（只要给桥轴、半宽、桥脚高）
   */
  wings?: { length: number; outerHalf: number; outerTop: number };
}

export interface BeamBridgeMaterials {
  wall: THREE.Material;
  deck: THREE.Material;
  /** 侧墙爬藤（叶片卡片材质，`createLeafMaterial`）；不给就不爬 */
  vine?: THREE.Material;
}

export function createBeamBridge(p: BeamBridgeParams, mats: BeamBridgeMaterials): THREE.Group {
  const grp = new THREE.Group();
  const B = p.beam ?? 0.55, W = p.width, hw = W / 2;
  const openLen = p.spans.reduce((a, b) => a + b, 0) + p.pier * (p.spans.length - 1);
  const half = openLen / 2, total = half + p.ramp;
  // 桥面高（Y1-1 补：用户的今天照片两墩之间几乎是平的）：中孔到两墩外侧是平的（crownY），过墩以后在边孔上缓缓降到 endY，
  // 引桥段再直线降到 footY。孔数是偶数时没有中孔，平段就是最中间那个墩
  const mid = Math.floor(p.spans.length / 2);
  const flatHalf = p.spans.length % 2 ? p.spans[mid] / 2 + p.pier : p.pier / 2;
  const deckY = (x: number) => {
    const a = Math.abs(x);
    if (a <= flatHalf) return p.crownY;
    if (a <= half) { const t = (a - flatHalf) / (half - flatHalf); return p.crownY + (p.endY - p.crownY) * t * t * (3 - 2 * t) * 0.5 + (p.endY - p.crownY) * t * 0.5; }
    return p.endY + (p.footY - p.endY) * Math.min(1, (a - half) / p.ramp);
  };
  const BOT = -1.6;

  // ---- 桥面板（顶、两侧、底），沿 x 切段 ----
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  const N = 60;
  const xs = Array.from({ length: N + 1 }, (_, i) => -total + (2 * total * i) / N);
  for (let i = 0; i < N; i++) {
    const x0 = xs[i], x1 = xs[i + 1], y0 = deckY(x0), y1 = deckY(x1);
    quad([x0, y0, hw], [x1, y1, hw], [x1, y1, -hw], [x0, y0, -hw]); // 顶
    quad([x0, y0 - B, -hw], [x1, y1 - B, -hw], [x1, y1 - B, hw], [x0, y0 - B, hw]); // 底
    quad([x0, y0 - B, hw], [x1, y1 - B, hw], [x1, y1, hw], [x0, y0, hw]); // 南侧（梁的侧面）
    quad([x1, y1 - B, -hw], [x0, y0 - B, -hw], [x0, y0, -hw], [x1, y1, -hw]); // 北侧
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 2, (pos[i + 1] + pos[i + 2]) / 2);
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  deckGeo.computeVertexNormals();
  grp.add(new THREE.Mesh(deckGeo, mats.deck));

  // ---- 桥台（实心引桥）：桥孔两头到引桥落地，侧墙块石；比桥面窄 2 厘米，顶面低于桥面底，不和桥面板叠 ----
  const walls: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape();
    const xa = half, xb = total; // 本侧引桥的范围（|x|）
    const n = 16;
    sh.moveTo(xa, BOT);
    sh.lineTo(xb + 1.5, BOT);
    sh.lineTo(xb + 1.5, deckY(xb) - B - 0.02);
    for (let k = n; k >= 0; k--) { const x = xa + ((xb - xa) * k) / n; sh.lineTo(x, deckY(x) - B - 0.02); }
    sh.closePath();
    const e = new THREE.ExtrudeGeometry(sh, { depth: W - 0.04, bevelEnabled: false });
    e.translate(0, 0, -(W - 0.04) / 2);
    if (s < 0) e.scale(-1, 1, 1);
    walls.push(s < 0 ? flip(e) : e.toNonIndexed());
  }
  // ---- 桥墩：条石方墩，略收分（底宽顶窄），两头尖一点分水 ----
  let x = -half;
  for (let i = 0; i < p.spans.length - 1; i++) {
    x += p.spans[i];
    const cx = x + p.pier / 2, top = deckY(cx) - B - 0.02;
    // 整块方石柱（不收分），顶上一道略宽的墩帽（Y1-1：用户给的今天玉带桥正侧面照片）
    const capH = 0.35, colTop = top - capH;
    const g = new THREE.BoxGeometry(p.pier, colTop - BOT, W + 0.4);
    g.translate(cx, (colTop + BOT) / 2, 0);
    walls.push(g.toNonIndexed());
    const cap = new THREE.BoxGeometry(p.pier + 0.3, capH, W + 0.7);
    cap.translate(cx, colTop + capH / 2, 0);
    walls.push(cap.toNonIndexed());
    x += p.pier;
  }
  const wallGeo = mergeGeometries(walls.map((w) => { const q = w.index ? w.toNonIndexed() : w; q.deleteAttribute('uv'); return q; }));
  // 贴图坐标：按世界米数，侧面用 x / z 和 y
  const wp = wallGeo.attributes.position as THREE.BufferAttribute;
  wallGeo.computeVertexNormals();
  const wn = wallGeo.attributes.normal as THREE.BufferAttribute;
  const wuv = new Float32Array(wp.count * 2);
  for (let k = 0; k < wp.count; k++) {
    const side = Math.abs(wn.getZ(k)) > Math.abs(wn.getX(k));
    wuv[2 * k] = (side ? wp.getX(k) : wp.getZ(k)) / 3;
    wuv[2 * k + 1] = wp.getY(k) / 3;
  }
  wallGeo.setAttribute('uv', new THREE.BufferAttribute(wuv, 2));
  grp.add(new THREE.Mesh(wallGeo, mats.wall));

  // ---- 石栏：方望柱 + 矮栏板，两侧；引桥落地前 1.5 米收住 ----
  const RH = p.railHeight ?? 0.75, ps = p.postSpacing ?? 2.0;
  const rail: THREE.BufferGeometry[] = [];
  const end = total - 1.5;
  const nP = Math.round((2 * end) / ps);
  for (const z of [hw - 0.12, -hw + 0.12]) {
    for (let k = 0; k <= nP; k++) {
      const px = -end + (2 * end * k) / nP, y = deckY(px);
      const post = new THREE.BoxGeometry(0.2, RH + 0.12, 0.2); post.translate(px, y + (RH + 0.12) / 2, z); rail.push(post);
      const cap = new THREE.BoxGeometry(0.26, 0.12, 0.26); cap.translate(px, y + RH + 0.18, z); rail.push(cap);
      if (k < nP) {
        const nx = -end + (2 * end * (k + 1)) / nP, y1 = deckY(nx);
        const L = Math.hypot(nx - px, y1 - y), ang = Math.atan2(y1 - y, nx - px);
        const panel = new THREE.BoxGeometry(L - 0.2, RH * 0.55, 0.12);
        panel.rotateZ(ang);
        panel.translate((px + nx) / 2, (y + y1) / 2 + RH * 0.3, z);
        rail.push(panel);
      }
    }
  }
  grp.add(new THREE.Mesh(mergeGeometries(rail.map((g) => g.toNonIndexed())), mats.deck)); // 栏杆偏白灰，用桥面石

  // ---- 桥头接岸（雁翅驳岸）：见 BeamBridgeParams.wings ----
  const wingWalls: { s: number; zs: number; x0: number; x1: number; h0: number; h1: number; y0: number; y1: number }[] = [];
  if (p.wings) {
    const wg = p.wings, n = 10, BOTW = -1.5;
    const wpos: number[] = [], wuvs: number[] = [], tpos: number[] = [], tuv: number[] = [];
    for (const s of [-1, 1]) {
      const half_ = (t: number) => hw + 0.03 + (wg.outerHalf - hw - 0.03) * t;
      const topAt = (t: number) => p.footY + (wg.outerTop - p.footY) * t;
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n, x0 = s * (total + wg.length * t0), x1 = s * (total + wg.length * t1);
        for (const zs of [1, -1]) {
          const z0 = zs * half_(t0), z1 = zs * half_(t1), y0 = topAt(t0), y1 = topAt(t1);
          // 外立面（法线朝外：按 s、zs 定绕向）
          const A = [x0, BOTW, z0], Bv = [x1, BOTW, z1], Cv = [x1, y1, z1], D = [x0, y0, z0];
          const flip = s * zs < 0; // 法线朝外
          const tri = flip ? [A, Cv, Bv, A, D, Cv] : [A, Bv, Cv, A, Cv, D];
          for (const v of tri) wpos.push(...v);
          const L = Math.hypot(x1 - x0, z1 - z0), u0 = wg.length * t0;
          const uvq = flip ? [[u0, BOTW], [u0 + L, y1], [u0 + L, BOTW], [u0, BOTW], [u0, y0], [u0 + L, y1]] : [[u0, BOTW], [u0 + L, BOTW], [u0 + L, y1], [u0, BOTW], [u0 + L, y1], [u0, y0]];
          for (const [a, b] of uvq) wuvs.push(a / 3, b / 3);
          wingWalls.push({ s, zs, x0, x1, h0: z0, h1: z1, y0, y1 });
        }
        // 顶面：两墙之间条石铺面
        const a0 = [x0, topAt(t0), half_(t0)], a1 = [x1, topAt(t1), half_(t1)], b1 = [x1, topAt(t1), -half_(t1)], b0 = [x0, topAt(t0), -half_(t0)];
        const up = s > 0 ? [a0, a1, b1, a0, b1, b0] : [a0, b1, a1, a0, b0, b1];
        for (const v of up) { tpos.push(...v); tuv.push(v[0] / 2, v[2] / 2); }
      }
    }
    const wgeo = new THREE.BufferGeometry();
    wgeo.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
    wgeo.setAttribute('uv', new THREE.Float32BufferAttribute(wuvs, 2));
    wgeo.computeVertexNormals();
    const wm = new THREE.Mesh(wgeo, mats.wall); wm.userData.revet = true; wm.name = '玉带桥桥头驳岸';
    const tgeo = new THREE.BufferGeometry();
    tgeo.setAttribute('position', new THREE.Float32BufferAttribute(tpos, 3));
    tgeo.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2));
    tgeo.computeVertexNormals();
    grp.add(wm, new THREE.Mesh(tgeo, mats.deck));
  }

  // ---- 侧墙爬藤：两头引桥（桥台）侧墙上一片片叶子，贴墙 3 厘米（二我轩 1912：引桥侧墙爬满藤） ----
  if (mats.vine) {
    const leaves: THREE.BufferGeometry[] = [];
    let sd = 7;
    const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (const s of [-1, 1]) for (const zs of [1, -1]) {
      const n = Math.round(p.ramp * 9);
      for (let k = 0; k < n; k++) {
        const ax = half + rnd() * p.ramp, top = deckY(ax) - B - 0.1;
        if (top < 0.3) continue;
        const y = 0.05 + Math.pow(rnd(), 0.7) * (top - 0.05), sz = 0.5 + rnd() * 0.5;
        const g = new THREE.PlaneGeometry(sz, sz * (0.8 + rnd() * 0.5));
        g.rotateZ((rnd() - 0.5) * 0.8);
        if (zs < 0) g.rotateY(Math.PI);
        g.translate(s * ax, y, zs * ((W - 0.04) / 2 + 0.03));
        leaves.push(g);
      }
    }
    // 藤从引桥侧墙一直爬到桥头驳岸（Y2-1）
    for (const w of wingWalls) {
      const L = Math.hypot(w.x1 - w.x0, w.h1 - w.h0), cnt = Math.round(L * 7);
      for (let k = 0; k < cnt; k++) {
        const t = rnd(), x = w.x0 + (w.x1 - w.x0) * t, z = w.h0 + (w.h1 - w.h0) * t, top = w.y0 + (w.y1 - w.y0) * t;
        const y = 0.05 + Math.pow(rnd(), 0.7) * (top - 0.15), sz = 0.45 + rnd() * 0.45;
        const g = new THREE.PlaneGeometry(sz, sz * (0.8 + rnd() * 0.5));
        g.rotateZ((rnd() - 0.5) * 0.8);
        if (w.zs < 0) g.rotateY(Math.PI); // 叶片朝墙外（墙只张开十几度，不再细转）
        g.translate(x, y, z + w.zs * 0.04);
        leaves.push(g);
      }
    }
    if (leaves.length) grp.add(new THREE.Mesh(mergeGeometries(leaves), mats.vine));
  }

  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  grp.userData.kind = '桥';
  return grp;
}

/** 镜像后三角形绕向反了，翻回来 */
function flip(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const q = g.toNonIndexed();
  const p = q.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 3) {
    for (let c = 0; c < 3; c++) { const t = p.getComponent(i + 1, c); p.setComponent(i + 1, c, p.getComponent(i + 2, c)); p.setComponent(i + 2, c, t); }
  }
  return q;
}

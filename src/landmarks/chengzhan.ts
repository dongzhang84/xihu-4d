import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { redBrickTexture } from '../generators/collegeHall';
import { meterUV, stoneSlabTexture, stairsGeo, treeAt } from './siteKit';

/**
 * 杭州城站（1910 年落成的城内车站，"杭州站"，1937-12 炸毁）设计稿 1（2026-12-06，用户："你是不是已经有足够的信心建模了？……独立建模"）。
 * 独立页面 design/chengzhan.html，不进主地图。考据 docs/research/城站.md。
 *
 * 局部坐标：长边沿 x（顺铁路），正面朝 +z（朝城里、站前广场），背面 −z 依次是站台、两股铁轨、岛式站台、城墙、贴沙河。y = 0 是广场地面，站房室内地坪 0.6（石台基）。
 * 照片依据（pictures/杭州老城/）：
 * - 正面全景（Commons，1910–1937，从左前方拍）：从左到右 左山墙楼 · 左翼 · 钟楼 · 右翼 · 右山墙楼。照片只有 550 像素，两翼开间数看不准：左翼像"两大拱 + 窄间"，右翼像四间。
 *   和 UMN（钟楼左边四间：一窗间 + 两大拱外廊 + 一窄间，三座小塔）、炸后照合起来，按"两侧对称"（杭州日报）定成每翼 窗间 3.6 + 大拱 4.2 × 2 + 窄间 2.4（靠钟楼）。
 *   三张照片里山墙都不在山墙楼两扇窗的正中、偏外——说明山墙楼正面只有一开间（楼下一大拱窗、楼上三联窗），挨着的那扇是翼上的"窗间"。
 *   上下两层都是拱券外廊（深、黑）；山墙楼弧线阶梯山墙，中间两扇拱窗、圆形徽饰、顶上小尖塔；转角和开间之间的柱墩冒出檐口，顶上洋葱头小塔；钟楼三层，四角洋葱头小塔，肋穹顶 + 尖塔。
 * - 《东南日报》1937-02 特刊（斜看钟楼和一翼）：钟楼二层三联窗四根细柱、一层大拱门两边石柱、钟面、侧面圆饰、上层拱廊里铁栏杆、门前石阶和矮墙。
 *   这张照片和全景照、炸后照比，雨棚和"窄间 + 大拱"的那一翼左右对调了，判断是印刷时翻了版（左右镜像）；按全景照摆。
 * - UMN 站前广场（1913–1925）：灰色四坡屋顶（铁皮或石板，浅灰）、屋脊上一道小栏杆、穹顶浅灰；匾"杭州城站"从右往左；门前一大片土广场、圆形矮绿篱花坛。
 * - 炸后（1937–38）：墙很厚（约 0.5–0.7 米），山墙楼侧面也开拱窗。
 *
 * 尺寸（从全景照比例反推，[推测]）：一层层高约 5 米为尺子（照片里一层 ≈ 拱高 + 腰线），大拱开间 4.2 米、窄间 2.4、窗间 3.6，钟楼面宽 6.4 米、山墙楼面宽 7.5 米（正面一开间）、
 * 两翼进深 11 米、山墙楼 13 米 → 总面宽 50.2 米、占地约 590 平方米、两层约 1180 平方米，和"建筑面积 1210.77 平方米"对得上。
 * 高：檐口 10.6、女儿墙顶 11.6；山墙楼檐 11.4、山墙尖 17.4、小尖塔顶约 18.6；钟楼主体 13、钟楼顶层 16.6、穹顶顶 19.5、尖塔尖约 23.4（照片量 23–25 米）。
 * 推测 [推测]：背面（站台一面）、两个侧面没有照片，背面按正面的开间开门窗、不做外廊；站台不做雨棚（没有照片）；站台高 0.5 米；铁轨、城墙、河按 1915 地图的顺序摆，间距是估的。
 */

type V3 = [number, number, number];
const BAY = 4.2, NARROW = 2.4, WINB = 3.6, TW = 6.4, PW = 7.5;
const WINGW = WINB + 2 * BAY + NARROW; // 一翼：窗间 + 两大拱 + 窄间 = 14.4
/** 从左到右（−x → +x）各段的 x 范围 */
export const CZ = (() => {
  const L0 = -TW / 2 - WINGW; // 左翼左端
  return {
    pavL: [L0 - PW, L0] as [number, number],
    wingL: [L0, -TW / 2] as [number, number],
    tower: [-TW / 2, TW / 2] as [number, number],
    wingR: [TW / 2, TW / 2 + WINGW] as [number, number],
    pavR: [TW / 2 + WINGW, TW / 2 + WINGW + PW] as [number, number],
  };
})();
const FL = 0.6; // 室内地坪
const WF = 5.5, WB = -5.5; // 两翼正面外皮、背面外皮
const PF = 6.5, PB = -6.5; // 山墙楼正面、背面
const TF = 6.4; // 钟楼正面
const EAVE = 10.8, PARA = 11.6; // 两翼檐口顶、女儿墙顶
const PEAVE = 11.4; // 山墙楼檐
const TTOP = 13.0; // 钟楼主体顶

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}
/** 范围盒 */
const bx = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => box(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

type Hole = { u0: number; u1: number; y0: number; y1: number; arch?: boolean };
/** 拱或方洞的路径（形状坐标 u, y） */
function holePath(h: Hole): THREE.Path {
  const p = new THREE.Path(), r = (h.u1 - h.u0) / 2, c = (h.u0 + h.u1) / 2;
  p.moveTo(h.u0, h.y0); p.lineTo(h.u1, h.y0);
  if (h.arch) { p.lineTo(h.u1, h.y1 - r); p.absarc(c, h.y1 - r, r, 0, Math.PI, false); } else { p.lineTo(h.u1, h.y1); p.lineTo(h.u0, h.y1); }
  p.lineTo(h.u0, h.y0); return p;
}
/** 开洞的墙板：外轮廓 pts（u, y），洞 holes，厚 t；返回形状平面内（u → x，y → y，厚度 z 0..t） */
function slab(pts: [number, number][], holes: Hole[], t: number): THREE.BufferGeometry {
  const sh = new THREE.Shape(pts.map(([u, y]) => new THREE.Vector2(u, y)));
  for (const h of holes) sh.holes.push(holePath(h));
  return new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 14 });
}
const rect = (u0: number, u1: number, y0: number, y1: number): [number, number][] => [[u0, y0], [u1, y0], [u1, y1], [u0, y1]];
/** 拱券石圈（只上半圈）：拱半径 r、圈宽 w、厚 t，圆心 (c, ys) */
function archRing(c: number, ys: number, r: number, w: number, t: number): THREE.BufferGeometry {
  const sh = new THREE.Shape();
  sh.moveTo(c + r + w, ys); sh.absarc(c, ys, r + w, 0, Math.PI, false); sh.lineTo(c - r, ys); sh.absarc(c, ys, r, Math.PI, 0, true); sh.lineTo(c + r + w, ys);
  return new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 14 });
}
/** 洋葱头：车床旋转。r 最大半径、h 高 */
function onion(r: number, h: number, segs = 12): THREE.BufferGeometry {
  const prof: THREE.Vector2[] = [];
  const P: [number, number][] = [[0.55, 0], [0.8, 0.1], [1.0, 0.28], [0.96, 0.45], [0.7, 0.62], [0.36, 0.78], [0.16, 0.9], [0.06, 1.0], [0.001, 1.04]];
  for (const [a, b] of P) prof.push(new THREE.Vector2(a * r, b * h));
  return new THREE.LatheGeometry(prof, segs);
}
/** 一座小塔：八角柱身 + 线脚 + 洋葱头 + 尖。底在 (x, y, z) */
function turret(x: number, y: number, z: number, r: number, shaftH: number, out: Record<string, THREE.BufferGeometry[]>) {
  out.stone.push(new THREE.CylinderGeometry(r, r, shaftH, 8).translate(x, y + shaftH / 2, z));
  out.stone.push(new THREE.CylinderGeometry(r * 1.25, r * 1.25, 0.14, 8).translate(x, y + shaftH + 0.05, z)); // 顶上一道线脚
  out.dome.push(onion(r * 1.25, r * 2.6).translate(x, y + shaftH + 0.1, z));
  out.dome.push(new THREE.ConeGeometry(r * 0.12, r * 1.2, 6).translate(x, y + shaftH + 0.1 + r * 2.6 + r * 0.55, z));
}

function clockTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  g.fillStyle = '#2b2a28'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#ece8de'; g.beginPath(); g.arc(S / 2, S / 2, S * 0.47, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#1d1c1a'; g.lineWidth = 4; g.beginPath(); g.arc(S / 2, S / 2, S * 0.43, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#1d1c1a'; g.font = 'bold 24px "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const R = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  R.forEach((t, i) => { const a = (i / 12) * Math.PI * 2; g.fillText(t, S / 2 + Math.sin(a) * S * 0.35, S / 2 - Math.cos(a) * S * 0.35); });
  const hand = (a: number, l: number, w: number) => { g.lineWidth = w; g.beginPath(); g.moveTo(S / 2, S / 2); g.lineTo(S / 2 + Math.sin(a) * l, S / 2 - Math.cos(a) * l); g.stroke(); };
  hand((4.9 / 12) * Math.PI * 2, S * 0.2, 7); hand((55 / 60) * Math.PI * 2, S * 0.32, 4); // 约 4 点 55 分（UMN 照片）
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** 匾：浅底黑字，字从右往左 */
function plaqueTexture(text: string): THREE.CanvasTexture {
  const chars = [...text], px = 150, c = document.createElement('canvas'); c.width = chars.length * px + 80; c.height = px + 60; const g = c.getContext('2d')!;
  g.fillStyle = '#d9d3c4'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#4a463e'; g.lineWidth = 10; g.strokeRect(12, 12, c.width - 24, c.height - 24);
  g.fillStyle = '#1e1d1b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${px * 0.8}px "STKaiti", "Kaiti SC", "KaiTi", "PingFang SC", serif`;
  chars.forEach((ch, i) => g.fillText(ch, 40 + (chars.length - 1 - i + 0.5) * px, c.height / 2 + 4));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** 铁栏杆（透明贴图）：竖条 + 上下横杆 + 一排圈 */
function railTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 64); g.strokeStyle = '#1f1f1f'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, 4); g.lineTo(256, 4); g.moveTo(0, 60); g.lineTo(256, 60); g.stroke();
  g.lineWidth = 2.5; for (let x = 8; x < 256; x += 16) { g.beginPath(); g.moveTo(x, 4); g.lineTo(x, 60); g.stroke(); }
  for (let x = 16; x < 256; x += 32) { g.beginPath(); g.arc(x, 32, 9, 0, Math.PI * 2); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
/** 绿篱：深绿带斑 */
function hedgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#34462c'; g.fillRect(0, 0, 128, 128);
  let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) { const v = r(); g.fillStyle = `rgba(${40 + v * 60},${60 + v * 70},${30 + v * 30},0.7)`; g.beginPath(); g.arc(r() * 128, r() * 128, 1.5 + r() * 3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
/** 城墙石：灰色条石（大块，深缝） */
function wallStoneTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  g.fillStyle = '#4c4b46'; g.fillRect(0, 0, S, S);
  let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rows = 8, rh = S / rows;
  for (let row = 0; row < rows; row++) { let x = -r() * 60; while (x < S) { const w = 50 + r() * 50, v = 104 + r() * 40; g.fillStyle = `rgb(${v},${v - 2},${v - 8})`; g.fillRect(x + 2, row * rh + 2, w - 4, rh - 4); x += w; } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/** 主地图用的选项：foundation 只要地基（石台基、台阶、站台、道床、绿篱圈）；noWall 不放自带的城墙（主地图城墙已有）；noTrees 不种花坛里的树 */
export interface ChengzhanOpts { foundation?: boolean; noWall?: boolean; noTrees?: boolean }
/** 地基这一步放的几组 */
const FOUNDATION_KEYS = new Set(['plinth', 'platform', 'ballast', 'sleeper', 'railsteel', 'hedge']);
export function createChengzhan(opt: ChengzhanOpts = {}): THREE.Group {
  const grp = new THREE.Group(); grp.name = opt.foundation ? '城站（地基）' : '城站（设计稿 1）';
  const out: Record<string, THREE.BufferGeometry[]> = { brick: [], stone: [], roof: [], dome: [], dark: [], door: [], plinth: [], platform: [], ballast: [], sleeper: [], railsteel: [], wall: [], hedge: [], rail: [] };
  const brick = out.brick, stone = out.stone, dark = out.dark, door = out.door;

  // ---------- 两翼：拱券外廊（上下两层）----------
  const wing = (x0: number, x1: number, bays: ('big' | 'narrow' | 'win')[]) => {
    const W = (b: string) => (b === 'big' ? BAY : b === 'win' ? WINB : NARROW);
    const xa = x0 - 0.2, xb = x1 + 0.2; // 两头插进山墙楼、钟楼 0.2
    const sa = x0 - 0.15, sb = x1 + 0.15; // 石构件少插 5 厘米（端头不和砖墙端头共面）
    const holes: Hole[] = [], rings: [number, number, number][] = [], rails: [number, number][] = [], piers: number[] = [x0];
    let x = x0;
    for (const b of bays) {
      const w = W(b), c = x + w / 2;
      if (b === 'win') { // 靠山墙楼的一间：实墙开拱窗，不是外廊（UMN、全景照）
        holes.push({ u0: c - 0.9, u1: c + 0.9, y0: 1.4, y1: 4.6, arch: true }, { u0: c - 0.9, u1: c + 0.9, y0: 6.3, y1: 9.6, arch: true });
        rings.push([c, 3.7, 0.9], [c, 8.7, 0.9]);
        dark.push(bx(c - 0.95, c + 0.95, 1.35, 4.65, WF - 0.27, WF - 0.23), bx(c - 0.95, c + 0.95, 6.25, 9.65, WF - 0.27, WF - 0.23));
        stone.push(bx(c - 1.1, c + 1.1, 1.22, 1.43, WF - 0.45, WF + 0.12), bx(c - 1.1, c + 1.1, 6.12, 6.33, WF - 0.45, WF + 0.12));
        const xe = b === bays[0] ? x + w : x; brick.push(bx(xe - 0.15, xe + 0.15, -0.2, EAVE - 0.1, 2.35, WF - 0.45)); // 外廊尽头的隔墙
      } else if (b === 'big') {
        holes.push({ u0: c - 1.5, u1: c + 1.5, y0: FL - 0.01, y1: 4.7, arch: true }, { u0: c - 1.5, u1: c + 1.5, y0: 5.9, y1: 9.7, arch: true });
        rings.push([c, 3.2, 1.5], [c, 8.2, 1.5]); rails.push([c, 3.0]);
        stone.push(bx(c - 1.6, c + 1.6, 5.7, 5.98, WF - 0.55, WF + 0.1)); // 上层拱脚下的石槛
      } else {
        holes.push({ u0: c - 0.55, u1: c + 0.55, y0: 1.5, y1: 4.5, arch: true }, { u0: c - 0.55, u1: c + 0.55, y0: 6.5, y1: 9.4, arch: true });
        rings.push([c, 3.95, 0.55], [c, 8.85, 0.55]);
        dark.push(bx(c - 0.6, c + 0.6, 1.45, 4.6, WF - 0.3, WF - 0.26), bx(c - 0.6, c + 0.6, 6.45, 9.5, WF - 0.3, WF - 0.26)); // 窗玻璃（墙厚中间）
        stone.push(bx(c - 0.7, c + 0.7, 1.33, 1.53, WF - 0.45, WF + 0.1), bx(c - 0.7, c + 0.7, 6.33, 6.53, WF - 0.45, WF + 0.1)); // 窗台
      }
      x += w; piers.push(x);
    }
    // 正面墙（含女儿墙），厚 0.5
    brick.push(slab(rect(xa, xb, -0.2, PARA), holes, 0.5).translate(0, 0, WF - 0.5));
    for (const [c, ys, r] of rings) stone.push(archRing(c, ys, r, 0.28, 0.08).translate(0, 0, WF + 0.01));
    // 外廊里：后墙（房间）、楼板、顶板
    brick.push(bx(xa, xb, -0.2, EAVE - 0.05, WB, 2.4));
    stone.push(bx(sa, sb, 5.3, 5.75, 2.3, WF - 0.4), bx(sa, sb, 10.0, 10.4, 2.3, WF - 0.4));
    // 外廊后墙上的门窗（每个大开间一门一窗）
    x = x0;
    for (const b of bays) {
      const w = W(b), c = x + w / 2; x += w;
      if (b === 'narrow') continue;
      if (b === 'big') {
      door.push(bx(c - 0.8, c + 0.8, FL, FL + 3.1, 2.41, 2.46)); door.push(bx(c - 0.7, c + 0.7, 6.3, 8.9, 2.41, 2.46)); }
      // 背面（站台一面）[推测]：同开间开门、窗
      door.push(bx(c - 0.8, c + 0.8, FL, FL + 3.1, WB - 0.06, WB - 0.01)); dark.push(bx(c - 0.7, c + 0.7, 6.3, 8.9, WB - 0.06, WB - 0.01));
      stone.push(bx(c - 1.0, c + 1.0, FL + 3.1, FL + 3.4, WB - 0.1, WB + 0.05), bx(c - 0.9, c + 0.9, 6.1, 6.3, WB - 0.12, WB + 0.05));
    }
    // 腰线、檐口（正面、背面）
    stone.push(bx(sa, sb, 5.3, 5.7, WF - 0.05, WF + 0.12), bx(sa, sb, 10.2, 10.6, WF - 0.1, WF + 0.28), bx(sa, sb, PARA - 0.04, PARA + 0.12, WF - 0.55, WF + 0.05));
    stone.push(bx(sa, sb, 5.3, 5.7, WB - 0.12, WB + 0.05), bx(sa, sb, 10.35, 10.85, WB - 0.3, WB + 0.1));
    // 柱墩（开间之间），冒出女儿墙，顶上洋葱头小塔
    for (const px of piers) {
      if (Math.abs(px - CZ.wingL[0]) < 0.01 || Math.abs(px - CZ.wingR[1]) < 0.01 || Math.abs(Math.abs(px) - TW / 2) < 0.01) continue; // 两头有山墙楼、钟楼的柱墩
      brick.push(bx(px - 0.45, px + 0.45, 0.3, PARA + 0.45, WF - 0.2, WF + 0.33));
      stone.push(bx(px - 0.55, px + 0.55, PARA + 0.45, PARA + 0.6, WF - 0.3, WF + 0.43));
      turret(px, PARA + 0.6, WF + 0.06, 0.3, 0.7, out);
    }
    // 上层拱里的铁栏杆
    for (const [c] of rails) { out.rail.push(new THREE.PlaneGeometry(3.0, 1.0).translate(c, 6.4, WF - 0.22)); }
    // 四坡顶（藏在女儿墙后）
    out.roof.push(hipRoof(xb - xa, 10.9, EAVE, 26).translate((xa + xb) / 2, 0, -0.55));
  };
  wing(CZ.wingL[0], CZ.wingL[1], ['win', 'big', 'big', 'narrow']);
  wing(CZ.wingR[0], CZ.wingR[1], ['narrow', 'big', 'big', 'win']);

  // ---------- 山墙楼（两头）----------
  const pavilion = (x0: number, x1: number, outerSide: -1 | 1) => {
    const xc = (x0 + x1) / 2, hw = (x1 - x0) / 2;
    // 正面一开间：楼下一扇大拱窗，楼上三联拱窗（全景照左山墙楼）
    const winF: Hole[] = [{ u0: xc - 0.95, u1: xc + 0.95, y0: 1.4, y1: 4.6, arch: true }, ...[-0.95, 0, 0.95].map((d) => ({ u0: xc + d - 0.38, u1: xc + d + 0.38, y0: 6.3, y1: 9.3, arch: true }))];
    // 正面、背面墙板（厚 0.5）
    brick.push(slab(rect(x0 + 0.1, x1 - 0.1, -0.2, PEAVE - 0.4), winF, 0.5).translate(0, 0, PF - 0.5));
    brick.push(slab(rect(x0 + 0.1, x1 - 0.1, -0.2, PEAVE - 0.4), winF, 0.5).translate(0, 0, PB));
    for (const h of winF) {
      const c = (h.u0 + h.u1) / 2, r = (h.u1 - h.u0) / 2, ys = h.y1 - r;
      for (const [z, s] of [[PF, 1], [PB, -1]] as [number, number][]) {
        dark.push(bx(c - r - 0.05, c + r + 0.05, h.y0 - 0.05, h.y1 + 0.05, z - s * 0.27, z - s * 0.23)); // 玻璃
        const ring = archRing(c, ys, r, r > 0.5 ? 0.25 : 0.16, 0.08); if (s < 0) ring.translate(0, 0, -0.08);
        stone.push(ring.translate(0, 0, z + s * 0.01));
        stone.push(bx(c - r - 0.2, c + r + 0.2, h.y0 - 0.18, h.y0 + 0.03, s > 0 ? z - 0.45 : z - 0.12, s > 0 ? z + 0.12 : z + 0.45)); // 窗台（伸进墙厚，盖住洞底）
      }
    }
    // 外侧山墙面（侧面）开窗：两开间 [照片：全景照左山墙楼侧面、炸后照]
    const winS: Hole[] = [-3, 3].flatMap((d) => [{ u0: d - 0.9, u1: d + 0.9, y0: 1.4, y1: 4.6, arch: true }, { u0: d - 0.9, u1: d + 0.9, y0: 6.3, y1: 9.6, arch: true }]);
    const side = slab(rect(PB + 0.1, PF - 0.1, -0.2, PEAVE - 0.4), winS, 0.5);
    const sx = outerSide < 0 ? x0 : x1;
    if (outerSide < 0) side.rotateY(-Math.PI / 2).translate(x0 + 0.5, 0, 0); else side.rotateY(Math.PI / 2).translate(x1 - 0.5, 0, 0);
    brick.push(side);
    for (const h of winS) {
      const c = (h.u0 + h.u1) / 2, zc = outerSide < 0 ? c : -c, r = 0.9, ys = h.y1 - r;
      dark.push(bx(sx - outerSide * 0.27 - 0.02, sx - outerSide * 0.27 + 0.02, h.y0 - 0.05, h.y1 + 0.05, zc - 0.95, zc + 0.95));
      const ring = archRing(0, ys, r, 0.25, 0.08); ring.rotateY(outerSide < 0 ? -Math.PI / 2 : Math.PI / 2).translate(sx + outerSide * 0.01, 0, zc);
      stone.push(ring);
      stone.push(bx(Math.min(sx, sx - outerSide * 0.45) - (outerSide < 0 ? 0.12 : 0), Math.max(sx, sx - outerSide * 0.45) + (outerSide > 0 ? 0.12 : 0), h.y0 - 0.18, h.y0 + 0.03, zc - 1.1, zc + 1.1)); // 窗台
    }
    // 楼身（实心，开窗处被玻璃挡住）
    brick.push(bx(outerSide < 0 ? x0 + 0.4 : x0 - 0.05, outerSide < 0 ? x1 + 0.05 : x1 - 0.4, -0.2, PEAVE - 0.1, PB + 0.4, PF - 0.4)); // 挨着翼的一边伸到翼里 0.05（外廊尽头的端墙）
    // 腰线、檐口
    stone.push(bx(x0 - 0.02, x1 + 0.02, 5.3, 5.7, PB - 0.12, PF + 0.12));
    stone.push(bx(x0 - 0.3, x1 + 0.3, PEAVE - 0.4, PEAVE, PB - 0.3, PF + 0.3));
    // 转角柱墩（四角），冒出檐口 2 米，顶上小塔
    for (const cx of [x0, x1]) for (const cz of [PF, PB]) {
      brick.push(bx(cx - 0.55, cx + 0.55, 0.3, PEAVE + 1.9, cz - 0.55, cz + 0.55));
      stone.push(bx(cx - 0.62, cx + 0.62, 5.25, 5.75, cz - 0.62, cz + 0.62), bx(cx - 0.68, cx + 0.68, PEAVE + 1.9, PEAVE + 2.08, cz - 0.68, cz + 0.68));
      turret(cx, PEAVE + 2.08, cz, 0.38, 0.8, out);
    }
    // 正面弧线阶梯山墙（中段两扇拱窗、圆徽饰、顶上小尖塔）；G0 山墙脚半宽、G1 中段半宽
    const G0 = hw - 0.45, G1 = 1.9, TOP = 16.2, ARC = 1.0;
    const prof: [number, number][] = [];
    const yb = PEAVE - 0.1;
    prof.push([-G0, yb], [-G0, 12.5]);
    const sh = (t: number) => 12.5 + 2.0 * Math.sin(t * Math.PI / 2) ** 1.4; // 肩：往上鼓的弧
    for (let i = 1; i <= 8; i++) prof.push([-G0 + (G0 - G1) * (i / 8), sh(i / 8)]);
    prof.push([-G1, 14.6], [-G1 - 0.15, 14.6], [-G1 - 0.15, 14.85], [-G1, 14.85], [-G1, TOP]);
    for (let i = 1; i < 12; i++) { const a = Math.PI - (i / 12) * Math.PI; prof.push([G1 * Math.cos(a), TOP + ARC * Math.sin(a)]); } // 顶：弓形
    prof.push([G1, TOP], [G1, 14.85], [G1 + 0.15, 14.85], [G1 + 0.15, 14.6], [G1, 14.6]);
    for (let i = 7; i >= 0; i--) prof.push([G0 - (G0 - G1) * (i / 8), sh(i / 8)]);
    prof.push([G0, yb]);
    const gh: Hole[] = [-0.6, 0.6].map((d) => ({ u0: d - 0.3, u1: d + 0.3, y0: 13.9, y1: 15.5, arch: true }));
    brick.push(slab(prof.map(([u, y]) => [u + xc, y]), gh.map((h) => ({ ...h, u0: h.u0 + xc, u1: h.u1 + xc })), 0.4).translate(0, 0, PF - 0.45));
    for (const h of gh) dark.push(bx(h.u0 + xc - 0.05, h.u1 + xc + 0.05, h.y0 - 0.05, h.y1 + 0.05, PF - 0.27, PF - 0.23));
    stone.push(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 20).rotateX(Math.PI / 2).translate(xc, TOP + 0.4, PF + 0.02)); // 圆徽饰
    stone.push(bx(xc - G1 - 0.2, xc + G1 + 0.2, TOP - 0.05, TOP + 0.1, PF - 0.5, PF + 0.06)); // 肩上横线
    for (const d of [-G1, G1]) { stone.push(bx(xc + d - 0.18, xc + d + 0.18, TOP + 0.1, TOP + 0.7, PF - 0.4, PF + 0.02)); stone.push(new THREE.SphereGeometry(0.18, 10, 8).translate(xc + d, TOP + 0.85, PF - 0.25)); }
    stone.push(bx(xc - 0.22, xc + 0.22, TOP + ARC - 0.1, TOP + ARC + 0.5, PF - 0.4, PF + 0.02)); turret(xc, TOP + ARC + 0.5, PF - 0.25, 0.2, 0.25, out);
    // 屋顶：前头顶到山墙后面的人字坡，后头四坡 [UMN 照片：山墙后面是坡顶]
    const H0 = PEAVE, hw2 = hw + 0.3, rise = Math.tan(THREE.MathUtils.degToRad(37)) * hw2, zf = PF - 0.42, zb = PB - 0.3, zr = zb + hw2;
    const A: V3 = [-hw2, H0, zf], B: V3 = [-hw2, H0, zb], C: V3 = [hw2, H0, zb], D: V3 = [hw2, H0, zf], R1: V3 = [0, H0 + rise, zf], R2: V3 = [0, H0 + rise, zr];
    const tri = [A, R1, R2, A, R2, B, D, C, R2, D, R2, R1, B, R2, C].flat();
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3)); rg.computeVertexNormals();
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((tri.length / 3) * 2).fill(0), 2));
    out.roof.push(rg.translate(xc, 0, 0));
  };
  pavilion(CZ.pavL[0], CZ.pavL[1], -1);
  pavilion(CZ.pavR[0], CZ.pavR[1], 1);

  // ---------- 钟楼 ----------
  {
    const [x0, x1] = CZ.tower;
    brick.push(bx(x0, x1, -0.2, TTOP - 0.35, -6.0, TF - 0.45)); // 楼身
    const holes: Hole[] = [{ u0: -1.5, u1: 1.5, y0: FL - 0.01, y1: 4.9, arch: true }, { u0: -1.7, u1: 1.7, y0: 6.3, y1: 9.2 }];
    brick.push(slab(rect(x0 + 0.05, x1 - 0.05, -0.2, TTOP - 0.35), holes, 0.5).translate(0, 0, TF - 0.5));
    door.push(bx(-1.55, 1.55, FL, 4.95, TF - 0.47, TF - 0.43)); // 门（深色木门）
    dark.push(bx(-1.75, 1.75, 6.25, 9.25, TF - 0.32, TF - 0.28)); // 三联窗玻璃
    stone.push(archRing(0, 3.4, 1.5, 0.35, 0.1).translate(0, 0, TF + 0.01));
    for (const x of [-1.95, 1.95]) { // 大门两边石柱（东南日报照片）
      stone.push(new THREE.CylinderGeometry(0.2, 0.22, 3.7, 14).translate(x, FL + 0.3 + 1.85, TF + 0.3));
      stone.push(bx(x - 0.3, x + 0.3, FL, FL + 0.3, TF + 0.02, TF + 0.6), bx(x - 0.3, x + 0.3, FL + 4.0, FL + 4.3, TF + 0.02, TF + 0.6));
    }
    stone.push(bx(-2.5, 2.5, 5.05, 5.35, TF - 0.05, TF + 0.62)); // 门头檐
    for (const x of [-1.5, -0.5, 0.5, 1.5]) stone.push(new THREE.CylinderGeometry(0.1, 0.11, 2.9, 10).translate(x, 6.3 + 1.45, TF - 0.15)); // 三联窗细柱
    stone.push(bx(-2.0, 2.0, 6.05, 6.33, TF - 0.1, TF + 0.15), bx(-2.0, 2.0, 9.2, 9.45, TF - 0.1, TF + 0.12));
    stone.push(bx(x0 - 0.1, x1 + 0.1, 5.3, 5.7, -6.1, TF + 0.14)); // 腰线
    stone.push(bx(x0 - 0.35, x1 + 0.35, TTOP - 0.4, TTOP, -6.35, TF + 0.3)); // 檐口
    // 匾"杭州城站"（从右往左）
    const pm = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.15, 0.1), [0, 1, 2, 3].map(() => STONE_M()).concat([new THREE.MeshStandardMaterial({ map: plaqueTexture('杭州城站'), roughness: 0.8, userData: { envScale: 0.3 } }), STONE_M()]));
    pm.position.set(0, 10.95, TF + 0.06); pm.name = '匾'; pm.castShadow = true; if (!opt.foundation) grp.add(pm);
    stone.push(bx(-2.2, 2.2, 10.2, 10.33, TF - 0.05, TF + 0.14), bx(-2.2, 2.2, 11.57, 11.7, TF - 0.05, TF + 0.14));
    // 背面门 [推测]
    door.push(bx(-1.3, 1.3, FL, 4.2, -6.05, -6.0)); dark.push(bx(-1.2, 1.2, 6.4, 9.0, -6.05, -6.0));
    // 四角柱墩 + 小塔
    for (const cx of [x0, x1]) for (const cz of [TF, -6.0]) {
      brick.push(bx(cx - 0.45, cx + 0.45, 0.3, TTOP + 0.6, cz - 0.45, cz + 0.45));
      stone.push(bx(cx - 0.52, cx + 0.52, 5.25, 5.75, cz - 0.52, cz + 0.52), bx(cx - 0.55, cx + 0.55, TTOP + 0.6, TTOP + 0.75, cz - 0.55, cz + 0.55));
      turret(cx, TTOP + 0.75, cz, 0.32, 0.5, out);
    }
    // 钟楼顶层（方，正面大钟，侧面圆饰 + 两道窄拱）
    const zc = 0.8, h = 2.3, S0 = TTOP - 0.05, S1 = 16.4;
    brick.push(bx(-h, h, S0, S1, zc - h, zc + h));
    stone.push(bx(-h - 0.25, h + 0.25, S1 - 0.1, S1 + 0.25, zc - h - 0.25, zc + h + 0.25), bx(-h - 0.12, h + 0.12, S0, S0 + 0.3, zc - h - 0.12, zc + h + 0.12));
    const clockM = new THREE.MeshStandardMaterial({ map: clockTexture(), roughness: 0.6, userData: { envScale: 0.3 } });
    for (const [rx, ry, px, pz] of [[Math.PI / 2, 0, 0, zc + h + 0.03], [Math.PI / 2, Math.PI, 0, zc - h - 0.03]] as [number, number, number, number][]) {
      const cm = new THREE.Mesh(new THREE.CircleGeometry(1.0, 32), clockM); cm.rotation.set(0, ry, 0); cm.position.set(px, 14.75, pz); void rx; cm.name = '钟面'; if (!opt.foundation) grp.add(cm);
      stone.push(new THREE.TorusGeometry(1.06, 0.09, 8, 32).rotateY(ry).translate(px, 14.75, pz));
    }
    for (const s of [-1, 1]) { // 侧面圆饰 + 两道窄拱
      stone.push(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 24).rotateZ(Math.PI / 2).translate(s * (h + 0.04), 15.1, zc + 0.9));
      for (const dz of [-1.2, -0.6]) dark.push(bx(s * (h + 0.01) - 0.02, s * (h + 0.01) + 0.02, 13.8, 15.4, zc + dz - 0.18, zc + dz + 0.18));
    }
    for (const cx of [-h, h]) for (const cz of [zc - h, zc + h]) turret(cx, S0, cz, 0.42, 4.2 - 0.05, out); // 四角洋葱头小塔（柱身从钟楼主体顶起）
    // 鼓座 + 肋穹顶 + 灯笼 + 尖塔
    out.dome.push(new THREE.CylinderGeometry(1.95, 2.0, 0.9, 24).translate(0, S1 + 0.45, zc));
    stone.push(new THREE.CylinderGeometry(2.1, 2.1, 0.15, 24).translate(0, S1 + 0.95, zc));
    const R = 2.0, D0 = S1 + 1.0;
    out.dome.push(new THREE.SphereGeometry(R, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, D0, zc));
    for (let i = 0; i < 8; i++) { // 八道肋
      const a = (i / 8) * Math.PI * 2, pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 10; k++) { const t = (k / 10) * (Math.PI / 2) * 0.93; pts.push(new THREE.Vector3(Math.cos(a) * Math.cos(t) * (R + 0.04), D0 + Math.sin(t) * (R + 0.04), zc + Math.sin(a) * Math.cos(t) * (R + 0.04))); }
      stone.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.06, 5, false));
    }
    stone.push(new THREE.CylinderGeometry(0.42, 0.45, 0.9, 12).translate(0, D0 + R - 0.15 + 0.45, zc));
    turret(0, D0 + R + 0.75, zc, 0.36, 0.3, out);
    out.dome.push(new THREE.ConeGeometry(0.1, 2.2, 6).translate(0, D0 + R + 2.2, zc));
    stone.push(new THREE.SphereGeometry(0.13, 10, 8).translate(0, D0 + R + 3.4, zc));
  }

  // ---------- 石台基、门前石阶、矮墙 ----------
  const XL = CZ.pavL[0], XR = CZ.pavR[1];
  out.plinth.push(bx(XL - 0.8, XR + 0.8, -0.5, FL, -7.0, 7.4));
  { const st = stairsGeo(5.2, FL, 0, 0.36, 0.15); st.geo.translate(0, 0, 7.4); out.plinth.push(st.geo); }
  for (const [a, b] of [[XL - 0.4, -2.75], [2.75, XR + 0.4]]) {
    stone.push(bx(a, b, FL - 0.05, FL + 0.55, 7.05, 7.3));
    const n = Math.max(1, Math.round((b - a) / 3.4));
    for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; stone.push(bx(x - 0.2, x + 0.2, FL - 0.05, FL + 0.85, 6.98, 7.37)); }
  }

  // ---------- 站台、铁轨（背面）----------
  const TRK = [-14.2, -24.6], LEN = 260;
  out.platform.push(bx(-LEN / 2, LEN / 2, -0.4, 0.5, -12.6, -6.8)); // 站房一侧的站台
  out.platform.push(bx(-LEN / 2 + 30, LEN / 2 - 30, -0.4, 0.5, -22.2, -16.6)); // 岛式站台
  stone.push(bx(-LEN / 2 + 0.05, LEN / 2 - 0.05, 0.38, 0.52, -12.75, -12.5), bx(-LEN / 2 + 30.05, LEN / 2 - 30.05, 0.38, 0.52, -16.7, -16.45), bx(-LEN / 2 + 30.05, LEN / 2 - 30.05, 0.38, 0.52, -22.35, -22.1)); // 站台边石
  const sleeperG: THREE.BufferGeometry[] = [];
  for (const zc of TRK) {
    out.ballast.push(bx(-LEN / 2 - 40, LEN / 2 + 40, -0.3, 0.12, zc - 1.7, zc + 1.7));
    for (let x = -LEN / 2 - 39; x < LEN / 2 + 39; x += 0.75) sleeperG.push(bx(x - 0.11, x + 0.11, 0.1, 0.24, zc - 1.25, zc + 1.25));
    for (const s of [-1, 1]) out.railsteel.push(bx(-LEN / 2 - 40, LEN / 2 + 40, 0.24, 0.39, zc + s * 0.7175 - 0.035, zc + s * 0.7175 + 0.035));
  }
  out.sleeper.push(...sleeperG);

  // ---------- 城墙（1915 年还在）----------
  if (!opt.noWall) {
    const zi = -31, zo = -41, Hh = 8.2, L = 300;
    const sh = new THREE.Shape([new THREE.Vector2(-zi, -0.4), new THREE.Vector2(-zi, Hh - 0.2), new THREE.Vector2(-zi + 0.6, Hh), new THREE.Vector2(-zo - 0.6, Hh), new THREE.Vector2(-zo + 0.7, -0.4)].map((v) => v)); // 形状 x = −z
    const g = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false }); g.rotateY(Math.PI / 2).translate(-L / 2, 0, 0);
    // rotateY(+90°)：形状 x（= −z）→ z = −x_shape… 校正：把形状里的 x 当 −z，旋转后 z' = −x_shape ✓，挤出方向 → x
    out.wall.push(g);
    out.wall.push(bx(-L / 2, L / 2, Hh - 0.05, Hh + 1.0, zo + 0.7, zo + 1.3)); // 外侧垛墙
    for (let x = -L / 2 + 1.3; x < L / 2 - 1; x += 2.6) out.wall.push(bx(x - 0.8, x + 0.8, Hh + 0.95, Hh + 1.85, zo + 0.76, zo + 1.24)); // 垛子
    out.wall.push(bx(-L / 2, L / 2, Hh - 0.05, Hh + 0.6, zi - 1.1, zi - 0.65)); // 里侧女墙
  }

  // ---------- 站前广场：圆形绿篱花坛（UMN）----------
  const BED: [number, number, number] = [-8, 24, 8]; // 12-06 用户：广场太大，进城会拆一片房子 → 广场收到 64×38 米，花坛半径 14 → 8
  {
    const sh = new THREE.Shape(); sh.absarc(0, 0, BED[2], 0, Math.PI * 2, false);
    const hole = new THREE.Path(); hole.absarc(0, 0, BED[2] - 1.3, 0, Math.PI * 2, true); sh.holes.push(hole);
    out.hedge.push(new THREE.ExtrudeGeometry(sh, { depth: 1.15, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.25, bevelSegments: 2, curveSegments: 48 }).rotateX(-Math.PI / 2).translate(BED[0], -0.1, BED[1]));
    const trees: [string, number, number, number, number][] = [['broad', 3, 0.8, -3, -1.5], ['mid', 7, 0.85, 2.5, 2.5], ['young', 17, 1.0, -2, 4], ['young', 23, 0.95, 3.5, -3]];
    if (!opt.noTrees && !opt.foundation) for (const [k, sd, s, dx, dz] of trees) grp.add(treeAt(k as 'mid', sd, s, BED[0] + dx, BED[1] + dz, 0));
  }

  // ---------- 合并、材质 ----------
  const brickM = new THREE.MeshStandardMaterial({ map: redBrickTexture(), color: new THREE.Color(0.6, 0.5, 0.47), roughness: 0.92, userData: { envScale: 0.25 } });
  const slabT = stoneSlabTexture(9);
  const mats: Record<string, THREE.Material> = {
    brick: brickM,
    stone: STONE_M(),
    roof: new THREE.MeshStandardMaterial({ color: '#4f5458', roughness: 0.85, metalness: 0, side: THREE.DoubleSide, userData: { envScale: 0.3, roof: true } }),
    dome: new THREE.MeshStandardMaterial({ color: '#7d8282', roughness: 0.7, metalness: 0.1, userData: { envScale: 0.3 } }),
    dark: new THREE.MeshStandardMaterial({ color: '#16191b', roughness: 0.55, metalness: 0, userData: { envScale: 0.15 } }),
    door: new THREE.MeshStandardMaterial({ color: '#3b2b20', roughness: 0.8, userData: { envScale: 0.2 } }),
    plinth: new THREE.MeshStandardMaterial({ map: slabT, color: '#a59d8f', roughness: 0.95, userData: { envScale: 0.3 } }),
    platform: new THREE.MeshStandardMaterial({ map: slabT, color: '#8f887b', roughness: 0.95, userData: { envScale: 0.3 } }),
    ballast: new THREE.MeshStandardMaterial({ color: '#6c665d', roughness: 1 }),
    sleeper: new THREE.MeshStandardMaterial({ color: '#3d3128', roughness: 0.95 }),
    railsteel: new THREE.MeshStandardMaterial({ color: '#59544e', roughness: 0.45, metalness: 0.7, userData: { envScale: 0.5 } }),
    wall: new THREE.MeshStandardMaterial({ map: wallStoneTexture(), roughness: 0.95, userData: { envScale: 0.25 } }),
    hedge: new THREE.MeshStandardMaterial({ map: hedgeTexture(), color: '#8a9a80', roughness: 1 }),
    rail: new THREE.MeshStandardMaterial({ map: railTexture(), alphaTest: 0.5, transparent: false, side: THREE.DoubleSide, roughness: 0.8, metalness: 0 }),
  };
  const UVS: Record<string, number> = { brick: 1.3, plinth: 3, platform: 3, wall: 3, hedge: 1.5, stone: 2 };
  const NAMES: Record<string, string> = { brick: '红砖墙', stone: '石线脚', roof: '屋顶', dome: '穹顶小塔', dark: '玻璃门洞', door: '木门', plinth: '石台基石阶', platform: '站台', ballast: '道砟', sleeper: '枕木', railsteel: '钢轨', wall: '城墙', hedge: '绿篱', rail: '铁栏杆' };
  for (const [k, list] of Object.entries(out)) {
    if (!list.length || (opt.foundation && !FOUNDATION_KEYS.has(k))) continue;
    const gs = list.map((g) => { let q = g.index ? g.toNonIndexed() : g; q = q.clone(); for (const n of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(n)) q.deleteAttribute(n); if (!q.getAttribute('normal')) q.computeVertexNormals(); if (!q.getAttribute('uv')) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.getAttribute('position').count * 2), 2)); return q; });
    let g = mergeGeometries(gs)!;
    if (UVS[k]) g = meterUV(g, UVS[k]);
    if (k === 'rail') { const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i)); }
    const m = new THREE.Mesh(g, mats[k]); m.name = NAMES[k] ?? k; m.castShadow = !['rail', 'ballast', 'platform', 'plinth'].includes(k); m.receiveShadow = true;
    grp.add(m);
  }
  grp.userData.bed = BED;
  grp.userData.river = { z0: -72, z1: -47, y: -0.8 };
  return grp;
}

/** 站前土广场：浅黄土（UMN 照片里发白的一片），局部坐标 x −32..32、z 7.4..45（12-06 用户：原来 180×93 太大，进城会拆掉别的房子 → 64×38），挖掉花坛圈；y = 0.02 */
export function createChengzhanSquare(): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#b2a48a'; g.fillRect(0, 0, 256, 256);
  let sd = 3; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 3000; i++) { const v = r(); g.fillStyle = `rgba(${120 + v * 80},${108 + v * 70},${84 + v * 50},0.35)`; g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 16);
  const sh = new THREE.Shape([[-32, -7.4], [32, -7.4], [32, -45], [-32, -45]].map(([x, y]) => new THREE.Vector2(x, y)));
  const hole = new THREE.Path(); hole.absarc(-8, -24, 7.6, 0, Math.PI * 2, true); sh.holes.push(hole);
  const sq = new THREE.Mesh(new THREE.ShapeGeometry(sh, 48).rotateX(-Math.PI / 2).translate(0, 0.02, 0), new THREE.MeshStandardMaterial({ map: t, color: '#8a8070', roughness: 1 }));
  const uv = sq.geometry.getAttribute('uv') as THREE.BufferAttribute, ps = sq.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / 6, ps.getZ(i) / 6);
  t.repeat.set(1, 1); sq.receiveShadow = true; sq.name = '站前土广场'; return sq;
}

let STONE: THREE.MeshStandardMaterial | null = null;
function STONE_M(): THREE.MeshStandardMaterial { return (STONE ??= new THREE.MeshStandardMaterial({ color: '#aea592', roughness: 0.9, userData: { envScale: 0.15 } })); }

/** 四坡顶（w × d，檐高 y0，坡度 deg），正面朝上，单面 */
function hipRoof(w: number, d: number, y0: number, deg: number): THREE.BufferGeometry {
  const hw = w / 2, hd = d / 2, h = Math.min(hw, hd) * Math.tan(THREE.MathUtils.degToRad(deg)), rl = Math.max(0, hw - hd), rd = Math.max(0, hd - hw);
  const A = [-hw, y0, hd], B = [hw, y0, hd], C = [hw, y0, -hd], D = [-hw, y0, -hd], R1 = [-rl, y0 + h, rd], R2 = [rl, y0 + h, rd], R3 = [rl, y0 + h, -rd], R4 = [-rl, y0 + h, -rd];
  const pos = [A, B, R2, A, R2, R1, B, C, R3, B, R3, R2, C, D, R4, C, R4, R3, D, A, R1, D, R1, R4].flat();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  return g;
}

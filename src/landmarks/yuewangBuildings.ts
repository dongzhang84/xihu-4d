import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { pathTexture } from './jingciTemple';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createGardenWall, agedWallTexture } from '../generators/gardenWall';
import { createArchBridge } from '../generators/archBridge';
import { tileTexture } from '../generators/pavilion';
import type { YueData, YueMats, yueGround } from './yuewang';

/**
 * 岳王庙第 2 步：建筑（2026-12-04）。院墙、头门、正殿、两庑、启忠祠和两庑、启忠祠门、墓道门屋、三洞墓门、照壁、精忠桥、方池石栏、华表、石狮。
 * 坐标同 yuewang.ts：x = u、z = v，y = 标高（相对湖面）。依据见 data/features/yuewang.json 各条 notes 和 docs/research/岳王庙.md。
 */
type Rot = '+v' | '-v' | '+u' | '-u';
export interface YueBuildingData {
  /** doors：门楼中线（本地 z）上每间两扇板门，h 门高，open 往里开的角度（度） */
  halls: { name: string; c: [number, number]; rot: Rot; hall: HallParams; doors?: { z: number; h: number; open: number } }[];
  houses: { name: string; c: [number, number]; rot: Rot; house: GableHouseParams }[];
  archGates: { name: string; c: [number, number]; rot: Rot; depth: number; sections: { w: number; h: number; arch: [number, number]; roof: number }[]; plaque?: string; couplets?: boolean }[];
  screen: { c: [number, number]; rot: Rot; length: number; height: number; text: string };
  bridge: { c: [number, number]; span: number; crownHeight: number; length: number; deckWidth: number };
  poolRail: { h: number; post: number; spacing: number };
  huabiao: { c: [number, number]; h: number; kind: 'carved' | 'plain' }[];
  lions: { c: [number, number] }[];
  /** 头门到正殿的中轴石板路（from、to 两头中心，w 宽） */
  axisPath?: { from: [number, number]; to: [number, number]; w: number };
}
/** 正面（+z）转到 rot 方向的 rotation.y */
export const rotY = (r: Rot) => ({ '+v': 0, '-v': Math.PI, '+u': Math.PI / 2, '-u': -Math.PI / 2 })[r];
const WALL = '#d8d3c7';

/** 匾（深底金字）或对联（竖条）。text 按阅读顺序给；横匾从右往左排（第一个字在最右），竖联从上往下 */
function boardTexture(text: string, vertical: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = vertical ? 64 : 256; c.height = vertical ? 320 : 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2c2a26'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#8a6d3b'; g.lineWidth = 5; g.strokeRect(3, 3, c.width - 6, c.height - 6);
  g.fillStyle = '#c9a75c'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = [...text];
  if (vertical) { g.font = '600 40px "Songti SC", "STSong", serif'; const step = (c.height - 24) / chars.length; chars.forEach((ch, i) => g.fillText(ch, 32, 12 + step * (i + 0.5))); }
  else { g.font = '600 60px "Songti SC", "STSong", serif'; const step = 220 / chars.length; chars.forEach((ch, i) => g.fillText(ch, 128 + 110 - step * (i + 0.5), 50)); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 字迹看不清的竖联：深底、几列模糊的金色笔画（照片上读不出字，不编） */
function blurredCoupletTexture(seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 320;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2c2a26'; g.fillRect(0, 0, 64, 320);
  g.strokeStyle = '#8a6d3b'; g.lineWidth = 5; g.strokeRect(3, 3, 58, 314);
  let s = seed * 9301 + 49297; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.strokeStyle = 'rgba(201,167,92,0.75)'; g.lineWidth = 3;
  for (let k = 0; k < 7; k++) { const cy = 26 + k * 40; for (let j = 0; j < 4; j++) { g.beginPath(); g.moveTo(32 + (r() - 0.5) * 26, cy + (r() - 0.5) * 24); g.lineTo(32 + (r() - 0.5) * 26, cy + (r() - 0.5) * 24); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 照壁上的大字：白底透明、红字，从右往左（第一个字在最右边） */
function bigCharsTexture(text: string): THREE.CanvasTexture {
  const chars = [...text], c = document.createElement('canvas'); c.width = 256 * chars.length; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#9a2a1c'; g.font = '700 200px "Kaiti SC", "STKaiti", "Songti SC", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  chars.forEach((ch, i) => g.fillText(ch, c.width - 128 - 256 * i, 136));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 板门一扇的贴图：深红漆、四边木框、横五排金色门钉 */
function doorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 384;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5e1d14'; g.fillRect(0, 0, 128, 384);
  g.strokeStyle = '#3e130d'; g.lineWidth = 8; g.strokeRect(4, 4, 120, 376);
  g.strokeStyle = 'rgba(40,10,6,0.35)'; g.lineWidth = 2; for (let x = 26; x < 128; x += 25) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x, 376); g.stroke(); } // 拼板缝
  g.fillStyle = '#b48a3c';
  for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(22 + k * 28, 70 + r * 52, 6, 0, Math.PI * 2); g.fill(); }
  g.beginPath(); g.arc(112, 200, 9, 0, Math.PI * 2); g.fill(); // 门环座
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/**
 * 门楼的门（岳王庙头门，2026-12-04 用户："头门的柱子应该有几扇门……做出门来，而且让门打开"）：
 * 中线上一道门墙（门框、门槛、门上走马板），每间两扇板门，往里（−z）开 open 度。本地坐标同 createHall：面阔沿 x、正面 +z。
 */
function gateDoors(hp: HallParams, o: { z: number; h: number; open: number }, plaster: THREE.Material): THREE.Group {
  const grp = new THREE.Group(); grp.name = '门';
  const wood = new THREE.MeshStandardMaterial({ color: '#4a1a12', roughness: 0.8, userData: { envScale: 0.3 } });
  const leafMat = new THREE.MeshStandardMaterial({ map: doorTexture(), roughness: 0.75, userData: { envScale: 0.3 } });
  const hw = hp.width / 2 - 0.3, bay = (hw * 2) / hp.bays, H = o.h, top = hp.storey1, z = o.z, a = THREE.MathUtils.degToRad(o.open);
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k <= hp.bays; k++) parts.push(new THREE.BoxGeometry(0.3, H + 0.3, 0.3).translate(-hw + k * bay, (H + 0.3) / 2, z)); // 门框立柱
  parts.push(new THREE.BoxGeometry(hw * 2, 0.3, 0.32).translate(0, H + 0.15, z)); // 门楣
  for (let k = 0; k < hp.bays; k++) parts.push(new THREE.BoxGeometry(bay - 0.3, 0.22, 0.24).translate(-hw + (k + 0.5) * bay, 0.11, z)); // 门槛
  grp.add(Object.assign(new THREE.Mesh(mergeGeometries(parts), wood), { name: '门框' }));
  grp.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(hw * 2, top - H - 0.3, 0.2).translate(0, H + 0.3 + (top - H - 0.3) / 2, z), plaster), { name: '门上走马板' }));
  const lw = (bay - 0.3) / 2 - 0.02, lh = H - 0.24;
  for (let k = 0; k < hp.bays; k++) for (const s of [-1, 1]) {
    const hingeX = -hw + k * bay + (s < 0 ? 0.15 : bay - 0.15);
    const g = new THREE.BoxGeometry(lw, lh, 0.09).translate(-s * lw / 2, lh / 2 + 0.22, 0);
    const leaf = new THREE.Mesh(g, leafMat); leaf.position.set(hingeX, 0, z - 0.05); leaf.rotation.y = -s * a; // 往里（−z）开
    leaf.name = '门扇'; grp.add(leaf);
  }
  return grp;
}

/** 小瓦顶（两坡 + 两头歇山式收山的简化）：宽 w（沿 x）、深 d（沿 z），檐口高 y0，出檐 over，坡高 rise */
function smallRoof(w: number, d: number, y0: number, over: number, rise: number, tile: THREE.Material, dark: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  const W = w + over * 2, Dd = d + over * 2, half = Dd / 2, L = Math.hypot(half, rise), ang = Math.atan2(rise, half);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(W, 0.12, L);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * W / 1.2, uv.getY(k) * L / 1.2);
    const m = new THREE.Mesh(g, tile); m.rotation.x = s * ang; m.position.set(0, y0 + rise / 2, s * half / 2); grp.add(m);
  }
  // 山面：两头三角（白粉），往里收一点
  const tri = new THREE.Shape([new THREE.Vector2(-half + over, 0), new THREE.Vector2(half - over, 0), new THREE.Vector2(0, rise * (half - over) / half)]);
  for (const s of [-1, 1]) { const g = new THREE.ShapeGeometry(tri); g.rotateY(Math.PI / 2); const m = new THREE.Mesh(g, dark); m.position.set(s * (w / 2 - 0.05), y0, 0); grp.add(m); }
  // 正脊 + 两头翘起的脊头
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.22, 0.24), dark); ridge.position.set(0, y0 + rise + 0.06, 0); grp.add(ridge);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.2), dark); e.position.set(s * (W * 0.46 + 0.1), y0 + rise + 0.22, 0); e.rotation.z = s * 0.6; grp.add(e); }
  // 檐下暗带
  const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.25, d + 0.1), dark); band.position.set(0, y0 - 0.1, 0); grp.add(band);
  return grp;
}

/** 白粉拱门墙（一节或几节并排），沿 x 排，深 depth（沿 z），正面 +z；每节一个圆拱门洞、一个小瓦顶 */
function archGate(o: YueBuildingData['archGates'][number], plaster: THREE.Material, tile: THREE.Material, dark: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  const total = o.sections.reduce((s, q) => s + q.w, 0); let x = -total / 2;
  for (const q of o.sections) {
    const cx = x + q.w / 2, hw = q.w / 2, aw = q.arch[0] / 2, ah = q.arch[1], spring = ah - aw;
    const sh = new THREE.Shape();
    sh.moveTo(-hw, 0); sh.lineTo(-aw, 0); sh.lineTo(-aw, spring); sh.absarc(0, spring, aw, Math.PI, 0, true); sh.lineTo(aw, 0); sh.lineTo(hw, 0); sh.lineTo(hw, q.h); sh.lineTo(-hw, q.h); sh.lineTo(-hw, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: o.depth, bevelEnabled: false, curveSegments: 16 });
    g.translate(cx, 0, -o.depth / 2);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 6, uv.getY(k) / q.h);
    grp.add(new THREE.Mesh(g, plaster));
    const roof = smallRoof(q.w, o.depth, q.h, q.roof, q.roof * 0.9, tile, dark); roof.position.x = cx; grp.add(roof);
    x += q.w;
  }
  return grp;
}

export function createYueBuildings(D: YueData & YueBuildingData, M: YueMats, G: ReturnType<typeof yueGround>): THREE.Group {
  const grp = new THREE.Group(); grp.name = '岳王庙建筑';
  const baseTop = (name: string, c: [number, number]) => { const b = D.bases.find((q) => q.name === name); return G.ground(c[0], c[1]) + (b ? b.h : 0); };
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  (tile.map as THREE.Texture).wrapS = (tile.map as THREE.Texture).wrapT = THREE.RepeatWrapping;
  const dark = new THREE.MeshStandardMaterial({ color: '#1b1c1d', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25 } });
  const plaster = new THREE.MeshStandardMaterial({ map: agedWallTexture(41, 0.6), color: WALL, roughness: 0.97 });
  (plaster.map as THREE.Texture).wrapS = (plaster.map as THREE.Texture).wrapT = THREE.RepeatWrapping;
  const marble = new THREE.MeshStandardMaterial({ color: '#b9b5ab', roughness: 0.85, userData: { envScale: 0.3 } });

  // ---- 院墙：白粉墙（gardenWall），隔墙粗石 ----
  D.walls.forEach((w, i) => {
    if (w.kind === 'rubble') {
      const parts: THREE.BufferGeometry[] = [];
      for (let k = 0; k < w.path.length - 1; k++) {
        const [a, b] = w.path[k], [c, d] = w.path[k + 1], L = Math.hypot(c - a, d - b), n = Math.max(1, Math.round(L));
        for (let j = 0; j < n; j++) {
          const t = (j + 0.5) / n, mu = a + (c - a) * t, mv = b + (d - b) * t;
          if (w.gates?.some(([[ga, gb], [gc, gd]]) => mu >= Math.min(ga, gc) - 0.01 && mu <= Math.max(ga, gc) + 0.01 && mv >= Math.min(gb, gd) - 0.01 && mv <= Math.max(gb, gd) + 0.01)) continue;
          const y = G.ground(mu, mv), seg = new THREE.BoxGeometry(L / n + 0.02, w.h + 0.3, 0.8); // 底埋 0.3，顶 = 地面 + h
          seg.rotateY(-Math.atan2(d - b, c - a)); seg.translate(mu, y + (w.h + 0.3) / 2 - 0.3, mv); parts.push(seg);
        }
      }
      const m = new THREE.Mesh(mergeGeometries(parts), M.rubble); m.name = w.name; grp.add(m);
      return;
    }
    const wall = createGardenWall({ path: w.path, height: w.h, thick: 0.45, seed: 90 + i, color: WALL, aged: 0.7, gates: w.gates?.map(([a, b]) => ({ a, b })) }, (u, v) => G.ground(u, v));
    wall.name = w.name; grp.add(wall);
  });

  // ---- 殿（歇山）、硬山房 ----
  for (const h of D.halls) { const o = createHall({ ...h.hall, wallColor: WALL }); if (h.doors) o.add(gateDoors(h.hall, h.doors, plaster)); o.position.set(h.c[0], baseTop(h.name.replace(/（.*）/, ''), h.c), h.c[1]); o.rotation.y = rotY(h.rot); o.name = h.name; grp.add(o); }
  for (const h of D.houses) { const o = createGableHouse({ ...h.house, wallColor: WALL, base: 0, sink: 0 }, M.stone); o.position.set(h.c[0], baseTop(h.name, h.c), h.c[1]); o.rotation.y = rotY(h.rot); o.name = h.name; grp.add(o); }

  // ---- 拱门：墓道门屋（一节，挂匾、对联）、三洞墓门（三节） ----
  for (const a of D.archGates) {
    const o = archGate(a, plaster, tile, dark); o.name = a.name;
    if (a.plaque) { // 匾顶比墙顶低 0.6（W02：匾顶高过墙顶会从檐下戳出瓦面）
      const s = a.sections[0], pl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), new THREE.MeshStandardMaterial({ map: boardTexture(a.plaque, false), roughness: 0.7 }));
      pl.position.set(0, s.h - 0.6 - 0.45, a.depth / 2 + 0.06); o.add(pl);
    }
    if (a.couplets) { // 对联：照片上两块竖牌，字看不清，不编字，只画模糊的字迹
      [0, 1].forEach((i) => {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 2.5), new THREE.MeshStandardMaterial({ map: blurredCoupletTexture(i + 3), roughness: 0.7 }));
        b.position.set((i === 0 ? 1 : -1) * (a.sections[0].arch[0] / 2 + 0.55), 1.7, a.depth / 2 + 0.06); o.add(b); // 上联在右（站在门前看）
      });
    }
    o.position.set(a.c[0], baseTop(a.name, a.c), a.c[1]); o.rotation.y = rotY(a.rot); grp.add(o);
  }

  // ---- 照壁"尽忠报国"：白粉墙 + 四个红色大字（朝西，从右往左读） ----
  {
    const S = D.screen, y = baseTop('照壁', S.c), hl = S.length / 2;
    const sw = createGardenWall({ path: [[-hl, 0], [hl, 0]], height: S.height, thick: 0.9, seed: 77, color: WALL, aged: 0.6 }, () => 0);
    const chars = new THREE.Mesh(new THREE.PlaneGeometry(S.length * 0.86, S.length * 0.86 / [...S.text].length), new THREE.MeshStandardMaterial({ map: bigCharsTexture(S.text), transparent: true, roughness: 0.9, depthWrite: false }));
    chars.position.set(0, S.height * 0.48, 0.45 + 0.06);
    const g = new THREE.Group(); g.add(sw, chars); g.position.set(S.c[0], y, S.c[1]); g.rotation.y = rotY(S.rot); g.name = '照壁'; grp.add(g);
  }

  // ---- 精忠桥：单孔石拱桥（archBridge，桥轴沿 x = u；y = 0 是水面） ----
  {
    const B = D.bridge, pool = D.pools[0], foot = (G.terraceAt(B.c[0] - B.length / 2 - 0.5, B.c[1])?.y ?? 9.2) - pool.water;
    const br = createArchBridge({ span: B.span, crownHeight: B.crownHeight, length: B.length, deckWidth: B.deckWidth, footHeight: foot, profile: 'arc', ringThickness: 0.35, vines: 0.25,
      parapet: { height: 0.6, thickness: 0.14, postSpacing: 1.6 } }, { wall: M.stone, deck: M.paving, ring: M.stone });
    br.position.set(B.c[0], pool.water, B.c[1]); br.name = '精忠桥'; grp.add(br);
  }

  // ---- 方池石栏：池壁顶上一圈方望柱 + 栏板（板上开两个如意孔，用深色贴片表示）；桥两头让开 ----
  {
    const R = D.poolRail, p = D.pools[0], top = (G.terraceAt(p.rect[0] - 1, (p.rect[1] + p.rect[3]) / 2)?.y ?? 9.2) + 0.25;
    const [u0, v0, u1, v1] = p.rect, e = 0.3, posts: THREE.BufferGeometry[] = [], panels: THREE.BufferGeometry[] = [];
    const sides: [number, number, number, number][] = [[u0 - e, v0 - e, u1 + e, v0 - e], [u1 + e, v0 - e, u1 + e, v1 + e], [u1 + e, v1 + e, u0 - e, v1 + e], [u0 - e, v1 + e, u0 - e, v0 - e]];
    const bridgeGap = (u: number, v: number) => Math.abs(v - D.bridge.c[1]) < D.bridge.deckWidth / 2 + 0.3 && (Math.abs(u - (u0 - e)) < 0.01 || Math.abs(u - (u1 + e)) < 0.01);
    for (const [a, b, c, d] of sides) {
      const L = Math.hypot(c - a, d - b), n = Math.max(1, Math.round(L / R.spacing));
      for (let k = 0; k <= n; k++) { const u = a + (c - a) * k / n, v = b + (d - b) * k / n; if (!bridgeGap(u, v)) posts.push(new THREE.BoxGeometry(R.post, R.h + 0.1, R.post).translate(u, top + (R.h + 0.1) / 2, v)); }
      for (let k = 0; k < n; k++) {
        const u = a + (c - a) * (k + 0.5) / n, v = b + (d - b) * (k + 0.5) / n; if (bridgeGap(u, v)) continue;
        const pg = new THREE.BoxGeometry(L / n - R.post, R.h * 0.72, 0.1); pg.rotateY(-Math.atan2(d - b, c - a)); pg.translate(u, top + R.h * 0.36, v); panels.push(pg);
      }
    }
    const pm = new THREE.Mesh(mergeGeometries([...posts, ...panels]), M.stone); pm.name = '方池石栏'; grp.add(pm);
  }

  // ---- 华表（雕花八棱柱、柱顶蹲兽）、素面石柱 ----
  {
    const parts: THREE.BufferGeometry[] = [];
    for (const h of D.huabiao) {
      const y = G.ground(h.c[0], h.c[1]), [u, v] = h.c;
      parts.push(new THREE.BoxGeometry(1.0, 0.7, 1.0).translate(u, y + 0.25, v));
      if (h.kind === 'carved') {
        parts.push(new THREE.CylinderGeometry(0.26, 0.3, h.h - 1.3, 8).translate(u, y + 0.6 + (h.h - 1.3) / 2, v));
        parts.push(new THREE.CylinderGeometry(0.5, 0.42, 0.18, 12).translate(u, y + h.h - 0.65, v)); // 承露盘
        parts.push(new THREE.BoxGeometry(0.5, 0.4, 0.3).translate(u, y + h.h - 0.36, v), new THREE.SphereGeometry(0.2, 10, 8).translate(u, y + h.h - 0.1, v + 0.12)); // 蹲兽（从简）
      } else parts.push(new THREE.BoxGeometry(0.5, h.h - 0.6, 0.5).translate(u, y + 0.6 + (h.h - 0.6) / 2, v));
    }
    const m = new THREE.Mesh(mergeGeometries(parts), M.stone); m.name = '华表'; grp.add(m);
  }

  // ---- 中轴石板路：头门到正殿（12-04 用户："从正大门到大殿，再画一条石头小路……和院子的铺石的颜色区分开"）。
  // 青石板贴图同净慈寺碑亭前的路（中间横铺条石、两边边石，青灰偏深）；顶面比院子铺地高 5 厘米（Z01），侧面露一线像条石边
  if (D.axisPath) {
    const P = D.axisPath, [a, b] = P.from, [c, d] = P.to, L = Math.hypot(c - a, d - b), y = G.ground((a + c) / 2, (b + d) / 2);
    const tex = pathTexture(); tex.repeat.set(1, L / P.w);
    const mat = new THREE.MeshStandardMaterial({ map: tex, color: '#b4b8b8', roughness: 0.9, userData: { envScale: 0.15 } });
    const g = new THREE.BoxGeometry(P.w, 0.1, L);
    const m = new THREE.Mesh(g, mat); m.position.set((a + c) / 2, y + 0.05, (b + d) / 2); m.rotation.y = Math.atan2(c - a, d - b);
    m.name = '中轴石板路'; m.receiveShadow = true; grp.add(m);
  }

  // ---- 石狮一对（头门前；从简：须弥座 + 蹲坐的身子、头、鬃毛） ----
  {
    const parts: THREE.BufferGeometry[] = [];
    for (const l of D.lions) {
      const y = G.ground(l.c[0], l.c[1]), [u, v] = l.c;
      parts.push(new THREE.BoxGeometry(1.1, 0.9, 1.5).translate(u, y + 0.45, v));
      parts.push(new THREE.SphereGeometry(0.55, 12, 10).scale(0.9, 1.25, 1.0).translate(u, y + 1.55, v - 0.1)); // 身子
      parts.push(new THREE.SphereGeometry(0.48, 12, 10).translate(u, y + 2.35, v + 0.12)); // 鬃毛
      parts.push(new THREE.SphereGeometry(0.34, 12, 10).scale(1, 0.9, 1.1).translate(u, y + 2.3, v + 0.42)); // 头
      for (const s of [-1, 1]) parts.push(new THREE.CylinderGeometry(0.13, 0.15, 0.9, 8).translate(u + s * 0.28, y + 1.3, v + 0.45)); // 前腿
    }
    const m = new THREE.Mesh(mergeGeometries(parts), marble); m.name = '石狮'; grp.add(m);
  }

  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

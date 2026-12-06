import * as THREE from 'three';
import { tileTexture } from '../generators/pavilion';
import { latticeTexture } from '../generators/hall';
import { agedWallTexture, wallUV } from '../generators/gardenWall';
import { meterUV } from './siteKit';
import { xilingStone } from './xiling';

/**
 * 杭州鼓楼（镇海楼，约 1915）设计稿 1（2026-12-06，用户："你这里做鼓楼"）。调研 docs/research/鼓楼.md。
 *
 * 照片（pictures/鼓楼/，1933 杭州市档案局海外征集、1934《中国出版月刊》）：砖石城台，正中一个大圆拱门洞，御街从洞里过；
 * 城台上一座白粉墙两层楼：下层正面一排 4 个大圆拱（拱间方柱），上层一排圆窗；两坡瓦顶，两头翘起吻兽。
 * 尺寸没有记载，按照片里人（1.65 米）和店屋比例估 [推测]：城台横跨街 22 × 顺街 12 × 高 8.5，门洞宽 5.5、拱顶 7；楼面阔 18、进深 9，
 * 下层 4.2、上层 2.6，屋顶高 2.4；总高约 18 米（原朝天门"高十一仞，近二十米"）。
 * 1915 年是不是这座白楼待核（照片都是 1930 年代；1932 年拨给浙江流通图书馆）。
 *
 * 位置：模型里的御街（city-1915.json）上、望江门直街路口北约 25 米（OSM 今天重建的鼓楼在西边 44 米，老地图误差内）。
 * 局部坐标：原点城台中心地面，+z 顺御街往北，+x 横跨街；组转 GL_ROT。
 */
// 12-06 主地图打地基：在主地图里沿门洞横断面打射线量过，御街（城里石板路，宽约 6 米）中心比原来的点往西 0.5 米、走向平行，原点挪到路中心
export const GL_ORIGIN: [number, number] = [1943.5, 2293.74];
export const GL_ROT = Math.atan2(0.1228, -0.9925); // 局部 +z → 世界 (0.123, −0.993)，顺御街往北

type HFn = (x: number, z: number) => number;
export function glToW(lx: number, lz: number): [number, number] {
  const c = Math.cos(GL_ROT), s = Math.sin(GL_ROT);
  return [GL_ORIGIN[0] + lx * c + lz * s, GL_ORIGIN[1] - lx * s + lz * c];
}

const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
/** 带圆拱洞的竖板：宽 w、高 h（底在 y0），洞 [中心 x, 宽, 起拱高]，挤出厚 t，前后面在 z0 ± t/2 */
function archedSlab(w: number, h: number, y0: number, holes: [number, number, number][], t: number, z0: number): THREE.BufferGeometry {
  const sh = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(w / 2, h), new THREE.Vector2(-w / 2, h)]);
  for (const [cx, hw, spring] of holes) {
    const r = hw / 2, p = new THREE.Path();
    p.moveTo(cx - r, 0.0001); p.lineTo(cx - r, spring); p.absarc(cx, spring, r, Math.PI, 0, true); p.lineTo(cx + r, 0.0001); p.lineTo(cx - r, 0.0001);
    sh.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 16 });
  return g.translate(0, y0, z0 - t / 2);
}

/** 主地图：城里院落让开（城台 + 西侧台阶，外放约 1.5 米）；给 createCity 的 reserve */
export function gulouReserve(): { box: [number, number, number, number]; at: (x: number, z: number) => boolean } {
  const L = { x0: -12.5, x1: 14.8, z0: -16, z1: 7.5 }, pts = [[L.x0, L.z0], [L.x1, L.z0], [L.x1, L.z1], [L.x0, L.z1]].map(([x, z]) => glToW(x, z));
  const c = Math.cos(GL_ROT), s = Math.sin(GL_ROT);
  return { box: [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))], at: (x, z) => {
    const dx = x - GL_ORIGIN[0], dz = z - GL_ORIGIN[1], lx = dx * c - dz * s, lz = dx * s + dz * c;
    return lx > L.x0 && lx < L.x1 && lz > L.z0 && lz < L.z1;
  } };
}

export function createGulou(H: HFn, label?: (t: string, x: number, y: number, z: number) => void, opt: { foundation?: boolean } = {}): THREE.Group {
  const B = !opt.foundation; // false = 只打地基（主地图第一步）：城台、门洞路面、上台石阶；不放台上的楼、垛墙
  const root = new THREE.Group(); root.name = '鼓楼（约 1915）';
  root.position.set(GL_ORIGIN[0], 0, GL_ORIGIN[1]); root.rotation.y = GL_ROT;
  const G = (lx: number, lz: number) => H(...glToW(lx, lz));
  const M = xilingStone();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], name: string, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = shadow; m.receiveShadow = true; root.add(m); return m; };

  // ---- 城台：横跨街 22（x）× 顺街 12（z），按占地最高地面起 8.5 米；脚下砌到最低地面下 0.5（不挖） ----
  const PW = 22, PD = 12, PH = 8.5;
  let gHi = -Infinity, gLo = Infinity; for (let x = -PW / 2; x <= PW / 2; x += 1) for (let z = -PD / 2; z <= PD / 2; z += 1) { const g = G(x, z); gHi = Math.max(gHi, g); gLo = Math.min(gLo, g); }
  const Y0 = Math.round(G(0, 0) * 20) / 20, foot = Math.min(gLo, Y0) - 0.5, TOP = Y0 + PH; void gHi; // 12-06：门洞地面跟御街路面走（街中心的地面），原来取占地最高处，主地图里比御街高 0.3
  const stoneMat = M.rubble; // 照片：城台石面粗、灰
  { // 城台身：侧面轮廓（x–y，门洞宽 5.5、起拱 4.25、拱顶 7.0）沿 z 挤出；门洞底从街面（Y0）起
    const sh = new THREE.Shape([new THREE.Vector2(-PW / 2, foot), new THREE.Vector2(PW / 2, foot), new THREE.Vector2(PW / 2, TOP), new THREE.Vector2(-PW / 2, TOP)]);
    const r = 2.75, sp = Y0 + 4.25, p = new THREE.Path();
    p.moveTo(-r, foot + 0.001); p.lineTo(-r, sp); p.absarc(0, sp, r, Math.PI, 0, true); p.lineTo(r, foot + 0.001); p.lineTo(-r, foot + 0.001);
    sh.holes.push(p);
    // 洞从墙脚开到街面以下：洞底由街面铺石盖住
    const g = new THREE.ExtrudeGeometry(sh, { depth: PD, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -PD / 2);
    add(meterUV(g, 2.5), stoneMat, '城台');
    // 门洞里的路面（顺街铺石，高出街面 3 厘米）、拱圈石（门洞口一圈浅色条石，凸出 6 厘米）
    add(meterUV(box(2 * r - 0.04, 0.6, PD + 0.2, 0, Y0 + 0.13 - 0.3, 0), 2), M.slab, '门洞路面'); /* 面比街中心地面高 13 厘米，盖过城里石板路（主地图量过路面约高 10 厘米）；长只比城台多 0.2 */
    for (const sz of [-1, 1]) {
      const ring = new THREE.Shape(); ring.absarc(0, 0, r + 0.45, 0, Math.PI, false); ring.lineTo(-r, 0); ring.absarc(0, 0, r, Math.PI, 0, true); ring.lineTo(r + 0.45, 0);
      const rg = new THREE.ExtrudeGeometry(ring, { depth: 0.06, bevelEnabled: false, curveSegments: 20 }).translate(0, sp, sz > 0 ? PD / 2 : -PD / 2 - 0.06);
      add(meterUV(rg, 1), M.plain, '拱圈石');
    }
    // 台顶压檐（一道条石线脚，每边出 0.2）
    add(meterUV(box(PW + 0.18, 0.35, PD + 0.4, -0.11, TOP - 0.175 + 0.05, 0), 2), M.plain, '城台压顶'); /* 西侧（+x，台阶那边）不出挑、和台身齐，台阶贴得上去（12-06 用户：楼梯和台子之间的缝） */ // 压顶面比台身顶高 5 厘米、楼底再高 5 厘米（Z01）
    label?.('城台门洞（御街穿过）', 0, Y0 + 3, PD / 2 + 4);
  }

  // ---- 台上白楼：面阔 18、进深 9；下层正背面拱廊（4 拱），上层圆窗；两坡瓦顶、吻兽（地基模式不放） ----
  const white = new THREE.MeshStandardMaterial({ map: agedWallTexture(1915, 0.45, 0.05, 0.5), color: '#e6e1d6', roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: '#191512', roughness: 1, userData: { envScale: 0.05 } });
  const grey = new THREE.MeshStandardMaterial({ color: '#8c8a84', roughness: 0.95, userData: { envScale: 0.3 } });
  const BW = 19.6, BD = 9.4, H1 = 3.6, H2 = 2.6, B0 = TOP + 0.1; // 照片：楼几乎占满城台面阔；楼底比压顶高 5 厘米
  const AX = [-7.35, -2.45, 2.45, 7.35]; // 四个拱、圆窗的中心
  if (B) {
    // 下层：正、背两面拱廊墙（4 个圆拱，拱宽 3.0、起拱 2.4），厚 0.45；里面退 1.5 是实墙（深色门窗洞），中间廊下地面
    const holes: [number, number, number][] = AX.map((x) => [x, 3.3, 1.6]); // 12-06 用户："一层还是太高了，稍微矮一点点"——下层 4.4 → 3.6，拱起拱 2.5 → 1.6
    // 12-06 用户（对照 1934 照片）："有黑色的拱门，拱门之间还有一条黑色的竖线"：拱洞里一片黑（去掉廊后格子门、栏杆），每根方柱正中一道黑竖条
    const black = new THREE.MeshStandardMaterial({ color: '#0d0b0a', roughness: 1, userData: { envScale: 0.02 } });
    for (const sz of [-1, 1]) {
      add(wallUV(archedSlab(BW, H1, B0, holes, 0.45, sz * (BD / 2 - 0.225)), B0, H1), white, '下层拱廊');
      add(box(BW - 0.9, H1 - 0.05, 0.3, 0, B0 + (H1 - 0.05) / 2, sz * (BD / 2 - 1.95)), black, '廊后实墙');
      add(box(BW - 0.9, 0.12, 1.4, 0, B0 + H1 - 0.12, sz * (BD / 2 - 1.1)), black, '廊顶');
      add(box(BW - 0.9, 0.06, 1.4, 0, B0 + 0.03, sz * (BD / 2 - 1.1)), black, '廊地');
      for (const x of [-9.4, -4.9, 0, 4.9, 9.4]) add(box(0.15, H1 - 0.35, 0.02, x, B0 + (H1 - 0.35) / 2 + 0.05, sz * (BD / 2 + 0.01)), black, '方柱黑竖线');
    }
    // 两山墙（下层）：各开一樘方窗（1933 照片侧面）
    for (const sx of [-1, 1]) {
      add(box(0.45, H1, BD - 0.9, sx * (BW / 2 - 0.225), B0 + H1 / 2, 0), white, '下层山墙');
      if (sx < 0) add(box(0.02, 1.3, 1.2, sx * (BW / 2 + 0.01), B0 + 1.9, 0), dark, '山墙方窗');
    }
    // 西山墙（+x，对着台阶上来）开一扇门 [推测]
    { const lat = new THREE.MeshStandardMaterial({ map: latticeTexture(), color: '#6b5444', roughness: 0.9 }); const d = add(new THREE.PlaneGeometry(1.4, 2.4).translate(0, 1.2, 0), lat, '山墙门'); d.position.set(BW / 2 + 0.1, B0, 3.6); d.rotation.y = Math.PI / 2; for (const dz of [-0.78, 0.78]) add(box(0.12, 2.55, 0.16, BW / 2 + 0.06, B0 + 1.275, 3.6 + dz), grey, '门框'); add(box(0.16, 0.16, 1.8, BW / 2 + 0.1, B0 + 2.5, 3.6), grey, '门框上槛'); /* 上槛比立柱厚 4 厘米（Z01） */ }
    // 楼层腰线
    add(meterUV(box(BW + 0.3, 0.22, BD + 0.3, 0, B0 + H1 + 0.08, 0), 1), grey, '腰线');
    // 上层：白墙箱体，正背各 4 个圆窗（对着下面的拱）、两山各 2 个
    const U0 = B0 + H1 + 0.19;
    add(wallUV(box(BW, H2, BD, 0, U0 + H2 / 2, 0), U0, H2), white, '上层');
    const ring = (r: number) => { const s = new THREE.Shape(); s.absarc(0, 0, r + 0.12, 0, Math.PI * 2, false); const p = new THREE.Path(); p.absarc(0, 0, r, 0, Math.PI * 2, true); s.holes.push(p); return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 20 }); };
    const ocu = (x: number, z: number, ry: number) => {
      const g = new THREE.Group(); g.position.set(x, U0 + H2 / 2, z); g.rotation.y = ry; root.add(g);
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20).translate(0, 0, 0.02), dark); g.add(d);
      const rr = new THREE.Mesh(ring(0.45).translate(0, 0, 0.01), grey); rr.castShadow = true; g.add(rr);
    };
    for (const x of AX) { ocu(x, BD / 2, 0); ocu(x, -BD / 2, Math.PI); }
    for (const z of [-2.2, 2.2]) { ocu(BW / 2, z, Math.PI / 2); ocu(-BW / 2, z, -Math.PI / 2); }
    // 屋顶：两坡（脊顺面阔），出檐 0.6，脊高 2.4；两头山面白墙；正脊两头翘起吻兽
    const R0 = U0 + H2 - 0.04, RH = 2.4, ow = 0.6, hw = BW / 2 + 0.3, hd = BD / 2 + ow;
    const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
    const ridgeMat = new THREE.MeshStandardMaterial({ color: '#161718', roughness: 0.85, userData: { envScale: 0.25, roof: true } });
    const v = [-hw, R0 - 0.25, hd, hw, R0 - 0.25, hd, hw, R0 + RH, 0, -hw, R0 - 0.25, hd, hw, R0 + RH, 0, -hw, R0 + RH, 0,
      -hw, R0 - 0.25, -hd, hw, R0 + RH, 0, hw, R0 - 0.25, -hd, -hw, R0 - 0.25, -hd, -hw, R0 + RH, 0, hw, R0 + RH, 0];
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); rg.computeVertexNormals();
    const uv: number[] = []; for (let i = 0; i < v.length; i += 3) uv.push(v[i] / 0.3, Math.hypot(v[i + 2], v[i + 1] - R0) / 1.2); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    add(rg, tile, '屋面');
    // 山面三角（白墙，缩进山墙外皮 1 厘米内）
    for (const sx of [-1, 1]) {
      const tri = new THREE.BufferGeometry(); const X = sx * (BW / 2 - 0.01), lo = R0 - 0.02;
      tri.setAttribute('position', new THREE.Float32BufferAttribute(sx > 0 ? [X, lo, BD / 2, X, lo, -BD / 2, X, R0 + RH - 0.05, 0] : [X, lo, -BD / 2, X, lo, BD / 2, X, R0 + RH - 0.05, 0], 3));
      tri.computeVertexNormals(); add(tri, white, '山尖');
    }
    add(box(BW + 0.8, 0.3, 0.32, 0, R0 + RH + 0.1, 0), ridgeMat, '正脊');
    for (const sx of [-1, 1]) { // 吻兽：一段往上翘、往里卷的脊头 [推测形状]
      add(box(0.3, 1.0, 0.38, sx * (hw + 0.1), R0 + RH + 0.55, 0), ridgeMat, '吻兽'); // 比正脊厚 6 厘米（Z01）
      add(box(0.55, 0.3, 0.34, sx * (hw - 0.12), R0 + RH + 1.0, 0), ridgeMat, '吻兽卷头');
    }
    // 檐下封檐板（深色）
    for (const sz of [-1, 1]) add(box(2 * hw, 0.18, 0.06, 0, R0 - 0.3, sz * (hd + 0.02)), ridgeMat, '封檐');
    label?.('白楼（下层四拱、上层圆窗）[1933 照片]', 0, R0 + RH + 3, 0);
  }

  // ---- 台顶垛墙（用户 12-06："台子上面没有城垛子"）：沿城台四边一圈，底墙高 1.0、上面垛子 0.6（垛宽 0.9、垛口 0.5），厚 0.45，外皮和台身外皮齐（压顶出 0.2 在外）；
  // 西侧（+x）对着台阶顶平台开口。楼和垛墙之间留一圈走道
  const WT = TOP + 0.05, WH = 1.0, MH = 0.6, WTh = 0.45, OPEN: [number, number] = [3.0, 5.2]; // 西侧开口的 z 范围
  if (B) {
    const seg = (x0: number, z0: number, x1: number, z1: number) => { // 一段垛墙（轴对齐）：底墙 + 垛子（垛子比底墙窄 4 厘米、往下插 2 厘米，不同平面）
      const lx = x1 - x0, lz = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      add(meterUV(box(lx, WH + 0.05, lz, cx, WT - 0.05 + (WH + 0.05) / 2, cz), 2), stoneMat, '垛墙');
      const along = lx > lz ? lx : lz, nM = Math.max(1, Math.floor((along + 0.5) / 1.4));
      const start = -(nM * 1.4 - 0.5) / 2;
      for (let k = 0; k < nM; k++) {
        const o = start + k * 1.4 + 0.45;
        if (lx > lz) add(meterUV(box(0.9, MH + 0.02, lz - 0.04, cx + o, WT + WH + MH / 2 - 0.01, cz), 1), stoneMat, '垛子');
        else add(meterUV(box(lx - 0.04, MH + 0.02, 0.9, cx, WT + WH + MH / 2 - 0.01, cz + o), 1), stoneMat, '垛子');
      }
    };
    const X = PW / 2, Z = PD / 2;
    // 四面都有（12-06 用户："两排的城垛你又忘记画了，城垛子你只画了边侧的"——上一版把用户的"好的"当成同意只做两侧，理解错了）。
    // 正面、背面（御街那两面）通长；东西两侧夹在中间；西侧对台阶开口。西头端面缩 4 厘米（压顶西边缩 2 厘米，不同平面）
    seg(-X, Z - WTh, X - 0.04, Z); seg(-X, -Z, X - 0.04, -Z + WTh); // 北、南（正面、背面）
    seg(-X + 0.02, -Z + WTh, -X + WTh, Z - WTh); // 东侧
    seg(X - WTh, -Z + WTh, X - 0.04, OPEN[0]); seg(X - WTh, OPEN[1], X - 0.04, Z - WTh); // 西侧两段，中间是台阶口
  }

  // ---- 上台的石阶（马道）[推测：照片看不到，按城门楼常例]（用户 12-06："你这鼓楼怎么上去啊？"）：城台西侧（+x，靠吴山）贴台身一道条石台阶，
  // 从南头街面往北上，中间一个歇脚平台，最上面一个和台顶走道同高的平台贴着城台边，对着西侧垛墙的口走进台顶（用户 12-06："楼梯到台子上面的衔接好像也没衔接好"）。
  // 外沿阶梯形护墙一直接到垛墙。每级从脚下最低地面砌起，不悬空
  {
    const x0 = PW / 2 - 0.05, w = 2.16, xc = x0 + w / 2, LT = WT + 0.02; /* 台阶插进台身 5 厘米，不留缝（原来让开压顶出挑留了 21 厘米，12-06 用户："楼梯和鼓楼的台子为什么还有 gap"）；顶平台比台顶走道高 2 厘米，盖过压顶边、不叠面 */
    const rise = LT - Y0, n = Math.ceil(rise / 0.16), r = rise / n, tr = 0.3, land = 1.2, half = Math.floor(n / 2), topLen = OPEN[1] - OPEN[0] + 0.6;
    const zTopEnd = OPEN[1] + 0.3, zTop0 = zTopEnd - topLen, zStart = zTop0 - ((n - 2) * tr + land);
    const pw = 0.3, px = x0 + w + pw / 2;
    const footAt = (z0: number, z1: number) => { let lo = Infinity; for (let zz = z0; zz <= z1 + 1e-6; zz += 0.3) for (const xx of [x0, x0 + w + pw]) lo = Math.min(lo, G(xx, zz)); return Math.min(lo, Y0) - 0.3; };
    const step = (z0: number, z1: number, top: number, nm: string) => {
      const b = footAt(z0, z1);
      add(meterUV(box(w, top - b, z1 - z0, xc, (top + b) / 2, (z0 + z1) / 2), 1), M.slab, nm);
      add(meterUV(box(pw, top + 0.95 - b, z1 - z0, px, (top + 0.95 + b) / 2, (z0 + z1) / 2), 1), M.rubble, '台阶护墙'); // 一段接一段，端面对端面
    };
    let z = zStart;
    for (let k = 1; k < n; k++) { const len = k === half ? land : tr; step(z, z + len, Y0 + k * r, k === half ? '台阶平台' : '台阶'); z += len; }
    // 顶平台：面和压顶面同高、紧贴压顶外沿（x 从压顶外沿 + 1 厘米起），对着垛墙口；外沿护墙接着往北，北头护墙折回贴到台身，高到垛墙底墙顶
    step(zTop0, zTopEnd, LT, '台阶顶平台');
    { const b = footAt(zTopEnd, zTopEnd + 0.3); add(meterUV(box(x0 + w + pw - 11.0, WT + WH - b, 0.3, (11.0 + x0 + w + pw) / 2, (WT + WH + b) / 2, zTopEnd + 0.15), 1), M.rubble, '台阶护墙（北头折回）'); /* 从垛墙外皮外 2 厘米起（不和垛墙叠面） */ }
    label?.('上台石阶 [推测]', xc + 2, Y0 + 5, 0);
  }
  // 墙外（御街、店屋）不做，主地图里有城里的街和房子
  root.userData.floor = Y0; root.userData.top = TOP;
  return root;
}

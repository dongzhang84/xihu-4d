import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addRoofUV, tileTexture } from './pavilion';
import { bladeTexture } from '../scene/weeds';
import { rng } from './tree';

/**
 * 构件库：江南院墙（白粉墙 + 小青瓦墙帽）和墙门。2026-12-02 入库，蒋庄第一次用，以后杭城民居的院墙、园墙都用它。
 *
 * 必须是这样（2026-12-02 用户："围墙上面是瓦片，而不是平的""大门上的屋檐为什么是倒扣的""围墙要做旧，上面有苔藓、一点草，还有脏的样子"）：
 * - 墙身顺着地面连续走（墙脚、墙顶都是顺滑的斜线，不做一级一级的台阶），墙脚埋进地里 0.8 米；
 * - 墙帽：两坡小青瓦，瓦垄顺坡往下（垂直于墙），两边各出檐约 0.2 米，坡顶一道瓦脊，檐下一道白粉线脚；
 * - 墙门：门洞两边门垛，一对木门，门头是同一套两坡瓦顶（放大、出檐更深），屋脊顺着墙走，两坡分别朝门里门外——不能倒扣；
 * - 做旧：墙面偏灰、有斑块，檐下有雨水冲刷的竖条痕，墙脚半米发黑、带青苔；瓦面零星发绿（苔）；墙脚、墙帽上长几丛草。
 * 依据：江南园林、民居院墙的常见做法（白墙黛瓦、两坡瓦帽、花脊/瓦脊）；墙帽尺寸 [推测]。
 */
export interface GardenWallParams {
  /** 墙线（本地坐标），首尾相同就是闭合的院墙 */
  path: [number, number][];
  /** 墙身高（地面到墙帽檐口） */
  height: number;
  /** 墙厚 */
  thick?: number;
  /** 门：门洞两端点（在墙线上） */
  /** open：门扇开着，往墙线左侧（+1，沿 a→b 看的左手）或右侧（−1）推开、贴在门垛边上（2026-12-04 孤山公园后墙的门接上山台阶） */
  gates?: { a: [number, number]; b: [number, number]; open?: 1 | -1; opening?: boolean }[];
  /* opening：只断开墙、不做门垛门扇门头（门由山门殿等房子承担，墙头插进房子里）。2026-12-05 下天竺：门头瓦顶的山面三角从山门殿山墙里戳出来（用户："山门和围墙衔接的地方你总是做不好"，踩坑 G26） */
  seed?: number;
  /** 墙脚取前后两米里最低的地面（不取平均）：墙横穿下切的坡道时墙脚不悬空（2026-12-04 孤山公园后墙，用户截图闪烁） */
  footAtMin?: boolean;
  /** 墙帽每边出檐（米，不给 = 0.2）。2026-12-04 坚匏别墅（用户：门楼两边的围墙屋檐稍微收一收）用 0.1 */
  eave?: number;
  /** 墙色（不给 = 旧白粉墙 #d9d4c9）。2026-12-03 净慈寺：寺院黄墙 */
  color?: string;
  /** 旧的程度（agedWallTexture 的 strength，不给 = 1，院墙原来的样子）。2026-12-03 净慈寺用 0.45（用户：墙太旧了，稍微新一点，也不要太新） */
  aged?: number;
  /** 云墙（波浪形墙顶，2026-12-05 抱朴道院"龙墙"）：墙顶按沿墙弧长起伏，amp 起伏高、len 一个波的长度；墙线改成每 0.5 米取一点 */
  wave?: { amp: number; len: number };
  /** 檐下白粉线脚（不给 = 有）。2026-12-05 昭庆寺（用户："屋檐下白色的一条是什么，去掉"）给 false */
  band?: boolean;
}

/**
 * 做旧的白粉墙贴图：u 沿墙 6 米一张，v 从墙底（0）到墙顶（1）。院墙、房子共用（构件库）。
 * strength：旧的程度，1 = 院墙（雨痕、墙脚发黑青苔都明显），0.4 左右 = 有人住的房子（轻度）；
 * buried：v 底部埋在地里的比例（院墙墙脚埋 0.8 米 ≈ 0.25；房子 0）。
 * desat：去掉多少颜色（0 = 原样；杭州城的院落用 0.7：青苔斑远看发绿，用户要的是发灰发黄的旧，2026-12-03）。
 */
export function agedWallTexture(seed: number, strength = 1, buried = 0.25, desat = 0): THREE.CanvasTexture {
  // 同样参数只画一次（2026-12-04 加载第二轮：开局调 149 次、只有 92 种参数，每次现画 768×384 画布约 8 毫秒）。
  // 每次返回一张新画布（从缓存的画布整张拷过来，不重画）、新贴图：调用方改 repeat、offset 互不影响。
  // 不用 texture.clone() 共用同一张画布：试过，显卡上共用一张贴图时孤山机位远处有 2 个像素差 1 级（36 机位逐像素比对查出来的），拷一张画布和改前一致
  const key = `${seed}|${strength}|${buried}|${desat}`;
  const src = agedCache.get(key);
  let c: HTMLCanvasElement;
  if (!src) { c = drawAgedWall(seed, strength, buried, desat); agedCache.set(key, c); } // 第一次：画好的画布自己用，同时留作底本（不多占内存）
  else { c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d')!.drawImage(src, 0, 0); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.srcKey = 'aged|' + key; // 内容的身份（2026-12-06 性能第 2 步）：同参数的画布逐像素相同，合并网格时按它认作同一张（scene/mergeScene.ts）
  return t;
}
const agedCache = new Map<string, HTMLCanvasElement>();
/** 全部出齐以后清掉做旧墙的底本画布（2026-12-07 省内存：不再生成新景点，底本用不到了；低档贴图缩小后底本还是原尺寸） */
export function clearAgedCache() { agedCache.clear(); }
function drawAgedWall(seed: number, strength: number, buried: number, desat: number): HTMLCanvasElement {
  const W = 768, H = 384;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const r = rng(seed);
  g.fillStyle = '#bcb5a5';
  g.fillRect(0, 0, W, H);
  // 大斑块：粉层新旧不一
  for (let k = 0; k < 60; k++) {
    const x = r() * W, y = r() * H, rad = 20 + r() * 90;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.6;
    gr.addColorStop(0, dark ? 'rgba(120,112,95,0.16)' : 'rgba(225,220,208,0.18)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // 檐下雨痕：从墙顶往下的竖条，越往下越淡
  // 雨痕：一段一段、宽窄不一、边缘不齐（不是整齐的竖条），集中在几处（檐口漏水的地方）
  for (let k = 0; k < 14; k++) {
    const cx = r() * W, spread = 20 + r() * 70, n = 3 + Math.floor(r() * 6), top = r() * H * 0.04;
    for (let j = 0; j < n; j++) {
      const x = cx + (r() - 0.5) * spread, len = H * (0.08 + r() * r() * 0.5), w = 1 + r() * 4;
      for (let y = 0; y < len; y += 3) {
        const a = (0.1 + r() * 0.12) * (1 - y / len);
        g.fillStyle = `rgba(78,72,62,${a})`;
        g.fillRect(x + Math.sin((y + j * 7) * 0.05) * 2, top + y, w * (0.6 + r() * 0.8), 3);
      }
    }
  }
  // 一整条檐下的灰（雨水溅、灰尘）
  const eg = g.createLinearGradient(0, 0, 0, H * 0.1);
  eg.addColorStop(0, 'rgba(70,68,60,0.35)'); eg.addColorStop(1, 'rgba(70,68,60,0)');
  g.fillStyle = eg; g.fillRect(0, 0, W, H * 0.1);
  // 墙脚：埋深（v 0–0.25 约 0.8 米在地下）以上半米发黑、带青苔（画布 y 向下，墙脚在底部）
  const foot = H * (1 - buried - 0.25); // 从这里往下（地面以上约半米开始）发暗
  const gr = g.createLinearGradient(0, foot, 0, H);
  gr.addColorStop(0, 'rgba(60,62,48,0)');
  gr.addColorStop(0.4, 'rgba(62,62,50,0.4)');
  gr.addColorStop(0.55, 'rgba(50,54,40,0.7)');
  gr.addColorStop(1, 'rgba(40,45,32,0.9)');
  g.fillStyle = gr;
  g.fillRect(0, foot, W, H - foot);
  // 墙脚青苔：细碎的小点连成不规则的片（不是一个个圆斑）
  for (let k = 0; k < 40; k++) {
    const cx = r() * W, cy = H * (1 - buried - 0.13 + r() * 0.18), sx = 15 + r() * 60, sy = 6 + r() * 25;
    for (let j = 0; j < 260; j++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r());
      g.fillStyle = `rgba(${50 + r() * 25},${66 + r() * 25},${36 + r() * 15},${0.08 + r() * 0.14})`;
      g.fillRect(cx + Math.cos(a) * d * sx, cy + Math.sin(a) * d * sy, 1 + r() * 3, 1 + r() * 2);
    }
  }
  // 檐下一点青苔、霉斑
  for (let k = 0; k < 25; k++) {
    const x = r() * W, y = r() * H * 0.08, rad = 6 + r() * 22;
    const m = g.createRadialGradient(x, y, 0, x, y, rad);
    m.addColorStop(0, 'rgba(70,82,55,0.4)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // 细碎的污点
  for (let k = 0; k < 1500; k++) {
    g.fillStyle = `rgba(80,75,65,${r() * 0.12})`;
    g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
  }
  // 轻度做旧：整张再罩一层原色，罩得越厚越新
  if (strength < 1) { g.globalAlpha = 1 - strength; g.fillStyle = '#bcb5a5'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  if (desat > 0) { g.globalCompositeOperation = 'saturation'; g.globalAlpha = desat; g.fillStyle = '#808080'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
  return c;
}

/**
 * 给墙体几何算贴图坐标（配 agedWallTexture）：按顶点法线判断朝向，u 沿墙水平方向（米 / 6），v = (y − y0) / h。
 * 盒子、挤出体原来的 UV 不按米算（挤出体按形状坐标，一米重复一张），做旧贴图要先换成这个。
 */
export function wallUV(g: THREE.BufferGeometry, y0: number, h: number): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const nx = n ? Math.abs(n.getX(i)) : 0, nz = n ? Math.abs(n.getZ(i)) : 1;
    uv[i * 2] = (nx > nz ? p.getZ(i) : p.getX(i)) / 6;
    uv[i * 2 + 1] = (p.getY(i) - y0) / h;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** 给一块已经建好的白墙网格做旧（构件库通用）：按米重算贴图坐标、换上 agedWallTexture。strength 见 agedWallTexture */
export function ageWalls(mesh: THREE.Mesh, strength: number, seed = 3): void {
  const g = mesh.geometry;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  g.computeBoundingBox();
  wallUV(g, g.boundingBox!.min.y, g.boundingBox!.max.y - g.boundingBox!.min.y);
  const m = mesh.material as THREE.MeshStandardMaterial;
  m.map = agedWallTexture(seed, strength, 0);
  m.needsUpdate = true;
}

/** 沿折线、每点给底和顶，放样一条墙体（两侧面 + 顶面 + 两头封口）；UV：u 沿墙（米 / 6），v 从底到顶 0→1 */
function wallBody(pts: [number, number][], half: number, y0: number[], y1: number[]): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [];
  const nrm = (i: number) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const P = (i: number, sg: number, y: number) => { const [nx, nz] = nrm(i); return [pts[i][0] + nx * half * sg, y, pts[i][1] + nz * half * sg]; };
  const s: number[] = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const quad = (a: number[], b: number[], c: number[], d: number[], ua: number[], ub: number[], uc: number[], ud: number[]) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const u0 = s[i] / 6, u1 = s[i + 1] / 6;
    for (const sg of [-1, 1]) quad(P(i, sg, y0[i]), P(i + 1, sg, y0[i + 1]), P(i + 1, sg, y1[i + 1]), P(i, sg, y1[i]), [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
    quad(P(i, -1, y1[i]), P(i + 1, -1, y1[i + 1]), P(i + 1, 1, y1[i + 1]), P(i, 1, y1[i]), [u0, 1], [u1, 1], [u1, 1], [u0, 1]);
  }
  for (const e of [0, pts.length - 1]) quad(P(e, -1, y0[e]), P(e, 1, y0[e]), P(e, 1, y1[e]), P(e, -1, y1[e]), [0, 0], [0.05, 0], [0.05, 1], [0, 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * 两坡瓦顶（墙帽、门头共用）：沿折线，每点给檐口高 yE；断面：檐口在 ±eave、比 yE 低一点是封檐，坡顶在中线 yE + rise。
 * 返回 瓦面（非索引、带瓦垄 UV）、檐底、瓦脊 三块几何。两坡都是从中线往两边往下——屋脊在上（不倒扣）。
 */
export function gableCap(pts: [number, number][], yE: number[], eave: number, rise: number, ridgeW = 0.14, ridgeH = 0.12) {
  const roof: number[] = [], under: number[] = [], ridge: number[] = [];
  const n = pts.length;
  const nrm = (i: number) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  // 两头各伸出 eave 的一半（墙帽端头、门头两山出檐）
  const ext = (i: number, sgn: number) => {
    const a = pts[i], b = pts[i + sgn], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [a[0] - ((b[0] - a[0]) / l) * eave * 0.5, a[1] - ((b[1] - a[1]) / l) * eave * 0.5] as [number, number];
  };
  const P2 = [ext(0, 1), ...pts.slice(1, n - 1), ext(n - 1, -1)];
  const at = (i: number, off: number, y: number) => { const [nx, nz] = nrm(i); return [P2[i][0] + nx * off, y, P2[i][1] + nz * off]; };
  const tri = (arr: number[], a: number[], b: number[], c: number[]) => arr.push(...a, ...b, ...c);
  for (let i = 0; i < n - 1; i++) {
    for (const sg of [-1, 1]) {
      // 坡面：中线（高）→ 檐口（低）
      const t0 = at(i, 0, yE[i] + rise), t1 = at(i + 1, 0, yE[i + 1] + rise);
      const e0 = at(i, sg * eave, yE[i]), e1 = at(i + 1, sg * eave, yE[i + 1]);
      if (sg > 0) { tri(roof, t0, e0, e1); tri(roof, t0, e1, t1); } else { tri(roof, t0, e1, e0); tri(roof, t0, t1, e1); }
      // 檐底：檐口往里到墙面，低 0.06（瓦的厚度 + 封檐）
      const b0 = at(i, sg * eave, yE[i] - 0.06), b1 = at(i + 1, sg * eave, yE[i + 1] - 0.06);
      const w0 = at(i, 0, yE[i] - 0.06), w1 = at(i + 1, 0, yE[i + 1] - 0.06);
      tri(under, b0, w0, w1); tri(under, b0, w1, b1);
      // 封檐（檐口那条竖边）
      tri(under, e0, b0, b1); tri(under, e0, b1, e1);
    }
    // 瓦脊：坡顶上一道窄长条（两侧面 + 顶面）
    for (const sg of [-1, 1]) {
      const a0 = at(i, sg * ridgeW / 2, yE[i] + rise - 0.03), a1 = at(i + 1, sg * ridgeW / 2, yE[i + 1] + rise - 0.03);
      const c0 = at(i, sg * ridgeW / 2, yE[i] + rise + ridgeH), c1 = at(i + 1, sg * ridgeW / 2, yE[i + 1] + rise + ridgeH);
      tri(ridge, a0, a1, c1); tri(ridge, a0, c1, c0);
    }
    tri(ridge, at(i, -ridgeW / 2, yE[i] + rise + ridgeH), at(i + 1, -ridgeW / 2, yE[i + 1] + rise + ridgeH), at(i + 1, ridgeW / 2, yE[i + 1] + rise + ridgeH));
    tri(ridge, at(i, -ridgeW / 2, yE[i] + rise + ridgeH), at(i + 1, ridgeW / 2, yE[i + 1] + rise + ridgeH), at(i, ridgeW / 2, yE[i] + rise + ridgeH));
  }
  // 两头山面（三角形封口）。山面往里缩 5 厘米：原来和瓦脊端面在同一平面、坡顶附近叠 3 厘米，会闪（2026-12-04 蒋庄叠面检查查出，踩坑 Z01）
  const inw = (e: number) => { const o = e === 0 ? 1 : n - 2, l = Math.hypot(P2[o][0] - P2[e][0], P2[o][1] - P2[e][1]) || 1; return [((P2[o][0] - P2[e][0]) / l) * 0.05, ((P2[o][1] - P2[e][1]) / l) * 0.05]; };
  for (const e of [0, n - 1]) {
    const [ix, iz] = inw(e), sh = (q: number[]) => [q[0] + ix, q[1], q[2] + iz];
    tri(under, sh(at(e, -eave, yE[e])), sh(at(e, eave, yE[e])), sh(at(e, 0, yE[e] + rise)));
    tri(ridge, at(e, -ridgeW / 2, yE[e] + rise - 0.03), at(e, ridgeW / 2, yE[e] + rise - 0.03), at(e, ridgeW / 2, yE[e] + rise + ridgeH));
    tri(ridge, at(e, -ridgeW / 2, yE[e] + rise - 0.03), at(e, ridgeW / 2, yE[e] + rise + ridgeH), at(e, -ridgeW / 2, yE[e] + rise + ridgeH));
  }
  const mk = (a: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g; };
  return { roof: addRoofUV(mk(roof)), under: mk(under), ridge: mk(ridge) };
}

export function createGardenWall(p: GardenWallParams, groundAt: (x: number, z: number) => number): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '院墙';
  const seed = p.seed ?? 11;
  const r = rng(seed);
  const T = p.thick ?? 0.3, H = p.height;
  const EAVE = T / 2 + (p.eave ?? 0.2), RISE = 0.2; // 墙帽：每边出檐 0.2，坡高 0.2（约 35°）[推测]

  // 材质：做旧白墙、小青瓦（零星发绿：顶点色）、檐底暗色、白粉线脚、木门
  const wallMat = new THREE.MeshStandardMaterial({ map: agedWallTexture(seed, p.aged ?? 1), color: p.color ?? '#d9d4c9', roughness: 0.97, metalness: 0, side: THREE.DoubleSide }); // 整体压一点，旧粉墙不是雪白
  const tileMat = new THREE.MeshStandardMaterial({ map: tileTexture(), vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const underMat = new THREE.MeshStandardMaterial({ color: '#1e1f1f', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const corbelMat = new THREE.MeshStandardMaterial({ color: '#b9b4a6', roughness: 0.95, side: THREE.DoubleSide });
  const doorMat = new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.9 });

  // ---- 墙线每 1 米取一点，门洞处断开 ----
  const gates = p.gates ?? [];
  const inGate = (x: number, z: number) => gates.some(({ a, b }) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz, t = ((x - a[0]) * dx + (z - a[1]) * dz) / L2;
    return t > 0 && t < 1 && Math.abs((x - a[0]) * dz - (z - a[1]) * dx) / Math.sqrt(L2) < 0.3;
  });
  const runs: [number, number][][] = [];
  let cur: [number, number][] = [];
  for (let i = 0; i < p.path.length - 1; i++) {
    const [ax, az] = p.path[i], [bx, bz] = p.path[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / (p.wave ? 0.5 : 1)));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      if (inGate(x, z)) { if (cur.length > 1) runs.push(cur); cur = []; continue; }
      cur.push([x, z]);
    }
  }
  if (cur.length > 1) runs.push(cur);
  // 闭合院墙、起点不在门洞里：最后一段和第一段接起来，转角不断
  const closed = p.path.length > 2 && p.path[0][0] === p.path[p.path.length - 1][0] && p.path[0][1] === p.path[p.path.length - 1][1];
  if (closed && runs.length > 1 && !inGate(p.path[0][0], p.path[0][1])) { const last = runs.pop()!; runs[0] = [...last, ...runs[0].slice(1)]; }

  const bodies: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [], unders: THREE.BufferGeometry[] = [], ridges: THREE.BufferGeometry[] = [], corbels: THREE.BufferGeometry[] = [];
  const tufts: THREE.Matrix4[] = [];
  const smooth = (pts: [number, number][]) => {
    const g0 = pts.map(([x, z]) => groundAt(x, z));
    return g0.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(g0.length - 1, i + 2); k++) { s += g0[k]; n++; } return s / n; });
  };
  for (const pts of runs) {
    const gs0 = smooth(pts);
    // 云墙：墙顶加一串拱起（|sin| 的 0.7 次方：拱圆、拱间收窄），墙脚不动
    let gs = gs0; const footBase = gs0;
    if (p.wave) { const W = p.wave; let sAcc = 0; gs = gs0.map((y, i) => { if (i) sAcc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return y + W.amp * Math.pow(Math.abs(Math.sin((Math.PI * sAcc) / W.len)), 0.7); }); }
    const foot = p.footAtMin ? pts.map((_, i) => Math.min(...pts.slice(Math.max(0, i - 2), i + 3).map(([x, z]) => groundAt(x, z)), footBase[i])) : footBase;
    bodies.push(wallBody(pts, T / 2, foot.map((y) => y - 0.8), gs.map((y) => y + H)));
    // 檐下白粉线脚。断头处往里收 6 厘米：原来和墙身端面同平面会闪（2026-12-04，Z01）；闭合的一圈（首尾同点）不收
    const shut = pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
    const cut = (q: [number, number][], s: number): [number, number][] => { if (shut || q.length < 2) return q; const r2 = q.map((v) => [v[0], v[1]] as [number, number]); for (const [e, o] of [[0, 1], [r2.length - 1, r2.length - 2]]) { const l = Math.hypot(r2[o][0] - r2[e][0], r2[o][1] - r2[e][1]) || 1; r2[e] = [r2[e][0] + ((r2[o][0] - r2[e][0]) / l) * s, r2[e][1] + ((r2[o][1] - r2[e][1]) / l) * s]; } return r2; };
    if (p.band !== false) corbels.push(wallBody(cut(pts, 0.06), T / 2 + 0.05, gs.map((y) => y + H - 0.14), gs.map((y) => y + H - 0.04)));
    const cap = gableCap(pts, gs.map((y) => y + H), EAVE, RISE);
    roofs.push(cap.roof); unders.push(cap.under); ridges.push(cap.ridge);
    // 草：墙脚成丛（两侧），墙帽上偶尔几根
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (const sg of [-1, 1]) {
        if (r() < 0.45) {
          const n = 1 + Math.floor(r() * 4);
          for (let k = 0; k < n; k++) {
            const t = r(), off = T / 2 + 0.02 + r() * 0.25, x = ax + (bx - ax) * t + nx * off * sg, z = az + (bz - az) * t + nz * off * sg, s = 0.25 + r() * 0.35;
            tufts.push(new THREE.Matrix4().compose(new THREE.Vector3(x, groundAt(x, z) - 0.02, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI), new THREE.Vector3(s, s * (0.8 + r() * 0.6), s)));
          }
        }
      }
      if (r() < 0.08) {
        const t = r(), x = ax + (bx - ax) * t, z = az + (bz - az) * t, s = 0.12 + r() * 0.14;
        tufts.push(new THREE.Matrix4().compose(new THREE.Vector3(x, gs[i] + H + RISE + 0.08, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI), new THREE.Vector3(s, s * 1.3, s)));
      }
    }
  }

  // ---- 门：门垛、门楣、一对木门、两坡瓦门头（屋脊顺墙） ----
  for (const { a, b, open, opening } of gates) {
    if (opening) continue;
    const gx = (a[0] + b[0]) / 2, gz = (a[1] + b[1]) / 2, gw = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / gw, dz = (b[1] - a[1]) / gw;
    const gy = groundAt(gx, gz), GH = H + 0.6; // 门头檐口比墙帽高 0.6
    const box = (w: number, h: number, d: number, along: number, y: number, side = 0) => {
      const g = new THREE.BoxGeometry(d, h, w); // 局部 z 沿墙
      g.rotateY(Math.atan2(dx, dz));
      g.translate(gx + dx * along - dz * side, y, gz + dz * along + dx * side);
      return g;
    };
    for (const sg of [-1, 1]) bodies.push(wallBody([[gx + dx * sg * (gw / 2 + 0.05), gz + dz * sg * (gw / 2 + 0.05)], [gx + dx * sg * (gw / 2 + 0.65), gz + dz * sg * (gw / 2 + 0.65)]], T / 2 + 0.12, [gy - 0.8, gy - 0.8], [GH + gy, GH + gy])); // 门垛
    corbels.push(wallBody([[gx - dx * (gw / 2 + 0.15), gz - dz * (gw / 2 + 0.15)], [gx + dx * (gw / 2 + 0.15), gz + dz * (gw / 2 + 0.15)]], T / 2 + 0.06, [gy + GH - 0.55, gy + GH - 0.55], [gy + GH, gy + GH])); /* 两头伸进门垛 10 厘米（原来端面正好贴在门垛内侧面上、材质双面，会闪；2026-12-04 刘庄叠面检查查出） */ // 门楣（素色，不用墙面贴图：太短会把贴图压扁）
    for (const sg of [-1, 1]) {
      const lw = gw / 2 - 0.04, lh = GH - 0.6;
      const leaf = new THREE.Mesh(open ? box(0.07, lh, lw, sg * (gw / 2 - 0.06), gy + lh / 2, open * (T / 2 + lw / 2 + 0.05)) : box(lw, lh, 0.07, (sg * gw) / 4, gy + lh / 2), doorMat);
      grp.add(leaf);
    }
    const ends: [number, number][] = [[gx - dx * (gw / 2 + 0.9), gz - dz * (gw / 2 + 0.9)], [gx + dx * (gw / 2 + 0.9), gz + dz * (gw / 2 + 0.9)]];
    const cap = gableCap(ends, [gy + GH, gy + GH], T / 2 + 0.55, 0.45, 0.18, 0.16);
    roofs.push(cap.roof); unders.push(cap.under); ridges.push(cap.ridge);
  }

  // 瓦面零星发绿（青苔）：按位置的噪声给顶点色
  for (const g of roofs) {
    const ps = g.getAttribute('position') as THREE.BufferAttribute, col = new Float32Array(ps.count * 3);
    for (let i = 0; i < ps.count; i++) {
      const x = ps.getX(i), z = ps.getZ(i);
      const m = Math.max(0, Math.sin(x * 1.7 + seed) * Math.sin(z * 2.3 - seed) * Math.sin((x + z) * 0.6)) ;
      const k = Math.min(1, m * 2.2);
      col[i * 3] = 1 - 0.1 * k; col[i * 3 + 1] = 1 + 0.35 * k; col[i * 3 + 2] = 1 - 0.15 * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const add = (gs: THREE.BufferGeometry[], m: THREE.Material) => { if (!gs.length) return; const mesh = new THREE.Mesh(mergeGeometries(gs), m); mesh.castShadow = true; mesh.receiveShadow = true; grp.add(mesh); };
  add(bodies, wallMat); add(corbels, corbelMat); add(roofs, tileMat); add(unders, underMat); add(ridges, ridgeMat);
  // 草丛：两片交叉的草叶
  if (tufts.length) {
    const q1 = new THREE.PlaneGeometry(1, 1); q1.translate(0, 0.5, 0);
    const q2 = q1.clone(); q2.rotateY(Math.PI / 2);
    const grassMat = new THREE.MeshStandardMaterial({ map: bladeTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 });
    const im = new THREE.InstancedMesh(mergeGeometries([q1, q2]), grassMat, tufts.length);
    tufts.forEach((m, i) => im.setMatrixAt(i, m));
    grp.add(im);
  }
  return grp;
}

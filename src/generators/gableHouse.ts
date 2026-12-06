import * as THREE from 'three';
import { agedWallTexture, wallUV } from './gardenWall';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addRoofUV, tileTexture } from './pavilion';
import { latticeTexture } from './hall';

/**
 * 构件库：硬山白墙房子（2026-12-02 入库，花港观鱼第一次用）。
 *
 * 形制（二我轩 1911《花港观鱼》左边那栋、布里斯托 Ar01-005 左边的长屋）：
 * - 两坡硬山顶：前后两坡到正脊，两头山墙顶盖一道黑瓦封山（白墙不露在屋面上），黑瓦、有瓦垄；
 * - 屋面有厚度：瓦面 + 暗色底面 + 前后檐口封檐板；前后出檐，两头不出（硬山）；
 * - 白粉墙；正面开门、格子窗（可选），背面、山墙不开或开小窗；
 * - 正脊两头略翘（脊头）。
 *
 * 规矩（踩坑清单 W01、W02、W06、Z01）：瓦材质 userData.envScale + roof；墙顶压在瓦面以下 6 厘米、比底面高（藏在屋面厚度里，不留缝也不戳出）；
 * 附着的门窗离墙面 ≥ 5 厘米。自带条石台基（`base`），原点在台基顶面（室内地面）中心，正面朝 +z，面阔沿 x。
 */
export interface GableHouseParams {
  /** 面阔（沿脊，山墙外皮到外皮）、进深（前后墙外皮到外皮） */
  width: number;
  depth: number;
  /** 檐墙高（室内地面到前后墙顶） */
  wallHeight: number;
  /** 屋面高（墙顶到脊） */
  roofHeight: number;
  /** 前后出檐 */
  eave?: number;
  /** 正面：'door' 当中一樘门；'doorWindows' 门 + 两边格子窗；'row' 按开间（约 3.6 米一间）均匀开 doors 樘门、其余每间一扇格子窗（2026-12-03 净慈寺厢房）；'wall' 不开 */
  front?: 'door' | 'doorWindows' | 'row' | 'wall';
  /** front 为 'row' 时开几樘门（默认 3） */
  doors?: number;
  /** 背面同上 */
  back?: 'door' | 'doorWindows' | 'row' | 'wall' | 'windows2';
  /** 台基高（往下伸 base + sink） */
  base?: number;
  sink?: number;
  /** 墙色（白粉墙，旧的偏灰） */
  wallColor?: string;
  /** 做旧程度（0–1，不给 = 不做旧）：白墙换成 agedWallTexture，2026-12-02 花港硬山房用 0.4 */
  aged?: number;
  agedSeed?: number;
  /**
   * 墀头（山墙在檐口那一截往前伸出、挡在檐角下的白墙块）。不给 = 有（原来的样子）。
   * 2026-12-05 吴山，用户截图："你这个房子屋檐都少一块，这是建模穿插的问题"——白墙块从檐口两头伸出来，看着像屋檐缺了一角。
   * false：山墙到前后墙外皮为止，封檐板、檐底板一直伸到山墙外皮外 7 厘米，檐角由封山瓦条压住。
   */
  pier?: boolean;
  /** 两层的房子（檐墙高 ≥ 4.5）楼上也开窗：开了门窗的那面按约 3 米一扇开小格子窗（2026-12-05 吴山，用户："房屋的窗户多加几个"） */
  upperWindows?: boolean;
  /** 两头山墙各开一扇小格子窗（两层的楼上再一扇）。2026-12-05 吴山，用户："有一些一面墙一扇窗都没有、或者一个门都没有的房子加点窗和门" */
  sideWindows?: boolean;
}

export function createGableHouse(p: GableHouseParams, baseMat?: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: p.wallColor ?? '#c4bfb2', roughness: 0.95 });
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const soffit = new THREE.MeshStandardMaterial({ color: '#21150f', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const fasciaMat = new THREE.MeshStandardMaterial({ color: '#141516', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#161718', roughness: 0.85, userData: { envScale: 0.25, roof: true } });
  const wood = new THREE.MeshStandardMaterial({ color: '#4a2a1e', roughness: 0.85 });
  const lattice = new THREE.MeshStandardMaterial({ map: latticeTexture(), roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: '#120c09', roughness: 1 });

  const hw = p.width / 2, hd = p.depth / 2, H = p.wallHeight, R = p.roofHeight, ev = p.eave ?? 0.6;
  const T = 0.3; // 墙厚
  const slope = R / hd; // 屋面过前后墙外皮时正好在墙顶高度 H
  const roofY = (z: number) => H + R - Math.abs(z) * slope;
  const thick = 0.22;

  // ---- 墙 ----
  const walls: THREE.BufferGeometry[] = [];
  const bx = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const b = new THREE.BoxGeometry(sx, sy, sz); b.translate(x, y, z); return b; };
  const wTop = H - 0.06; // 前后墙顶：比瓦面低 6 厘米，比底面（H − 0.22）高
  walls.push(bx(p.width - 2 * T, wTop, T, 0, wTop / 2, hd - T / 2), bx(p.width - 2 * T, wTop, T, 0, wTop / 2, -hd + T / 2));
  // 山墙：墙身到墙线，檐口那一截只在檐下 0.55 米以上（墀头）；顶边压在瓦面下 3 厘米，上面盖一道黑瓦封山（白墙顶不露在屋面上，自查 2026-12-02 查出）
  const gable = (s: number) => {
    // 墀头正面比封檐板往外 3 厘米（原来和封檐板同一平面，檐角一小块两面叠在一起闪烁——踩坑清单 Z01，2026-12-02 用户截图）
    const ze = hd + ev, zf = ze + 0.03, ye = roofY(ze), yb = ye - 0.55;
    const sh = new THREE.Shape();
    if (p.pier === false) { // 不做墀头：山墙顶沿屋面（墙外皮处高 H − 0.03，藏在屋面厚度里）
      sh.moveTo(-hd, 0); sh.lineTo(hd, 0); sh.lineTo(hd, H - 0.03); sh.lineTo(0, H + R - 0.03); sh.lineTo(-hd, H - 0.03); sh.closePath();
    } else {
      sh.moveTo(-hd, 0); sh.lineTo(hd, 0); sh.lineTo(hd, yb); sh.lineTo(zf, yb); sh.lineTo(zf, ye - 0.03); sh.lineTo(0, H + R - 0.03);
      sh.lineTo(-zf, ye - 0.03); sh.lineTo(-zf, yb); sh.lineTo(-hd, yb); sh.closePath();
    }
    const e = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false });
    e.rotateY(Math.PI / 2); // 形状 x → 世界 −z，挤出 → +x
    e.translate(s > 0 ? hw - T : -hw, 0, 0);
    return e.toNonIndexed();
  };
  const wg = mergeGeometries([walls[0].toNonIndexed(), walls[1].toNonIndexed(), gable(1), gable(-1)]);
  if (p.aged) { // 做旧：按米重算贴图坐标（挤出的山墙原来按形状坐标、一米重复一张）
    wg.computeVertexNormals();
    wallUV(wg, 0, H + R);
    white.map = agedWallTexture(p.agedSeed ?? 9, p.aged, 0); white.color.set(p.wallColor ?? '#c4bfb2');
  }
  g.add(new THREE.Mesh(wg, white));

  // ---- 屋面：前后两坡，x 方向伸进山墙里（不出山墙外皮），檐口出檐 ev ----
  const x0 = -hw + 0.08, x1 = hw - 0.08, n = 8;
  const slabs = (xa: number, xb: number) => {
    const top: number[] = [], fas: number[] = [];
    for (const s of [1, -1]) {
      const ze = s * (hd + ev);
      for (let i = 0; i < n; i++) {
        const a = xa + ((xb - xa) * i) / n, b = xa + ((xb - xa) * (i + 1)) / n;
        const p00 = [a, roofY(ze), ze], p10 = [b, roofY(ze), ze], p01 = [a, H + R, 0], p11 = [b, H + R, 0];
        top.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
        fas.push(...p00, a, roofY(ze) - thick, ze, b, roofY(ze) - thick, ze, ...p00, b, roofY(ze) - thick, ze, ...p10);
      }
    }
    return { top, fas };
  };
  const { top } = slabs(x0, x1);
  // 不做墀头时，檐底板和封檐板伸到山墙外皮外 7 厘米（和封山瓦条外沿齐），檐角不缺；瓦面不伸（伸了和封山瓦条底面贴着）
  const ext = p.pier === false ? slabs(-hw - 0.07, hw + 0.07) : null, fas = (ext ?? slabs(x0, x1)).fas;
  const mk = (arr: number[]) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); q.computeVertexNormals(); return q; };
  const topG = addRoofUV(mk(top));
  const under = mk(ext ? ext.top : top); under.translate(0, -thick, 0);
  g.add(new THREE.Mesh(topG, tile), new THREE.Mesh(under, soffit), new THREE.Mesh(mk(fas), fasciaMat));
  // 封山：两头山墙顶沿屋面盖一道黑瓦条（压住瓦头和墙顶）
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const ze = sz * (hd + ev), y0 = roofY(ze), L = Math.hypot(hd + ev, R + ev * slope);
    const b = new THREE.Mesh(new THREE.BoxGeometry(T + (sz > 0 ? 0.12 : 0.2), 0.14, L), ridgeMat); // 前后两坡的封山条宽度错开 8 厘米，屋脊处侧面不重合（Z01）
    b.rotation.x = sz * Math.atan2(H + R - y0, hd + ev);
    b.position.set(sx * (hw - T / 2 + 0.01), (y0 + H + R) / 2 + 0.07, ze / 2);
    g.add(b);
  }
  // 正脊 + 两头脊头微翘
  const rl = p.width - 0.2;
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(rl, 0.3, 0.3), ridgeMat);
  ridge.position.y = H + R + 0.1;
  g.add(ridge);
  for (const s of [-1, 1]) {
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.5, 0.42), ridgeMat); // 比正脊宽 12 厘米，端面不和正脊重合（Z01）
    k.position.set((s * rl) / 2, H + R + 0.28, 0);
    k.rotation.z = -s * 0.3;
    g.add(k);
  }
  // 屋里暗：门里看进去不空（离墙 ≥ 5 厘米）
  const inner = new THREE.Mesh(new THREE.BoxGeometry(p.width - 2 * T - 0.1, H - 0.1, p.depth - 2 * T - 0.1), dark);
  inner.position.y = (H - 0.1) / 2;
  (inner.material as THREE.Material).side = THREE.BackSide;
  g.add(inner);

  // ---- 门窗（贴在墙外 6 厘米） ----
  const face = (sz: 1 | -1, style: 'door' | 'doorWindows' | 'row' | 'wall' | 'windows2') => {
    if (style === 'wall') return;
    const zf = sz * (hd + 0.06);
    const add = (w: number, h: number, x: number, y: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, zf);
      if (sz < 0) m.rotation.y = Math.PI;
      g.add(m);
      // 门窗框（木）
      const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.1, 0.1), wood); fr.position.set(x, y + h / 2 + 0.05, zf); g.add(fr);
    };
    const dh = Math.min(2.3, H - 0.6);
    if (style === 'row') { // 按开间：门均匀分布，其余每间一扇窗
      const nb = Math.max(2, Math.round((2 * hw) / 3.6)), bw = (2 * hw) / nb, nd = Math.min(nb, p.doors ?? 3);
      const doorBays = new Set(Array.from({ length: nd }, (_, k) => Math.floor(((k + 0.5) * nb) / nd)));
      for (let b = 0; b < nb; b++) {
        const x = -hw + bw * (b + 0.5);
        if (doorBays.has(b)) add(Math.min(1.4, bw - 0.8), dh, x, dh / 2, lattice);
        else add(Math.min(1.6, bw - 1.0), 1.1, x, 1.55, lattice);
      }
      return;
    }
    if (style === 'windows2') { for (const sg of [-1, 1]) add(1.2, 1.0, sg * Math.min(hw / 2, hw - 1.2), 1.55, lattice); return; } // 2026-12-05 下天竺配房背面：两扇格子窗、不开门
    add(1.4, dh, 0, dh / 2, lattice);
    if (style === 'doorWindows') for (const s of [-1, 1]) add(1.2, 0.9, s * Math.min(2.4, hw - 1.1), 1.5, lattice);
  };
  face(1, p.front ?? 'door');
  face(-1, p.back ?? 'wall');
  if (p.sideWindows) for (const sx of [1, -1]) { // 山墙窗：贴在山墙外 6 厘米，开进深正中
    const xf = sx * (hw + 0.06), ys = H >= 4.5 ? [1.55, H - 1.2] : [1.55];
    for (const y of ys) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.8), lattice); m.position.set(xf, y, 0); m.rotation.y = sx * Math.PI / 2; g.add(m);
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.06), wood); fr.position.set(xf, y + 0.45, 0); g.add(fr);
    }
  }
  if (p.upperWindows && H >= 4.5) for (const [sz, st] of [[1, p.front ?? 'door'], [-1, p.back ?? 'wall']] as const) {
    if (st === 'wall') continue;
    const nw = Math.max(1, Math.round(p.width / 3)), zf = sz * (hd + 0.06);
    for (let i = 0; i < nw; i++) {
      const x = -hw + (p.width * (i + 0.5)) / nw, m = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.8), lattice);
      m.position.set(x, H - 1.2, zf); if (sz < 0) m.rotation.y = Math.PI; g.add(m);
      const fr = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.1, 0.1), wood); fr.position.set(x, H - 1.2 + 0.45, zf); g.add(fr);
    }
  }

  // ---- 台基：条石，比墙宽 0.3 ----
  const base = p.base ?? 0.3, sink = p.sink ?? 0.8;
  if (baseMat) {
    // 顶面比室内地面低 2 厘米（墙底不和台基顶叠在一起），往下伸 sink
    const b = new THREE.Mesh(new THREE.BoxGeometry(p.width + 0.6, base + sink, p.depth + 0.6), baseMat);
    b.position.y = -0.02 - (base + sink) / 2;
    g.add(b);
  }

  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.kind = '房屋';
  return g;
}

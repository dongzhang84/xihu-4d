import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createShophouse } from '../generators/shophouse';
import { HUBIN } from '../landmarks/hubinPark';

/**
 * 湖滨公园设计页背景：新市场的店屋（约 1915；只在设计页，主地图城里已有房子）。
 * 照 Turner 相册“Another street in the new city”（Commons，CC BY 4.0）：两层木结构店屋连排，楼上一整条外挑木走廊、木栏杆、木柱，
 * 楼上几乎满开格子窗 / 玻璃门，楼下整排店面板门，缓坡瓦顶；好几栋还搭着竹脚手架；路边有带棚子的摊棚。
 * 用户 12-05：“房子你确定是砖房吗……窗户也开得太少了”。
 */
type P2 = [number, number];
const BAY = 3.6; // 一间宽

export function createXinshichang(road: P2[], H: (x: number, z: number) => number, opt: { avoid?: (x: number, z: number) => boolean } = {}): THREE.Group {
  const grp = new THREE.Group(); grp.name = '新市场（背景）';
  const bambooM = new THREE.MeshStandardMaterial({ color: '#9a8a62', roughness: 0.9 }), awnM = new THREE.MeshStandardMaterial({ color: '#cfc6b2', roughness: 0.95, side: THREE.DoubleSide });
  let sd = 23; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const bamboo: THREE.BufferGeometry[] = [], awn: THREE.BufferGeometry[] = [];
  /** 一排店屋（用定稿的 createShophouse）：沿路 n 间，正面朝湖 */
  const row = (cx: number, cz: number, ux: number, uz: number, n: number, scaffold: boolean, storeys: 1 | 2 = 2) => {
    const h = createShophouse({ bays: n, storeys, scaffold, seed: Math.floor(r() * 1e6) });
    h.position.set(cx, H(cx, cz), cz); h.rotation.y = Math.atan2(ux, uz) + Math.PI / 2; grp.add(h); // 局部 −z（正面）朝湖
  };
  // 沿湖滨路东侧排：一段一段（3–7 间一排），中间空地；约三成搭脚手架；路口留空
  const R = road.filter((p, i) => i === 0 || Math.hypot(p[0] - road[i - 1][0], p[1] - road[i - 1][1]) > 1); let acc = 0; // 去掉重合点（长度 0 的段算方向出 NaN）
  const placed: { ax: number; az: number; ux: number; uz: number; fx: number; fz: number; u0: number; u1: number; f0: number; f1: number }[] = [];
  for (let i = 0; i + 1 < R.length; i++) {
    const [ax, az] = R[i], [bx, bz] = R[i + 1], SL = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / SL, uz = (bz - az) / SL; let fx = uz, fz = -ux; if (fx < 0) { fx = -fx; fz = -fz; } // f 朝东（城）
    for (let t = 8; t < SL - 8; ) {
      const n = 3 + Math.floor(r() * 5), L = n * BAY; if (t + L > SL - 4) break;
      if (r() < 0.28) { t += 18 + r() * 25; continue; } // 空地
      const mid = t + L / 2, off = 10 + 4.5, cx = ax + ux * mid + fx * off, cz = az + uz * mid + fz * off;
      // 占地（沿路 u、往城 f）：两头出檐加 1 米，正面让出脚手架 2 米，背面出檐加 1 米
      const u0 = mid - L / 2 - 1.3, u1 = mid + L / 2 + 1.3, f0 = off - 2, f1 = off + 11.6;
      const corner = (u: number, f: number): P2 => [ax + ux * u + fx * f, az + uz * u + fz * f];
      const cs = [corner(u0, f0), corner(u1, f0), corner(u1, f1), corner(u0, f1)], zs = cs.map((c) => c[1]);
      // 2026-12-05 用户：新店屋和老房子、路叠在一起——跨路口（前后 8 米）的不放，和已放的店屋碰着的不放
      if (HUBIN.streets.some((st) => st.z > Math.min(...zs) - 8 && st.z < Math.max(...zs) + 8)) { t += L + 2; continue; }
      const pts: P2[] = []; for (let u = u0; u <= u1; u += 1) for (let f = f0; f <= f1; f += 1) pts.push(corner(u, f));
      if (opt.avoid && pts.some(([px, pz]) => opt.avoid!(px, pz))) { t += L + 2; continue; } // 主地图：压到城里的街巷不放
      if (placed.some((q) => pts.some(([px, pz]) => { const du = (px - q.ax) * q.ux + (pz - q.az) * q.uz, df = (px - q.ax) * q.fx + (pz - q.az) * q.fz; return du > q.u0 && du < q.u1 && df > q.f0 && df < q.f1; }))) { t += L + 2; continue; }
      placed.push({ ax, az, ux, uz, fx, fz, u0, u1, f0, f1 });
      row(cx, cz, ux, uz, n, r() < 0.3);
      if (r() < 0.4) { // 门前摊棚（四根竹竿 + 布篷）
        const sx = cx - fx * 3.2 + ux * (r() - 0.5) * L * 0.6, sz = cz - fz * 3.2 + uz * (r() - 0.5) * L * 0.6, y = H(sx, sz), a = Math.atan2(ux, uz);
        for (const [dx, dz] of [[-1.2, -0.9], [1.2, -0.9], [-1.2, 0.9], [1.2, 0.9]]) bamboo.push(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 5).translate(dx, 1.15, dz).rotateY(a).translate(sx, y, sz));
        awn.push(new THREE.PlaneGeometry(2.8, 2.2).rotateX(-Math.PI / 2 + 0.15).translate(0, 2.35, 0).rotateY(a).translate(sx, y, sz));
      }
      t += L + 2 + r() * 10; acc++;
    }
  }
  // 再往城里的零星房子：用户 12-05 说暂时不要
  const add = (gs: THREE.BufferGeometry[], m: THREE.Material, name: string) => { if (!gs.length) return; const mesh = new THREE.Mesh(mergeGeometries(gs.map((g) => g.index ? g.toNonIndexed() : g)), m); mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true; grp.add(mesh); };
  add(bamboo, bambooM, '竹脚手架'); add(awn, awnM, '摊棚布篷');
  void acc;
  return grp;
}

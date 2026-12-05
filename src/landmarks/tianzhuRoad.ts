import * as THREE from 'three';
import { pavedRibbon } from '../generators/paving';
import { createGrassTufts } from '../design/terrainPatch';

/**
 * 天竺香道（2026-12-05，用户："是不是有一条路，直接从灵隐上到上天竺？……开始做，做完了直接加入3D"）。调研 docs/research/天竺香道.md。
 * 走向取 OSM 今天的天竺路（灵竺路口 → 下天竺 → 中天竺）接梅灵北路、进上天竺东门、沿寺南边往西到东南头山门门前的小路（走向和旧香道差不多 [推测]）；1915 年是 2.5 米宽石板香道，不是今天的柏油路。
 * 贴地铺大块石板，不挖、不出踏步（12-05 用户要去掉踏步、用大块石头）。世界坐标（断桥原点，x 东 z 南）。
 */
export const TZ_ROAD: [number, number][] = [[-4443.5, 2070.3], [-4439.2, 2098.2], [-4431.9, 2134.3], [-4429.6, 2140.8], [-4416.5, 2178.3], [-4410.6, 2195.2], [-4404.7, 2211.9], [-4398.5, 2227.6], [-4392.1, 2242.4], [-4383.9, 2261.5], [-4374.6, 2283.0], [-4370.0, 2293.7], [-4367.9, 2299.0], [-4361.1, 2316.4], [-4359.4, 2325.9], [-4359.8, 2328.6], [-4361.1, 2338.1], [-4367.2, 2349.6], [-4380.9, 2367.5], [-4421.2, 2400.1], [-4466.4, 2436.6], [-4470.3, 2440.2], [-4518.8, 2485.0], [-4537.2, 2505.8], [-4573.7, 2568.4], [-4605.8, 2623.4], [-4619.9, 2636.9], [-4633.8, 2644.0], [-4645.4, 2652.4], [-4653.0, 2664.6], [-4657.0, 2678.5], [-4666.8, 2707.7], [-4673.1, 2722.7], [-4680.7, 2740.2], [-4701.9, 2765.8], [-4745.1, 2818.2], [-4778.7, 2837.9], [-4802.5, 2848.9], [-4832.5, 2858.1], [-4851.9, 2869.5], [-4869.4, 2884.1], [-4890.3, 2902.5], [-4915.4, 2922.4], [-4936.3, 2942.7], [-4952.4, 2960.5], [-4961.3, 2980.3], [-4968.7, 3003.9], [-5009.4, 3120.5], [-5026.2, 3151.7], [-5038.7, 3177.1], [-5059.9, 3208.0], [-5075.6, 3238.1], [-5079.0, 3269.5], [-5081.6, 3300.1], [-5080.4, 3323.9], [-5082.4, 3338.3], [-5085.8, 3362.6], [-5089.8, 3375.2], [-5104.2, 3420.0], [-5110.5, 3442.9], [-5114.7, 3465.6], [-5117.8, 3483.8], [-5120.6, 3501.7], [-5130.8, 3526.5], [-5148.7, 3552.6], [-5166.8, 3568.6], [-5240.3, 3636.4], [-5252.3, 3644.6], [-5264.9, 3644.1], [-5282.5, 3654.8], [-5301.2, 3664.9], [-5321.6, 3668.3], [-5340.3, 3665.9], [-5357.3, 3660.7], [-5371.8, 3648.3], [-5381.8, 3634.1], [-5385.7, 3630.9], [-5382.4, 3613.5], [-5381.1, 3606.7], [-5365.1, 3541.1], [-5376.3, 3536.0], [-5387.4, 3530.9], [-5392.9, 3528.8], [-5401.8, 3525.5], [-5420.5, 3522.2], [-5436.7, 3526.3], [-5457.8, 3535.2], [-5474.0, 3546.0], [-5485.0, 3556.0], [-5491.0, 3561.0]];

/**
 * 青石板（12-05 用户："你知道青砖石板路吗？应该是青砖，而不是你现在的棕色""可以适当做旧，比如做一些杂草，毕竟当年维护的很少"）：
 * 一张贴图 = 2.5 米宽 × 3 米长；大块青石板长短不一、错缝（每块 0.5–1.4 米长、0.45–0.95 米宽，同一行里块宽也不齐），
 * 底色青灰（RGB 95,102,104 上下浮动）、缝青黑；石面细石粒、边缘磨圆发暗、雨水湿痕、零星苔痕。
 */
export function bigSlabTexture(): THREE.CanvasTexture {
  const W = 500, H = 600, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; let sd = 29; const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  g.fillStyle = '#2b3031'; g.fillRect(0, 0, W, H); // 缝：青黑
  let y = 0;
  while (y < H) {
    const rh = Math.min(H - y, 90 + r() * 100); let x = -r() * 140;
    while (x < W) {
      const w = 100 + r() * 180, hh = rh - (r() < 0.3 ? 10 + r() * 20 : 0), v = r() * 26 - 13, gx = x + 3, gy = y + 3, gw = w - 6, gh = hh - 6;
      g.fillStyle = `rgb(${95 + v},${102 + v},${104 + v})`; g.beginPath(); g.roundRect(gx, gy, gw, gh, 10); g.fill();
      for (let k = 0; k < 200; k++) { const q = (r() - 0.5) * 26; g.fillStyle = `rgba(${95 + v + q},${102 + v + q},${104 + v + q},0.55)`; g.fillRect(gx + r() * gw, gy + r() * gh, 2 + r() * 3, 2 + r() * 3); } // 石粒
      const gr = g.createRadialGradient(gx + gw / 2, gy + gh / 2, Math.min(gw, gh) * 0.25, gx + gw / 2, gy + gh / 2, Math.max(gw, gh) * 0.6); gr.addColorStop(0, 'rgba(20,24,26,0)'); gr.addColorStop(1, 'rgba(20,24,26,0.35)'); g.fillStyle = gr; g.beginPath(); g.roundRect(gx, gy, gw, gh, 10); g.fill(); // 边缘磨圆发暗
      if (r() < 0.35) { g.fillStyle = `rgba(30,36,38,${0.15 + r() * 0.2})`; g.beginPath(); g.ellipse(gx + r() * gw, gy + r() * gh, 20 + r() * 50, 10 + r() * 30, r() * 3, 0, 7); g.fill(); } // 雨水湿痕
      if (r() < 0.3) { g.fillStyle = 'rgba(70,92,52,0.35)'; g.beginPath(); g.ellipse(gx + (r() < 0.5 ? 4 : gw - 4), gy + r() * gh, 6 + r() * 14, 10 + r() * 24, 0, 0, 7); g.fill(); } // 缝边苔
      x += w;
    }
    y += rh;
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 2.5, 1 / 3); t.offset.set(0.5, 0); t.anisotropy = 8; // 路带 u 从 −1.25 到 1.25：挪半张，让一张贴图正好从路左边铺到右边（12-05 用户：路中间一道左右分界线）
  return t;
}

export function createTianzhuRoad(G: (x: number, z: number) => number, w = 2.5): THREE.Group {
  const grp = new THREE.Group(); grp.name = '天竺香道';
  // 12-05 用户："找到这三个台阶了吗？去掉"——香道全程贴地铺大石板，不出踏步（原来坡度 > 12% 改踏步，白块突兀）
  const m = new THREE.Mesh(pavedRibbon(TZ_ROAD, w, G, 0.13, 0).surface, new THREE.MeshStandardMaterial({ map: bigSlabTexture(), color: '#ffffff', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.25 } }));
  m.name = '香道石板路'; m.receiveShadow = true; grp.add(m);
  // 杂草（"当年维护的很少"）：路面石缝里、路边都有，固定种子
  { let sd = 97; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    const proto = createGrassTufts({ box: { x0: 0, x1: 1, z0: 0, z1: 1 }, count: 1, weight: () => 1, height: () => 0 });
    const mats: THREE.Matrix4[] = [], q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i + 1 < TZ_ROAD.length; i++) {
      const [ax, az] = TZ_ROAD[i], [bx, bz] = TZ_ROAD[i + 1], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      // 12-05 用户："草为什么就长在石路两边？很多时候直接长在石路上"——六成长在路面石缝里（零星的、成小片的都有），四成在路边；路草矮（0.15–0.4 米）
      for (let t = 0; t < L; t += 0.4 + r() * 0.9) {
        const onRoad = r() < 0.6, n = onRoad && r() < 0.2 ? 3 + Math.floor(r() * 4) : 1; // 两成成小片
        const off0 = onRoad ? (r() - 0.5) * (w - 0.3) : (r() < 0.5 ? -1 : 1) * (w / 2 + r() * 0.5);
        for (let k = 0; k < n; k++) {
          const off = off0 + (k ? (r() - 0.5) * 0.6 : 0), tt = t + (k ? (r() - 0.5) * 0.6 : 0);
          const x = ax + ((bx - ax) * tt) / L + nx * off, z = az + ((bz - az) * tt) / L + nz * off, y = G(x, z) + (Math.abs(off) < w / 2 ? 0.12 : -0.02), s = onRoad ? 0.15 + r() * 0.2 : 0.25 + r() * 0.15;
          mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, r() * Math.PI * 2), new THREE.Vector3(s, s * (0.8 + r() * 0.6), s)));
        }
      }
    }
    const im = new THREE.InstancedMesh(proto.geometry, proto.material, mats.length); mats.forEach((m4, k) => im.setMatrixAt(k, m4)); im.computeBoundingSphere(); im.name = '香道杂草'; grp.add(im); }
  return grp;
}

/** 这点离香道多远（清树用） */
export function tianzhuRoadDist(x: number, z: number): number {
  let d = 1e9; for (let i = 0; i + 1 < TZ_ROAD.length; i++) { const [x0, z0] = TZ_ROAD[i], [x1, z1] = TZ_ROAD[i + 1], dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(x0 + dx * t - x, z0 + dz * t - z)); } return d;
}

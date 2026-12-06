import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildSpeciesTree, speciesLeafTexture, SPECIES, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { rampSteps } from './tianzhu';
import { stoneSlabTexture } from './siteKit';
import { createGrassTufts } from '../design/terrainPatch';

/**
 * 三生石（下天竺寺后、莲花峰东麓，约 1915；2026-12-05 设计稿 design/sanshengshi.html，独立页面，不进主地图）。
 * 考据 docs/research/三生石.md：位置是 OSM node 4756527954（法镜寺西约 200 米的坡上）；三块灰白石灰岩挤在一起，中间一块刻篆书“三生石”红字（今天现场照片说法）；
 * 1915 年的样子没有照片，高 3–4 米、刻字大小 [推测]。今天的茶室“三生堂”、2009 年简介碑不做。
 * 坐标就是世界坐标（x 东 z 南）。石头正面朝东（−x 是坡上，路从东边上来）。
 */
type P2 = [number, number];
export const SSS = {
  c: [-4716, 2402] as P2, // 三块石头的中心（OSM -4718, 2401，往路这边挪 2 米：石前留一小块平地）
  face: Math.atan2(1, 0.12), // 正面朝向：东偏南一点（对着上来的路）
  pad: { r: 4 }, // 石前平地半径
  /** 小路：从下天竺西墙外（寺院西南角外）沿坡脚往西，再顺坡爬上来，石前收住 [推测] */
  path: [[-4506, 2446], [-4535, 2436], [-4572, 2426], [-4612, 2418], [-4650, 2412], [-4680, 2407], [-4700, 2404], [-4709.5, 2402.6]] as P2[],
  pathW: 1.3,
};

/** 地面：山上不改地貌（不削平台），石头底部埋进坡里 */
export function sssGround(H: (x: number, z: number) => number): (x: number, z: number) => number { return H; }

/** 一块石灰岩（飞来峰那种）：方中带圆的块（超椭球）、几道竖向溶沟和横向层理、表面坑洼；顶点色凸处浅灰、沟里深、底部发暗带一点苔绿 */
function limestone(w: number, h: number, d: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 6), p = g.getAttribute('position'), col: number[] = [];
  let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const ph = [r() * 10, r() * 10, r() * 10, r() * 10], lean = (r() - 0.5) * 0.3, taper = 0.25 + r() * 0.2;
  const sg = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
  const cuts: number[][] = [];
  for (let c = 0; c < 6; c++) { const a = r() * Math.PI * 2, t = (r() - 0.3) * 0.9, n = [Math.cos(a) * Math.cos(t), Math.sin(t), Math.sin(a) * Math.cos(t)]; cuts.push([n[0], n[1], n[2], 0.62 + r() * 0.25]); }
  for (let i = 0; i < p.count; i++) {
    const X0 = p.getX(i), Y0 = p.getY(i), Z0 = p.getZ(i), ang = Math.atan2(Z0, X0);
    let X = sg(X0, 0.6), Y = sg(Y0, 0.75), Z = sg(Z0, 0.6); // 往方块推：有面有棱
    const yy = (Y + 1) / 2; // 0 底 … 1 顶
    const groove = -0.13 * Math.pow(Math.max(0, Math.sin(ang * 5 + ph[0])), 6) - 0.08 * Math.pow(Math.max(0, Math.sin(ang * 9 + ph[1])), 8); // 竖沟（窄、深）
    const layer = -0.05 * Math.pow(Math.max(0, Math.sin(Y0 * 9 + ph[2])), 10); // 横向层理
    const pit = 0.07 * Math.sin(X0 * 6.3 + Y0 * 4.1 + ph[3]) * Math.cos(Z0 * 5.7 - Y0 * 3.3) + 0.035 * Math.sin(X0 * 15 + Z0 * 13 + Y0 * 11);
    const k = 1 + groove + layer + pit, tp = 1 - taper * yy * yy; // 往上收一点
    X *= k * tp; Z *= k * tp;
    for (const c of cuts) { // 几刀平面削掉：有棱有面（节理面），不是蛋形
      const dd = X * c[0] + (yy * 2 - 1) * c[1] + Z * c[2] - c[3];
      if (dd > 0) { X -= c[0] * dd; Z -= c[2] * dd; }
    }
    p.setXYZ(i, X * w / 2 + lean * yy * w * 0.5, Math.max(yy, 0.02) * h - 0.05 * h, Z * d / 2);
    const dark = Math.min(1, -(groove + layer) * 6), v = 0.6 + 0.15 * (pit / 0.1) * 0.5 - 0.28 * dark - (yy < 0.15 ? 0.12 : 0) + 0.06 * yy;
    const moss = yy < 0.25 ? (0.25 - yy) * 1.2 : 0;
    col.push(v * (1 - moss * 0.3), v * (1 + moss * 0.05), v * (0.94 - moss * 0.3));
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}

/** 刻字（一个字一块，贴着石面）：朱红，约 0.36 米见方（碗口大）[推测：字体用楷体，系统里没有篆书字库] */
function charPlate(ch: string): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#8e1f16'; g.font = 'bold 110px "STKaiti", "Kaiti SC", "KaiTi", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
}

export function createSanshengshi(G: (x: number, z: number) => number): THREE.Group {
  const grp = new THREE.Group(); grp.name = '三生石';
  const [cx, cz] = SSS.c, a = SSS.face, fx = Math.sin(a), fz = Math.cos(a), rx = fz, rz = -fx; // f 朝前（路这边），r 朝右
  const at = (f: number, rr: number): P2 => [cx + fx * f + rx * rr, cz + fz * f + rz * rr];
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#9c988e', roughness: 0.97, userData: { envScale: 0.25 } }); // 灰（同飞来峰石，偏浅一点）
  // 三块：中间最高（刻字），左右两块矮些、往后错一点；彼此挤着
  const rocks: [number, number, number, number, number, number, number][] = [ // [前后, 左右, 宽, 高, 厚, 转, 种子]
    [0, 0, 2.3, 3.6, 1.7, 0.1, 11], [-0.5, -2.0, 2.1, 2.7, 1.8, -0.4, 23], [-0.3, 1.9, 1.9, 2.3, 1.6, 0.5, 37],
  ];
  const geos: THREE.BufferGeometry[] = [];
  let frontOfMid = 0, midTopY = 0;
  rocks.forEach(([f, rr, w, h, d, rot, sd], k) => {
    const [x, z] = at(f, rr), y = Math.min(G(x, z), G(...at(f + d / 2, rr)), G(...at(f - d / 2, rr))) - 0.35;
    const g = limestone(w, h, d, sd).rotateY(a + rot).translate(x, y, z); geos.push(g);
    if (k === 0) { frontOfMid = d / 2; midTopY = y + h; }
  });
  grp.add(Object.assign(new THREE.Mesh(mergeGeometries(geos), rockMat), { name: '三生石（三块石灰岩）' }));
  // 刻字：中间那块正面，从上往下三个字，每个字往回打射线找石面，贴在面外 3 厘米、朝着面的法线
  {
    const mid = grp.children[0] as THREE.Mesh, ray = new THREE.Raycaster(); mid.updateMatrixWorld();
    ['三', '生', '石'].forEach((ch, i) => {
      const y = midTopY - 0.9 - i * 0.42, [ox, oz] = at(frontOfMid + 3, 0);
      ray.set(new THREE.Vector3(ox, y, oz), new THREE.Vector3(-fx, 0, -fz));
      const hit = ray.intersectObject(mid, false)[0]; if (!hit || !hit.face) return;
      const n = hit.face.normal.clone(); n.y *= 0.3; n.normalize();
      const m = charPlate(ch); m.position.copy(hit.point).addScaledVector(n, 0.03); m.lookAt(m.position.clone().add(n)); m.name = `刻字·${ch}`; grp.add(m);
    });
  }
  // 藤：石头侧面、背面垂下来几挂（细茎 + 一片片小叶，深绿），正面刻字那块不长
  {
    const leafMat = new THREE.MeshStandardMaterial({ color: '#3a5a2c', roughness: 0.9, side: THREE.DoubleSide });
    const parts: THREE.BufferGeometry[] = []; let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const mid = grp.children[0] as THREE.Mesh, ray = new THREE.Raycaster();
    for (let cl = 0; cl < 9; cl++) {
      const side = cl % 2 ? -1 : 1, rr0 = side * (1.3 + r() * 1.6), back = cl % 3 !== 0, top = 1.4 + r() * 1.3;
      for (let k = 0; k < 40; k++) { // 从上往下垂，越往下越稀
        const yy = top - k * 0.05, rr = rr0 + Math.sin(k * 0.4 + cl) * 0.12 + (r() - 0.5) * 0.18;
        if (yy < 0.1 || r() < k / 60) continue;
        const [x0, z0] = at(back ? -4 : 4, rr), [tx, tz] = at(0, rr * 0.8);
        ray.set(new THREE.Vector3(x0, G(tx, tz) + yy, z0), new THREE.Vector3(tx - x0, 0, tz - z0).normalize());
        const hit = ray.intersectObject(mid, false)[0]; if (!hit || !hit.face) continue;
        const n = hit.face.normal, sz = 0.07 + r() * 0.06;
        const q = new THREE.PlaneGeometry(sz, sz * 1.1); q.rotateZ(r() * 6); q.lookAt(n.clone().add(new THREE.Vector3((r() - 0.5) * 0.8, 0.3, (r() - 0.5) * 0.8)));
        q.translate(hit.point.x + n.x * 0.04, hit.point.y + n.y * 0.04, hit.point.z + n.z * 0.04); parts.push(q);
      }
    }
    if (parts.length) grp.add(Object.assign(new THREE.Mesh(mergeGeometries(parts), leafMat), { name: '石上藤' }));
  }
  // 小路：石阶（坡陡处一级级），石板贴图
  {
    const mat = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(29), color: '#b9b5ab', roughness: 0.95, userData: { envScale: 0.25 } });
    const P = SSS.path, parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i + 1 < P.length; i++) { const g = rampSteps(P[i], P[i + 1], SSS.pathW, G, 0.16); if (g) parts.push(g); }
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(parts), mat), { name: '三生石小路（石阶）' }));
  }
  // 树：林间（樟、苦槠、松），石后一丛竹；路和石前空出来
  {
    const bark = barkMaterial(), mats = new Map<string, THREE.Material>();
    const T: [Species, number, number, number][] = [
      ['camphor', -4728, 2390, 14], ['camphor', -4705, 2418, 13], ['kuzhu', -4730, 2414, 9], ['pine', -4740, 2400, 15], ['kuzhu', -4700, 2392, 8],
      ['bamboo', -4726, 2404, 11], ['bamboo', -4724, 2398, 10], ['bamboo', -4727, 2409, 10],
      ['camphor', -4685, 2395, 12], ['kuzhu', -4672, 2418, 9], ['pine', -4655, 2400, 13], ['camphor', -4640, 2425, 14], ['kuzhu', -4625, 2405, 8],
      ['camphor', -4600, 2432, 13], ['pine', -4590, 2412, 12], ['kuzhu', -4565, 2440, 9], ['camphor', -4550, 2418, 12],
    ];
    { // 再撒一片林子：小路两边 4–30 米，樟、苦槠、松、竹丛（固定种子）
      let sd = 41; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      const P = SSS.path, kinds: Species[] = ['camphor', 'kuzhu', 'kuzhu', 'pine', 'bamboo', 'sweetgum'];
      for (let k = 0; k < 46; k++) {
        const i = Math.floor(r() * (P.length - 1)), t = r(), [ax, az] = P[i], [bx, bz] = P[i + 1], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L, nz = (bx - ax) / L;
        const off = (r() < 0.5 ? -1 : 1) * (4 + r() * 26), x = ax + (bx - ax) * t + nx * off, z = az + (bz - az) * t + nz * off;
        if (Math.hypot(x - cx, z - cz) < 7) continue;
        const kind = kinds[Math.floor(r() * kinds.length)]; T.push([kind, x, z, kind === 'bamboo' ? 9 + r() * 3 : 8 + r() * 8]);
      }
    }
    T.forEach(([kind, x, z, h], i) => {
      if (!mats.has(kind)) mats.set(kind, createLeafMaterial(SPECIES[kind].tint, speciesLeafTexture(kind)));
      const { trunk, leaves } = buildSpeciesTree(kind, 7300 + i * 29, { height: h, detail: 'high' });
      const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(kind)!));
      t.position.set(x, G(x, z) - 0.1, z); t.rotation.y = i * 1.7; t.name = `树·${kind}`; grp.add(t);
    });
  }
  // 林下草：路上、石前平地不长
  {
    const near = (x: number, z: number) => { const P = SSS.path; let d = 1e9; for (let i = 0; i + 1 < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], vx = bx - ax, vz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))); d = Math.min(d, Math.hypot(x - ax - u * vx, z - az - u * vz)); } return d; };
    const grass = createGrassTufts({ box: { x0: cx - 40, x1: cx + 220, z0: cz - 40, z1: cz + 50 }, count: 2600, seed: 17,
      weight: (x, z) => (near(x, z) < SSS.pathW / 2 + 0.2 || Math.hypot(x - cx, z - cz) < 3.2 ? 0 : 1), height: (x, z) => G(x, z) - 0.02 });
    grass.name = '林下草'; grp.add(grass);
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

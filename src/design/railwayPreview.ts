import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial } from './previewGround';
import { createCanalWater } from '../scene/water';
import { buildMeshes, cityWallRun, filletPath, mergeOut, plateGirderBridge, RAIL_NAMES, RAIL_UV, railwayMaterials, sCurve, semaphore, smallStation, trackGeoms, type P2 } from '../landmarks/railway';

/**
 * 1915 年杭州段铁路设计稿 1（design/railway.html，2026-12-06）。独立页面，不进主地图；平地示意，一条线把构件串起来：
 * 小车站（艮山门站 / 南星桥站共用 [推测]）→ 直道 → 弯道（R 300）→ 钢板梁桥斜跨贴沙河 → 斜穿城墙豁口 → 弯回来贴墙里侧往南。
 * 页面坐标：x 东、z 南。城墙中线 x = −4（顺 z），贴沙河 x 7.5..32.5（水面 −2.0、河底 −2.6）。斜线和河、墙交角 20°（1930 年代市街图上铁路斜着过河穿墙）。
 * ?view=overview | bridge | breach | station | track | top
 */
const { scene, atmo, light, views, run, V, label } = setupPage();
const R = 300, WALL_X = -4, ANG = (20 * Math.PI) / 180;
const D: P2 = [-Math.sin(ANG), Math.cos(ANG)]; // 斜线方向（往西南）
const onDiag = (s: number): P2 => [WALL_X + D[0] * s, D[1] * s]; // s = 0 在墙中线上
const sAtX = (x: number) => (x - WALL_X) / D[0];
const MX = 120; // 车站正线 x
const P1 = onDiag(sAtX(MX)), X3 = -28, P3 = onDiag(sAtX(X3));
const RIVER = { x0: 7.5, x1: 32.5, water: -2.0, bed: -2.6 };
const BR = { a: onDiag(sAtX(33.5)), b: onDiag(sAtX(6.5)) }; // 桥台前沿（东岸 → 西岸）

const site = new THREE.Group(); site.name = '铁路（设计稿 1）';
const mats = railwayMaterials();
const out: Record<string, THREE.BufferGeometry[]> = {};
// 正线：车站北头 → 弯 → 斜线（到东桥台）；桥；西桥台 → 穿墙 → 弯 → 城里贴墙往南
const north = filletPath([[MX, -800], P1, BR.a], R);
const south = filletPath([BR.b, P3, [X3, 440]], R);
mergeOut(out, trackGeoms(north));
mergeOut(out, trackGeoms(south));
mergeOut(out, plateGirderBridge(BR.a, BR.b, [0.25, 0.5, 0.75], [0, 1], RIVER.bed));
// 车站：会让线（东边 4.5 米，两头道岔）、货物线（西边，往北到货棚），臂板信号机
const ZS = -520, ST = { len: 100, freightZ: -150 };
const loopA = sCurve([MX, -640], [0, 1], -1, 4.5), loopB = sCurve([MX, -400], [0, -1], 1, 4.5); // side：左法线 (−tz, tx)；往 +z 走左法线是 −x，所以 −1 → 东
const loop: P2[] = [...loopA, ...[...loopB].reverse()];
mergeOut(out, trackGeoms(loop, { lift: -0.01 }));
const sid = sCurve([MX, -575], [0, -1], -1, 5); // 往北走，左法线是 +x，−1 → 西
mergeOut(out, trackGeoms([...sid, [MX - 5, -720]], { lift: -0.01 }));
{ const g = new THREE.BoxGeometry(3.0, 1.2, 0.5).translate(MX - 5, 0.5, -721); (out.timber ??= []).push(g); } // 车挡
{
  const st = smallStation(ST);
  for (const list of Object.values(st)) for (const g of list) g.translate(MX, 0, ZS);
  mergeOut(out, st);
  for (const [x, z, ry] of [[MX + 3.6, -700, 0], [MX - 3.4, -385, Math.PI]] as [number, number, number][]) { const sg = semaphore(); for (const list of Object.values(sg)) for (const g of list) g.rotateY(ry).translate(x, 0, z); mergeOut(out, sg); }
}
for (const m of buildMeshes(out, mats, RAIL_NAMES, RAIL_UV)) site.add(m);

// 城墙（主地图断面）：中线 x = −4，外侧（东）是河；豁口两头封口
{
  const L = new THREE.TextureLoader(), base = import.meta.env.BASE_URL;
  const wt = L.load(`${base}textures/stone/wall.jpg`), wn = L.load(`${base}textures/stone/wall_nor.jpg`), dt = L.load(`${base}textures/stone/deck.jpg`);
  for (const t of [wt, wn, dt]) t.wrapS = t.wrapT = THREE.RepeatWrapping; wt.colorSpace = dt.colorSpace = THREE.SRGBColorSpace;
  const lin = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
  const wallM = new THREE.MeshStandardMaterial({ map: wt, normalMap: wn, color: lin(0.83, 0.83, 0.78), roughness: 0.92, side: THREE.DoubleSide, userData: { envScale: 0.25 } });
  const topM = new THREE.MeshStandardMaterial({ map: dt, color: lin(0.4, 0.39, 0.37), roughness: 0.92, side: THREE.DoubleSide, userData: { envScale: 0.25 } });
  const GAP = 17; // 豁口：墙中线上 z −17..17（铁路斜穿，道砟两边各留 2 米）
  for (const [z0, z1] of [[-780, -GAP], [GAP, 440]]) {
    const pts: P2[] = []; for (let z = z0; z <= z1 + 1e-6; z += 4) pts.push([WALL_X, Math.min(z, z1)]); if (pts[pts.length - 1][1] < z1) pts.push([WALL_X, z1]);
    const w = cityWallRun(pts, -1); // 往 +z 走左法线 −x；外侧在东 → −1
    const a = new THREE.Mesh(w.body, wallM), b = new THREE.Mesh(w.top, topM), c = new THREE.Mesh(w.merlons, wallM);
    a.name = '城墙'; b.name = '城墙顶'; c.name = '垛子';
    for (const m of [a, b, c]) { m.castShadow = m.receiveShadow = true; site.add(m); }
  }
}
scene.add(site);

// 地面：河槽（河岸 x 6..8.5、31.5..34 斜坡）
const sm = THREE.MathUtils.smoothstep;
const groundY = (x: number) => { const s = Math.min(Math.max(0, x - 6), Math.max(0, 34 - x), 2.5); return x > 6 && x < 34 ? -2.6 * sm(s, 0, 2.5) : 0; };
{
  const W = 420, Dd = 1260, g = new THREE.PlaneGeometry(W, Dd, W / 2, Dd / 2).rotateX(-Math.PI / 2).translate(50, 0, -170);
  const pos = g.getAttribute('position') as THREE.BufferAttribute, n = pos.count, splat = new Float32Array(n * 4), col = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const x = pos.getX(k), z = pos.getZ(k); pos.setY(k, groundY(x) - 0.02);
    const yard = sm(x, 92, 98) * (1 - sm(x, 136, 142)) * sm(z, -760, -750) * (1 - sm(z, -400, -390)); // 站场
    const bank = x > 5 && x < 35 ? 1 : 0;
    const mud = Math.min(1, Math.max(yard * 0.7, bank));
    splat.set([1 - mud, 0, 0, mud], 4 * k);
    const c = 0.86 + 0.06 * Math.sin(x / 23) * Math.cos(z / 19); col.set([c, c, c], 3 * k);
  }
  g.setAttribute('splat', new THREE.BufferAttribute(splat, 4)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地面'; scene.add(land);
}
// 贴沙河：西湖同一套反光水（规矩）
{
  const { x0, x1, water: y } = RIVER, a = -800, b = 460;
  const tris = [x0, y, a, x0, y, b, x1, y, b, x0, y, a, x1, y, b, x1, y, a];
  const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
  normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
  const w = createCanalWater(tris, { normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42'), layer: 3, near: () => true }); w.name = '贴沙河'; scene.add(w);
}
atmo.sky.layers.enable(3); site.traverse((o) => o.layers.enable(3)); scene.getObjectByName('地面')?.layers.enable(3); // 倒影图层（G27：不开水面发黑）
label('小车站（艮山门站 / 南星桥站共用，推测）', MX - 10, 16, ZS, 3);
label('贴沙河', 20, 6, -240, 3);
label('钢板梁桥（推测）', 20, 8, -70, 2.6);
label('城墙豁口', WALL_X, 15, 0, 2.6);
label('城里贴墙往南', X3, 8, 300, 2.6);
installCoplanar(site, (o) => o.name === '名字牌');
(window as unknown as { __rw: unknown }).__rw = { site, north, south, BR };
light(V(40, 0, -200), 520);
views({
  overview: [V(215, 150, 95), V(45, 0, -290)],
  bridge: [V(21, -1.3, -8), V(20, -0.6, -64)], // 河上（船上）往北看桥
  breach: [V(-42, 5, 34), V(-4, 4, -2)],
  station: [V(158, 16, -455), V(112, 2, -548)],
  track: [V(-31.6, 1.7, 230), V(-21, 0.6, 70)],
  top: [V(40, 900, -190.01), V(40, 0, -190)],
}, 'overview');
run(() => {});

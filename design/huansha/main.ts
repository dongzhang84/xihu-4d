import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { setupPage } from '../../src/design/pageKit';
import { installCoplanar } from '../../src/design/coplanarCheck';
import { createCanalWater, setReflectionSky } from '../../src/scene/water';
import { createArchBridge } from '../../src/generators/archBridge';
import { treeAt } from '../../src/landmarks/siteKit';
import { Bins, boat, bucket, dryingPole, faggot, gableHouse, materials, tuft, waterSteps, whiteHouse, woodHouse } from '../../src/landmarks/huansha/parts';
import { rnd } from '../../src/landmarks/huansha/textures';

/**
 * 浣纱河 60 米样板（design/huansha.html，2026-12-14）。单独一页，不进主地图，主地图没有引用这里任何文件。
 * x 东、z 南，河心 x = 0，水面 y = 0，河宽 8 米，岸面 1.7 米。镜头从北（z −34）往南飞。样板 z −30 到 30，外面是简化的房子挡背景。
 */
const K = setupPage(), { scene, atmo, V, query, camera, controls } = K;
const W = 4, TOP = 1.7, BED = -1.7, WEST = Math.PI / 2, EAST = -Math.PI / 2;
const t0 = performance.now();
const b = new Bins(), r = rnd(77);

// ---- 驳岸：乱石墙分段，压顶条石一块块放（长短、进出略有参差）；水线以下发黑 ----
// 河埠石阶凹进岸里（照旗营驳岸照片），cuts 是凹口：岸墙往里退 CUT 米
const CUT = 1.15, Z0 = -62, Z1 = 92;
const cuts: { side: -1 | 1; a: number; b: number }[] = [{ side: -1, a: -14.6, b: -11.35 }, { side: 1, a: -20.6, b: -17.4 }, { side: 1, a: 6.6, b: 9.8 }];
const spans = (s: -1 | 1) => { const out: [number, number][] = []; let z = Z0; for (const c of cuts.filter((q) => q.side === s)) { out.push([z, c.a]); z = c.b; } out.push([z, Z1]); return out; };
const wallSeg = (s: -1 | 1, x: number, z0: number, z1: number, cap = true) => {
  b.box('stone', 0.5, TOP - 0.16 - 0.32, z1 - z0, s * (x + 0.25), (TOP - 0.16 + 0.32) / 2, (z0 + z1) / 2, '#d6cfbe'); b.box('stone', 0.62, 0.32 - BED, z1 - z0, s * (x + 0.31), (0.32 + BED) / 2, (z0 + z1) / 2, '#6f705a');
  if (cap) for (let z = z0; z < z1 - 0.01;) { let l = 0.8 + r() * 1.1; if (z1 - z - l < 0.5) l = z1 - z; const v = 0.36 + r() * 0.2; b.box('slab', 0.585 + r() * 0.05, 0.185, l - 0.02, s * (x + 0.27 + (r() - 0.5) * 0.05), TOP - 0.095 + r() * 0.022, z + l / 2, new THREE.Color(v, v * 0.97, v * 0.88), [0, (r() - 0.5) * 0.012, 0]); z += l; }
};
b.at(0, 0, 0);
for (const s of [-1, 1] as const) {
  for (const [a, c] of spans(s)) wallSeg(s, W, a, c);
  for (const c of cuts.filter((q) => q.side === s)) { wallSeg(s, W + CUT, c.a + 0.022, c.b - 0.022); for (const z of [c.a - 0.145, c.b + 0.145]) b.box('stone', 0.7, TOP - 0.18 - BED, 0.3, s * (W + 0.49 + 0.35), (TOP - 0.18 + BED) / 2, z, '#b9b3a2'); }
}
// ---- 地面：西岸房后土地，东岸石板路（"河下"），凹口处让开 ----
const strip = (mat: 'slab' | 'plain', s: -1 | 1, x0: number, x1: number, h: number, y: number, tint: string) => {
  for (const [a0, c0] of spans(s)) { const a = a0 + 0.013, c = c0 - 0.013; b.box(mat, x1 - x0, h, c - a, (s * (x0 + x1)) / 2, y, (a + c) / 2, tint); }
  for (const c of cuts.filter((q) => q.side === s)) b.box(mat, x1 - x0 - CUT, h, c.b - c.a, (s * (x0 + x1 + CUT)) / 2, y, (c.a + c.b) / 2, tint);
};
strip('slab', 1, W + 0.555, W + 3.08, 0.16, TOP - 0.1, '#b5a284'); strip('plain', -1, W + 0.53, 90, 0.3, TOP - 0.2, '#5d5140'); b.box('plain', 86.9, 0.3, 154, W + 3.07 + 43.45, TOP - 0.2, 15, '#5d5140');

// ---- 两岸房子：4 种，重复摆，换宽窄、墙色 ----
type Kind = 'wood' | 'shut' | 'white' | 'gable';
const put = (side: -1 | 1, kind: Kind, z: number, L: number, seed: number, tint?: string, low = false, back = 0) => {
  const set = side < 0 ? (kind === 'white' || kind === 'gable' ? 0.16 : 0.62) : 3.12; // 西岸：白墙直接落在岸边，木楼让出一条窄石岸；东岸让出石板路
  b.at(side * (W + set + back), TOP, z, side < 0 ? WEST : EAST, 0.92 + ((seed * 37) % 11) / 78); // 高矮略有不同
  const o = { L, seed, tint, low, door: seed };
  if (kind === 'wood') woodHouse(b, o); else if (kind === 'shut') woodHouse(b, { ...o, shut: true }); else if (kind === 'white') whiteHouse(b, o); else gableHouse(b, o);
};
const row = (side: -1 | 1, z0: number, list: [Kind | 'gap', number, string?][], low = false, back = 0, sd = 0) => { let z = z0; list.forEach(([k, L, t], i) => { if (k !== 'gap') put(side, k, z + L / 2, L, i + 1 + sd, t, low, back); z += L + 0.12; }); return z; };
const W1 = '#a3988b', W2 = '#85786a', W3 = '#97938c', P1 = '#f2eee4', P2 = '#d8cfbb', P3 = '#c9c5b9';
row(-1, -34, [['white', 9.2, P1], ['wood', 11.2, W1], ['gap', 5], ['gable', 7, P2], ['shut', 7.6, W2], ['white', 8.4, P3], ['gap', 2.2], ['wood', 11.2, W3]]);
row(1, -33, [['shut', 7.4, W3], ['gable', 7.4, P3], ['wood', 11, W2], ['white', 9.6, P2], ['gap', 3.4], ['shut', 11.2, W1], ['gable', 6.6, P1], ['white', 8, P3]], false, 0, 20);
// 样板外面：简化的，只挡背景（桥南、桥北、后排）
for (const s of [-1, 1] as const) {
  row(s, 40, [['white', 9, P2], ['shut', 8, W2], ['gable', 7, P1], ['wood', 11, W1], ['white', 9, P3]], true, s < 0 ? 0.6 : 0, 40);
  row(s, -60, [['wood', 11, W2], ['white', 9, P3]], true, 0, 50);
  for (const bk of [13, 25]) row(s, -58 + bk * 0.2, [['gable', 8, P3], ['white', 11, P2], ['white', 10, P1], ['gap', 4], ['gable', 8, P2], ['white', 12, P3], ['gable', 7, P1], ['white', 10, P2], ['gap', 3], ['white', 12, P1], ['gable', 8, P3], ['white', 11, P2], ['white', 10, P3]], true, bk, 60 + bk);
}

// ---- 河埠：石阶凹进岸里，从凹口一头顺岸往下；西岸那处接一块伸出来的洗衣石台 ----
b.at(-(W + CUT), 0, -11.35, WEST); waterSteps(b, TOP, 0.2, CUT, 0.19, 0.36); // 局部 +x = 往北下
b.at(W + CUT, 0, -20.6, EAST); waterSteps(b, TOP, 0.0, CUT, 0.19, 0.32); // 东岸局部 +x = 往南下
b.at(W + CUT, 0, 6.6, EAST); waterSteps(b, TOP, 0.0, CUT, 0.19, 0.32);
{ b.at(0, 0, 0); const z0 = -16.4, n = 3; b.box('stone', 1.3, 0.14 - BED, 4.1, -W + 0.6, (0.14 + BED) / 2, z0 + 2.05, '#77755f'); // 石台
  for (let k = 0; k < n; k++) b.box('slab', 1.36 + (k % 2) * 0.05, 0.13, 1.34, -W + 0.64 + (k % 2) * 0.02, 0.212 + k * 0.006, z0 + 0.69 + k * 1.365, ['#98937f', '#8c8875', '#a09b88'][k]);
  b.box('slab', 0.5, 0.07, 0.95, -W + 0.95, 0.35, z0 + 0.9, '#858172', [0, 0.1, -0.16]); b.box('slab', 0.5, 0.07, 0.9, -W + 0.95, 0.355, z0 + 2.4, '#8f8a7b', [0, -0.08, -0.16]); // 两块斜搓衣石
  bucket(b, -W + 0.3, 0.26, z0 + 1.65, 1.1); bucket(b, -W + 0.32, 0.26, z0 + 3.2, 0.9, false); }

// ---- 船、生活小件（只有晾衣竿、木桶、柴捆三种） ----
b.at(2.75, 0, -3.5, Math.PI / 2 + 0.03); boat(b, 'wupeng', 2);
b.at(-2.6, 0, 18.5, -Math.PI / 2 - 0.05); boat(b, 'firewood', 5);
b.at(2.8, 0, 22.5, Math.PI / 2 - 0.04); boat(b, 'wupeng', 8);
b.at(-W - 0.62, TOP, 0, WEST); dryingPole(b, 19.4, 4.35, 0.4, 3.0, 4); dryingPole(b, 16.2, 4.3, 0.4, 2.7, 9); dryingPole(b, -4.6, 4.35, 0.4, 2.8, 15);
b.at(W + 3.12, TOP, 0, EAST); dryingPole(b, -9, 4.35, 0.4, 2.6, 21); dryingPole(b, 13.5, 4.35, 0.4, 2.4, 23);
b.at(0, 0, 0);
for (let k = 0; k < 5; k++) faggot(b, W + 2.75 - 0.0, TOP - 0.035 + (k > 2 ? 0.28 : 0), 13.2 + (k > 2 ? k - 2.5 : k) * 0.36, r, 0.8);
bucket(b, W + 2.6, TOP - 0.02, -14.8, 1.1); bucket(b, W + 2.5, TOP - 0.02, -14.1, 0.95, false); bucket(b, -W - 0.35, TOP, 5.6, 1); bucket(b, W + 2.6, TOP - 0.02, 8.3, 1.05);
// 岸缝和水线上的草
for (let k = 0; k < 150; k++) { const s = r() < 0.5 ? -1 : 1, z = -34 + r() * 70, hi = r() < 0.45; tuft(b, s * (W - 0.02), hi ? TOP - 0.22 - r() * 0.2 : 0.2 + r() * 0.5, z, 0.16 + r() * r() * 0.42, r() * 3); }

// 河在南头拐弯，横着几栋房子收住远景（样板的收头，不是考据）；房子落在地上，临水有驳岸
b.at(0, 0, 0); b.box('plain', 90, 0.3, 22, 0, TOP - 0.21, 92.35 + 11, '#5d5140'); b.box('stone', 9.4, TOP - 0.18 - BED, 0.5, 0, (TOP - 0.18 + BED) / 2, 92.2, '#b9b3a2'); b.box('slab', 8.9, 0.18, 0.6, 0, TOP - 0.083, 92.215, '#8e8775');
for (const [x, k, sd] of [[-9, 'white', 81], [2.5, 'gable', 82], [11, 'shut', 83]] as const) { b.at(x, TOP, 93 + (sd - 81) * 0.15, Math.PI); const o = { L: 10, seed: sd, low: true, tint: k === 'shut' ? W2 : P2 }; if (k === 'white') whiteHouse(b, o); else if (k === 'gable') gableHouse(b, o); else woodHouse(b, o); }

const site = b.build(); site.name = '浣纱河样板'; scene.add(site);
// 狮虎桥的样子（形制 [推测]，照 UMN 木楼照片里那座单孔石拱桥）：样板里放在南头收景，用现成构件
{ const M = materials(); const st = M.stone.clone(), dk = M.slab.clone(); st.vertexColors = dk.vertexColors = false; st.color.set('#b5afa0'); dk.color.set('#b5afa0');
  const br = createArchBridge({ span: 6.6, crownHeight: 4.3, length: 15.5, deckWidth: 3.2, footHeight: TOP, ringThickness: 0.42, steps: 12, riser: 0.17, tread: 0.32, parapet: { height: 0.62, thickness: 0.22, postSpacing: 2.2 }, vines: 0 }, { wall: st, deck: dk, ring: dk }, 5);
  br.position.set(0, 0, 36); br.name = '石拱桥'; br.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; }); scene.add(br); }
// 树：空当里一棵柳，东岸一棵
const trees = new THREE.Group(); trees.name = '树'; trees.add(treeAt('willow', 3, 0.72, -W - 1.6, -9.2, TOP, '#a9a873'), treeAt('willow', 8, 0.62, W + 4.6, 5.6, TOP, '#a9a873'), treeAt('mid', 5, 0.9, -W - 12, -8, TOP, '#a9a873'), treeAt('willow', 11, 0.8, -W - 1.5, 34.5, TOP, '#a9a873'));
// 四棵树的树干、树叶各合成一个网格（省绘制次数）
{ const by = new Map<THREE.Material, THREE.BufferGeometry[]>(); trees.updateMatrixWorld(true); trees.traverse((o) => { if (o instanceof THREE.Mesh) by.set(o.material, [...(by.get(o.material) ?? []), o.geometry.clone().applyMatrix4(o.matrixWorld)]); });
  trees.clear(); for (const [m, gs] of by) { const x = new THREE.Mesh(mergeGeometries(gs)!, m); x.castShadow = true; trees.add(x); } }
scene.add(trees);
const genMs = performance.now() - t0;

// ---- 水：西湖同一套反光倒影水 ----
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
setReflectionSky(atmo.sky.material as THREE.ShaderMaterial); atmo.sky.layers.enable(3); scene.traverse((o) => o.layers.enable(3));
site.getObjectByName('浣纱河-weed')?.layers.disable(3); site.getObjectByName('浣纱河-plain')?.layers.enable(3);
const X = W + 0.2, A = -62, Z = 92; const water = createCanalWater([-X, 0, A, -X, 0, Z, X, 0, Z, -X, 0, A, X, 0, Z, X, 0, A], { normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#39442f'), layer: 3, near: () => true, rough: { size: 10, normalXZ: 0.07, distortion: 0.12, speed: 0.25, body: 0.42, refl: 0.85 } }); scene.add(water);
K.light(V(0, 2, 0), 62);
installCoplanar(site); Object.assign(window, { __site: site });

camera.near = 0.15; camera.updateProjectionMatrix();
K.views({
  fly: [V(0, 3.5, -33), V(0.1, 2.9, 0)], mid: [V(0.2, 3.5, -16), V(-0.6, 2.7, 6)], west: [V(2.6, 3.4, -15), V(-5, 3.0, -21.5)], steps: [V(2.6, 3.2, -18.5), V(-4.2, 1.2, -13.2)], east: [V(-2.4, 3.5, 2), V(6, 3.2, -5)],
  boat: [V(-1.6, 2.6, -8.5), V(3, 0.8, -3)], bridge: [V(0.4, 3.5, 12), V(0, 3.0, 36)], low: [V(0.3, 1.5, -28), V(-0.5, 2.6, 0)], bird: [V(38, 34, -44), V(0, 2, 4)],
}, 'fly');
// fly：20 秒飞 52 米，来回
const auto = query.get('view') === 'fly' && !query.has('still'); const stats = { genMs: Math.round(genMs), tris: 0, calls: 0, meshes: 0 };
scene.traverse((o) => { if (o instanceof THREE.Mesh) stats.meshes++; }); Object.assign(window, { __stats: stats });
let drag = false; K.renderer.domElement.addEventListener('pointerdown', () => { drag = true; }); let n = 0;
K.run((t) => {
  (water.material as THREE.ShaderMaterial).uniforms.time.value = t * 0.25;
  if (auto && !drag) { const z = -33 + ((t * 2.6) % 56); camera.position.set(Math.sin(z * 0.12) * 0.3, 3.5, z); controls.target.set(0, 2.9, z + 30); }
  if (++n % 30 === 0) { stats.calls = K.renderer.info.render.calls; stats.tris = K.renderer.info.render.triangles; const el = document.getElementById('st'); if (el) el.textContent = `· 生成 ${stats.genMs} 毫秒，${stats.meshes} 个网格`; }
});

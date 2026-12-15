import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { loadTiled } from '../scene/textures';
import { createWulinmen, WLM } from '../landmarks/wulinmen';
import { createWulinmenOutside } from '../landmarks/wulinmenOutside';
import { installCoplanar } from './coplanarCheck';

/**
 * 武林门设计稿预览页（design/wulinmen.html，2026-12-14），不进主场景。
 * 平地 + 城台城楼 + 两侧各 34 米城墙，城外（+x）一条护城河、过门一条石板路。城墙沿 z，+x 是城外。
 * ?view=photo（照 Turner 照片：城墙顶上、城里一侧斜看城楼）| inside（照"石拱桥"那张：城里地面看城楼背面）| front（城外正面）| side | bird | arch | plaque | bridge | pailou | outside；?labels=0；?cam=x,y,z,tx,ty,tz
 */
const query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.42;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const sunAt = sunPosition(parseLocalTime(DEFAULT_TIME)!);
const scene = new THREE.Scene();
const atmo = createAtmosphere(renderer, scene, { ...DEFAULT_ATMOSPHERE, elevation: sunAt.elevation, azimuth: sunAt.azimuth });
scene.fog = new THREE.FogExp2(atmo.fogColor, 0.00012);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.3, 60000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;

// 城砖条石：同主地图（main.ts 城墙 = 桥侧墙材质颜色 × 0.85）
const [wallTex, wallNor] = await Promise.all([loadTiled('textures/stone/wall.jpg', 1), loadTiled('textures/stone/wall_nor.jpg', 1, false)]);
const lin = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
const WA = 0.092;
const wallMat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, map: wallTex, normalMap: wallNor, color: lin(0.09 / WA, 0.09 / WA, 0.084 / WA).multiplyScalar(0.85) });

const gate = createWulinmen({ wallMat });
scene.add(gate);
gate.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.userData?.envScale !== undefined) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; } });
{ // 城楼自己的网格数、三角形数（实例按份数算），给性能记录用
  let meshes = 0, tris = 0; gate.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; meshes++; const g = m.geometry; const n = (g.index ? g.index.count : g.getAttribute('position').count) / 3; tris += n * ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1); });
  (window as unknown as { __gate: unknown }).__gate = { meshes, tris: Math.round(tris) };
}
installCoplanar(gate, (o) => o.name === '墙面藤' || o.name === '墙顶荒草');

{ // 地面、石板路、护城河
  const land = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#5f6a48', roughness: 1 }));
  land.position.y = -0.03; land.receiveShadow = true; land.name = '地面'; scene.add(land);
  // 石板路只留城外一段（城台外皮到过河）
  const road = new THREE.Mesh(new THREE.PlaneGeometry(35.5, 4.4).rotateX(-Math.PI / 2), wallMat);
  road.position.set(23.25, 0.0, 0); road.receiveShadow = true; road.name = '城外石板路'; scene.add(road);
  // 城里：门洞口一小段土路，马上分岔，一条沿城墙往南（+z），一条往东（−x），照 1937 图西大街、武林门直街（设计稿 9，用户 12-14："城门背后其实可以做得稍微少一点"）。
  // 三块平面并成一块，只多一次绘制；不加房子、小摊、马道
  const dirt = mergeGeometries([
    new THREE.PlaneGeometry(9, 5).rotateX(-Math.PI / 2).translate(-10, 0, 0), // 门里路口
    new THREE.PlaneGeometry(50, 4).rotateX(-Math.PI / 2).translate(-39.5, 0, 0), // 往东
    new THREE.PlaneGeometry(4, 42).rotateX(-Math.PI / 2).translate(-11.5, 0, 23.5), // 沿城墙往南
  ])!;
  const inRoad = new THREE.Mesh(dirt, new THREE.MeshStandardMaterial({ color: '#5e4a30', roughness: 1 }));
  inRoad.position.y = 0.005; inRoad.receiveShadow = true; inRoad.name = '城里土路'; scene.add(inRoad);
}
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 14, depth: 160, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(26, -0.6, 0); // 城外护城河 [推测：宽 14]
scene.add(water.mesh);
{ // 护城河两岸挖下去：河槽两道石岸 + 路上一座平桥
  const bank = new THREE.MeshStandardMaterial({ color: '#4a463e', roughness: 1 });
  for (const sx of [19, 33]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 160), bank); b.position.set(sx, -0.6, 0); scene.add(b); }
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(14, 160).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2c3128' })); bed.position.set(26, -1.1, 0); scene.add(bed);
  const br = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.5, 4.4), wallMat); br.position.set(26, -0.2, 0); br.castShadow = br.receiveShadow = true; br.name = '护城河桥'; scene.add(br); // 设计稿 8：石拱桥先不做，回到平桥
}
{ // 城外一片：牌坊、房子、棚子、竹排（设计稿 7，2026-12-14）
  const out = createWulinmenOutside({ wallMat, berm: [3.5, 19], across: 41, waterY: -0.6 });
  out.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.userData?.envScale !== undefined) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; } });
  scene.add(out);
  const names: Record<string, number> = {}; let n = 0; out.traverse((o) => { if ((o as THREE.Mesh).isMesh) { n++; names[o.name || (o.parent?.name ?? '?')] = (names[o.name || (o.parent?.name ?? '?')] ?? 0) + 1; } });
  (window as unknown as { __outside: unknown }).__outside = { meshes: n, names };
}
// 河槽里的地面要挖空：把地面中间那条河槽盖住的部分换成两块
scene.getObjectByName('地面')!.visible = false;
for (const [x0, x1] of [[-200, 19], [33, 200]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#5f6a48', roughness: 1 })); m.position.set((x0 + x1) / 2, -0.03, 0); m.receiveShadow = true; scene.add(m); }

const labels = new THREE.Group(); scene.add(labels);
const label = (text: string, x: number, y: number, z: number) => {
  const c = document.createElement('canvas'), gg = c.getContext('2d')!;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
  c.width = Math.ceil(gg.measureText(text).width) + 28; c.height = 64;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
  gg.fillStyle = 'rgba(20,22,24,.72)'; gg.fillRect(0, 0, c.width, c.height);
  gg.fillStyle = '#f4efe2'; gg.textBaseline = 'middle'; gg.fillText(text, 14, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  s.scale.set((c.width / 64) * 1.6, 1.6, 1); s.position.set(x, y, z); s.renderOrder = 10; labels.add(s);
};
label('城外（护城河）', 30, 4, 20); label('城里', -20, 4, 20); label('城楼', 0, 28, 0);
labels.visible = query.get('labels') !== '0';

const center = new THREE.Vector3(0, 10, 0);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 600); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 100, far: 1200 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const T = WLM.tai.h;
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  photo: [V(34, T + 1.5, 30), V(0, T + 6.5, 0)], // 照 Turner "武林"照片：看得见匾，是对着城外一面（+x）；门在城墙西北角拐弯下面，人站在拐过去的北墙上斜看
  inside: [V(-42, 2, 14), V(0, T + 5, 0)], // 照"石拱桥"那张：城里地面看城楼背面
  front: [V(80, 6, 0), V(0, T + 3, 0)], // 设计稿 7：退到出城路上，牌坊、桥、城门一条线
  side: [V(30, 7, 48), V(0, T, 0)],
  bird: [V(48, 46, 52), V(0, 6, 0)],
  arch: [V(17, 2.2, 3), V(0, 3, 0)],
  plaque: [V(16, T + 10, 2), V(0, T + 9, 0)],
  bridge: [V(44, 1.7, 17), V(8, 6, -1)], // 照 2067"Outside the gate"：对岸桥脚边看，桥在右、旧房在左、城楼在后
  pailou: [V(-2, T + 1.6, 37), V(40, 6, -4)], // 照 2259：城墙顶上看，城楼在左、牌坊在右
  paifang: [V(71, 2.5, 5), V(50, 5.5, 0)], // 牌坊近看
  outside: [V(80, 22, 38), V(22, 3, 0)], // 城外一片鸟瞰
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'photo'] ?? VIEWS.photo; setCam(v[0], v[1]); }
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  controls.update(); water.update(clock.getElapsedTime()); renderer.render(scene, camera);
  const w = window as unknown as { __ready: boolean; __stats: unknown }; w.__stats = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; w.__ready = true;
});

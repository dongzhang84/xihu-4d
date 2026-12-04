// 六和塔样板页（2026-12-03，新景点流程第 ② 步：单独摆在空地上，四面 + 斜看 + 仰看 + 和老照片同方向，给用户审；用户："你先建模，不要加到 3D 大图上"）
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createLiuhePagoda } from '../generators/liuhePagoda';

const query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = Number(query.get('exposure') ?? 0.42);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const sunAt = sunPosition(parseLocalTime(query.get('t') ?? DEFAULT_TIME) ?? parseLocalTime(DEFAULT_TIME)!);
const scene = new THREE.Scene();
const atmo = createAtmosphere(renderer, scene, { ...DEFAULT_ATMOSPHERE, elevation: sunAt.elevation, azimuth: sunAt.azimuth });
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 20000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6c6a4e', roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);

const pg = createLiuhePagoda({ bells: query.get('bells') !== '0' });
scene.add(pg);
const H = pg.userData.height as number;
console.log('[六和塔] 通高', H.toFixed(2), '米');
(window as unknown as { __pagodaHeight: number }).__pagodaHeight = H;

const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(atmo.sunDir).multiplyScalar(300); // 同主场景：上午 10 点，太阳在东南（塔一个面朝 +z = 南，对江）
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 100, far: 600 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));

const V: Record<string, [number[], number[]]> = {
  front: [[0, 25, 120], [0, 28, 0]],
  back: [[0, 25, -120], [0, 28, 0]],
  east: [[120, 25, 0.01], [0, 28, 0]],
  oblique: [[85, 70, 95], [0, 26, 0]],
  up: [[10, 2, 22], [0, 40, 0]],
  photo1926: [[70, 45, 40], [0, 30, 0]],
  beach: [[60, 1.7, 230], [0, 28, 0]],
  top: [[0.01, 140, 0], [0, 0, 0]],
  eave: [[16, 24, 14], [8, 20, 5]],
  ground: [[0, 1.7, 55], [0, 30, 0]], // 同用户 12-03 给的今天照片：塔南面台阶下仰看
};
function setCam(p: number[], t: number[]) { camera.position.set(p[0], p[1], p[2]); controls.target.set(t[0], t[1], t[2]); controls.update(); }
function setView(n: string) { const v = V[n] ?? V.oblique; setCam(v[0], v[1]); }
setView(query.get('view') ?? 'oblique');
const views = document.getElementById('views')!;
for (const v of Object.keys(V)) {
  const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v;
  a.onclick = (e) => { e.preventDefault(); setView(v); }; views.appendChild(a);
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
function loop() { controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop); }
loop();
(window as unknown as { __showcase: object }).__showcase = { setView, setCam, views: Object.keys(V), ready: true };

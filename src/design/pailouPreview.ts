// 石牌坊样板展示页（2026-12-03，构件库"石牌坊"，新景点流程第 ② 步：单独摆在空地上，四面 + 斜上方 + 仰视，和老照片并排给用户审）
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createStonePailou } from '../generators/stonePailou';
import liulang from '../../data/features/liulangwenying.json';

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

const tex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/stone/deck.jpg`);
tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
const pl = createStonePailou({}); // 程序画的石面（构件自带，12-03 第二版：暖灰、斑驳、雨水痕、倒角、凹处压暗）；条石贴图看着像大理石花纹，不用
void tex;
pl.position.y = 0.35; // 台基高出地面 0.35
scene.add(pl);

const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
// 太阳相对牌坊的方向和主场景一样（12-03）：主场景里功德坊正面朝西对湖（转 faceOut），样板页正面朝 +z，太阳跟着反转过来。
// 主场景默认上午 10 点、太阳在东南，正面朝湖那一面是背光；?t=1915-04-15T16:00 看下午斜光；?sun=world 不转
const faceOut = Math.atan2(liulang.axisOut[0], liulang.axisOut[1]);
const sunRel = query.get('sun') === 'world' ? atmo.sunDir.clone() : atmo.sunDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -faceOut);
sun.position.copy(sunRel).multiplyScalar(200);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 50, far: 400 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));

const V: Record<string, [number[], number[]]> = {
  front: [[0, 3.6, 17], [0, 3.4, 0]],
  back: [[0, 3.6, -17], [0, 3.4, 0]],
  left: [[-15, 3.6, 0.01], [0, 3.4, 0]],
  right: [[15, 3.6, 0.01], [0, 3.4, 0]],
  oblique: [[11, 11, 12], [0, 3, 0]],
  up: [[1.2, 1.4, 2.4], [0, 5.6, 0]],
  photo1922: [[-6.5, 1.7, 9.5], [0.5, 3.6, 0]],
  plaque: [[0, 4.4, 6.5], [0, 4.55, 0]],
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

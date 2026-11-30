import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSky } from './scene/sky';
import { createWater } from './scene/water';

// 配色：阴天、偏灰，和老照片的调子接近
const HORIZON = new THREE.Color('#c9d3d8');
const ZENITH = new THREE.Color('#8fa3b0');
const WATER = new THREE.Color('#4f6168');
const FOG_DENSITY = 0.00035; // 约 3 公里外只剩三分之一

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = HORIZON;
scene.fog = new THREE.FogExp2(HORIZON, FOG_DENSITY);

scene.add(new THREE.HemisphereLight(0xdde6ea, 0x4a5a50, 1.2));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.5);
sun.position.set(-300, 400, 200); // 下午偏西南的阳光
scene.add(sun);

scene.add(createSky(ZENITH, HORIZON));

const water = createWater({ size: 12000, waterColor: WATER, fogColor: HORIZON, fogDensity: FOG_DENSITY });
scene.add(water.mesh);

// 断桥原点标记（占位，M3 换成真正的桥）
const marker = new THREE.Mesh(
  new THREE.CylinderGeometry(0.4, 0.4, 6, 12),
  new THREE.MeshStandardMaterial({ color: 0xb5482f, roughness: 0.8 }),
);
marker.position.y = 3;
scene.add(marker);

// 初始视角：大致是 1911 年《断桥残雪》的机位，站在东南岸往西北看
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 20000);
camera.position.set(110, 12, 140);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 3, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02; // 不钻到水下
controls.minDistance = 5;
controls.maxDistance = 5000;
controls.update();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  water.update(clock.getElapsedTime());
  controls.update();
  renderer.render(scene, camera);
});

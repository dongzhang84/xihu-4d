import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createShophouse } from '../generators/shophouse';
import { installCoplanar } from './coplanarCheck';

/**
 * 新市场木店屋样板页（design/shophouse.html，2026-12-05）：单独看房子。一排五间（外廊）、一排三间搭脚手架、一排两间单层。
 * ?view=front | back | side | bird
 */
const query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.42;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const sunAt = sunPosition(parseLocalTime(DEFAULT_TIME)!);
const scene = new THREE.Scene();
const atmo = createAtmosphere(renderer, scene, { ...DEFAULT_ATMOSPHERE, elevation: sunAt.elevation, azimuth: sunAt.azimuth, style: 'painted' });
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.3, 20000);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2 - 0.02;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8c8574', roughness: 1 }));
ground.receiveShadow = true; scene.add(ground);
const a = createShophouse({ bays: 5 }); a.position.set(0, 0, 0); scene.add(a);
const b = createShophouse({ bays: 3, scaffold: true }); b.position.set(24, 0, 0); scene.add(b);
const c = createShophouse({ bays: 2, storeys: 1 }); c.position.set(-20, 0, 0); scene.add(c);
const houses = new THREE.Group(); houses.add(a, b, c); scene.add(houses); installCoplanar(houses); // 叠面检查 window.__coplanar()
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5); sun.position.copy(atmo.sunDir).multiplyScalar(200); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 10, far: 500 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target, new THREE.HemisphereLight(0x000000, 0x9a967f, 14), new THREE.AmbientLight(0x5a5244, 1.2));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  front: [V(4, 4, -26), V(4, 4, 3)], back: [V(4, 5, 34), V(4, 4, 5)], side: [V(-38, 6, -14), V(0, 4, 4)], bird: [V(-30, 30, -40), V(4, 2, 5)],
};
const v = VIEWS[query.get('view') ?? 'front'] ?? VIEWS.front; camera.position.copy(v[0]); controls.target.copy(v[1]); controls.update();
const views = document.getElementById('views')!; for (const k of Object.keys(VIEWS)) { const el = document.createElement('a'); el.href = `?view=${k}`; el.textContent = k; views.appendChild(el); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); atmo.update(clock.getElapsedTime()); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });

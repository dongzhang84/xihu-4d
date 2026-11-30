import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSky } from './scene/sky';
import { createWater } from './scene/water';
import { loadTerrain, createOuterGround } from './scene/terrain';
import { createCauseway } from './scene/causeway';
import { createArchBridge, headingToRotationY, type ArchBridgeParams } from './generators/archBridge';
import { createStelePavilion } from './generators/pavilion';
import { createPagoda } from './generators/pagoda';
import duanqiao from '../data/features/duanqiao.json';

const BASE = import.meta.env.BASE_URL;

// 配色：阴天、偏灰，和老照片的调子接近
const HORIZON = new THREE.Color('#c9d1d3');
const ZENITH = new THREE.Color('#93a5b0');
const WATER = new THREE.Color('#56676b');
const FOG_DENSITY = 0.00022;

interface Geo {
  lake: { outer: [number, number][][]; inner: [number, number][][] };
  baidi: [number, number][];
  bridges: Record<string, { x: number; z: number; length: number; heading: number }>;
  baochuta: { x: number; z: number };
}

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = HORIZON;
scene.fog = new THREE.FogExp2(HORIZON, FOG_DENSITY);
scene.add(new THREE.HemisphereLight(0xdde6ea, 0x4a5a50, 1.3));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
sun.position.set(-300, 400, 200); // 下午偏西南的阳光
scene.add(sun);
scene.add(createSky(ZENITH, HORIZON));

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 30000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.minDistance = 5;
controls.maxDistance = 8000;

async function build() {
  const [geo, terrain]: [Geo, Awaited<ReturnType<typeof loadTerrain>>] = await Promise.all([
    fetch(`${BASE}data/geo.json`).then((r) => r.json()),
    loadTerrain(BASE),
  ]);
  scene.add(terrain.mesh);
  scene.add(createOuterGround(terrain.meta, new THREE.Color('#7d8669')));

  // 湖面只铺在湖的外接矩形里，岸上被地形盖住
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const ring of geo.lake.outer) for (const [x, z] of ring) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  const water = createWater({
    width: maxX - minX + 400, depth: maxZ - minZ + 400,
    waterColor: WATER, fogColor: HORIZON, fogDensity: FOG_DENSITY,
  });
  water.mesh.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  scene.add(water.mesh);

  // 断桥（参数取自 data/features/duanqiao.json，全部 [推测]）
  const st = duanqiao.states[0].params;
  const params: ArchBridgeParams = {
    span: st.span, crownHeight: st.crownHeight, length: st.length, deckWidth: st.deckWidth,
    gateRemnants: st.gateRemnants,
  };
  const bridge = createArchBridge(params);
  bridge.position.set(duanqiao.placement.x, 0, duanqiao.placement.z);
  bridge.rotation.y = headingToRotationY(duanqiao.placement.heading);
  scene.add(bridge);
  const bt = duanqiao.children[0];
  const pav = createStelePavilion(bt.states[0].params.size, bt.states[0].params.height);
  pav.position.set(bt.placement.x, 0, bt.placement.z);
  pav.rotation.y = bridge.rotation.y;
  scene.add(pav);

  // 锦带桥：断桥生成器，参数见 docs/research/锦带桥.md（全部 [推测]）
  const jd = geo.bridges.jindaiqiao;
  const jdb = createArchBridge({ span: 4, crownHeight: 4, length: 25, deckWidth: 5 });
  jdb.position.set(jd.x, 0, jd.z);
  jdb.rotation.y = headingToRotationY(jd.heading);
  scene.add(jdb);

  // 白堤：1915 年的窄堤，桥的位置留空
  const along = (pt: { x: number; z: number }) => {
    let s = 0, best = Infinity, at = 0;
    for (let i = 0; i < geo.baidi.length - 1; i++) {
      const [ax, az] = geo.baidi[i], [bx, bz] = geo.baidi[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const t = THREE.MathUtils.clamp(((pt.x - ax) * (bx - ax) + (pt.z - az) * (bz - az)) / (len * len), 0, 1);
      const d = Math.hypot(ax + t * (bx - ax) - pt.x, az + t * (bz - az) - pt.z);
      if (d < best) { best = d; at = s + t * len; }
      s += len;
    }
    return at;
  };
  const sDq = along(duanqiao.placement), sJd = along(jd);
  scene.add(createCauseway({
    line: geo.baidi, topWidth: 8, bottomWidth: 12, height: 0.8,
    gaps: [[sDq - st.length / 2 + 1, sDq + st.length / 2 - 1], [sJd - 11.5, sJd + 11.5]],
  }));

  // 保俶塔
  const pagoda = createPagoda(45);
  pagoda.position.set(geo.baochuta.x, terrain.heightAt(geo.baochuta.x, geo.baochuta.z), geo.baochuta.z);
  scene.add(pagoda);

  // 初始视角：大致是 1911 年《断桥残雪》的机位，站在桥的东南、外湖岸边往西北看
  const h = THREE.MathUtils.degToRad(duanqiao.placement.heading);
  const ax = new THREE.Vector3(Math.sin(h), 0, -Math.cos(h)); // 桥轴，指向东北
  const side = new THREE.Vector3(Math.cos(h), 0, Math.sin(h)); // 指向东南
  camera.position.copy(ax.clone().multiplyScalar(70).add(side.multiplyScalar(80))).setY(4);
  controls.target.set(-60 * Math.sin(h), 4, 60 * Math.cos(h));
  // 调试用：?cam=x,y,z,tx,ty,tz 指定机位和目标点
  const cam = new URLSearchParams(location.search).get('cam')?.split(',').map(Number);
  if (cam && cam.length === 6 && cam.every(Number.isFinite)) {
    camera.position.set(cam[0], cam[1], cam[2]);
    controls.target.set(cam[3], cam[4], cam[5]);
  }
  controls.update();

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    water.update(clock.getElapsedTime());
    controls.update();
    renderer.render(scene, camera);
  });
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

build();

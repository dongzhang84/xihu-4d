import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSM } from 'three/addons/csm/CSM.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from './scene/atmosphere';
import { createWater } from './scene/water';
import { loadTerrain, createOuterGround } from './scene/terrain';
import { createCauseway } from './scene/causeway';
import { createVegetation, createDeadTree, createLeafMaterial } from './scene/vegetation';
import { loadTiled, slabTexture, setMaxAnisotropy } from './scene/textures';
import { createArchBridge, headingToRotationY, type ArchBridgeParams } from './generators/archBridge';
import { createStelePavilion } from './generators/pavilion';
import { createPagoda } from './generators/pagoda';
import duanqiao from '../data/features/duanqiao.json';

const BASE = import.meta.env.BASE_URL;

const WATER = new THREE.Color('#3b4a42');
const FOG_DENSITY = 0.00024;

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
renderer.toneMappingExposure = 0.42;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// 调试用：?sun=高度角,方位角,云量  ?sky=浑浊度,瑞利,米氏
const query = new URLSearchParams(location.search);
const sunArg = query.get('sun')?.split(',').map(Number);
const atmoOpts = { ...DEFAULT_ATMOSPHERE };
if (sunArg && sunArg.every(Number.isFinite)) {
  [atmoOpts.elevation, atmoOpts.azimuth] = sunArg;
  if (sunArg.length > 2) atmoOpts.clouds = sunArg[2];
}

const skyArg = query.get('sky')?.split(',').map(Number);
if (skyArg && skyArg.length === 3 && skyArg.every(Number.isFinite)) {
  [atmoOpts.turbidity, atmoOpts.rayleigh, atmoOpts.mie] = skyArg;
}

const scene = new THREE.Scene();
const atmo = createAtmosphere(renderer, scene, atmoOpts);
scene.fog = new THREE.FogExp2(atmo.fogColor, FOG_DENSITY);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 60000);
const controls = new OrbitControls(camera, renderer.domElement);

// 级联阴影：近处的桥和塔要清楚的阴影，远处的山也要有影子
const csm = new CSM({
  camera,
  parent: scene,
  cascades: 4,
  maxFar: 6000,
  shadowMapSize: 2048,
  lightDirection: atmo.sunDir.clone().negate(),
  lightIntensity: 2.8,
  lightMargin: 600,
  lightFar: 8000,
  shadowBias: -0.0002,
});
csm.fade = true;
for (const l of csm.lights) l.color.set(0xfff1dc);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.minDistance = 5;
controls.maxDistance = 8000;

async function build() {
  setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());
  const [grass, forest, rock, mud, revetment, revetmentNormal] = await Promise.all([
    loadTiled('textures/ground/grass.jpg', 1),
    loadTiled('textures/ground/forest.jpg', 1),
    loadTiled('textures/ground/rock.jpg', 1),
    loadTiled('textures/ground/mud.jpg', 1),
    loadTiled('textures/ground/revetment.jpg', 2.5),
    loadTiled('textures/ground/revetment_nor.jpg', 2.5, false),
  ]);
  const [wallTex, wallNor, deckTex, deckNor] = await Promise.all([
    loadTiled('textures/stone/wall.jpg', 3),
    loadTiled('textures/stone/wall_nor.jpg', 3, false),
    loadTiled('textures/stone/deck.jpg', 2.5),
    loadTiled('textures/stone/deck_nor.jpg', 2.5, false),
  ]);
  const stoneStd = { roughness: 0.92, metalness: 0 };
  const bridgeMats = {
    // 侧墙：条石，风化发暗，带点青苔色
    wall: new THREE.MeshStandardMaterial({ ...stoneStd, map: wallTex, normalMap: wallNor, color: '#a9a89a' }),
    deck: new THREE.MeshStandardMaterial({ ...stoneStd, map: deckTex, normalMap: deckNor, color: '#b5b1a6' }),
    ring: new THREE.MeshStandardMaterial({ ...stoneStd, map: wallTex, normalMap: wallNor, color: '#c9c5b8' }),
    vine: createLeafMaterial('#5d6a45'),
  };
  const [geo, terrain]: [Geo, Awaited<ReturnType<typeof loadTerrain>>] = await Promise.all([
    fetch(`${BASE}data/geo.json`).then((r) => r.json()),
    loadTerrain(BASE, { grass, forest, rock, mud }),
  ]);
  scene.add(terrain.mesh);
  scene.add(createOuterGround(terrain.meta, new THREE.Color('#7d8669')));
  terrain.mesh.receiveShadow = true;
  terrain.mesh.castShadow = true;

  // 湖面只铺在湖的外接矩形里，岸上被地形盖住
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const ring of geo.lake.outer) for (const [x, z] of ring) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  const normals = await new THREE.TextureLoader().loadAsync(`${BASE}textures/waternormals.jpg`);
  const water = createWater({
    width: maxX - minX + 400, depth: maxZ - minZ + 400,
    normals, sunDir: atmo.sunDir, waterColor: WATER,
  });
  water.mesh.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  scene.add(water.mesh);

  // 断桥（参数取自 data/features/duanqiao.json，全部 [推测]）
  const st = duanqiao.states[0].params;
  const params: ArchBridgeParams = {
    span: st.span, crownHeight: st.crownHeight, length: st.length, deckWidth: st.deckWidth,
    steps: st.eastSteps, gateRemnants: st.gateRemnants, vines: 1,
  };
  const bridge = createArchBridge(params, bridgeMats, 3);
  bridge.position.set(duanqiao.placement.x, 0, duanqiao.placement.z);
  bridge.rotation.y = headingToRotationY(duanqiao.placement.heading);
  scene.add(bridge);
  const bt = duanqiao.children[0];
  {
    // 碑亭在桥东北（[推测]）。数据里的位置可能落在水里：沿桥轴往东北找第一块陆地，放在堤的北侧
    const hd = THREE.MathUtils.degToRad(duanqiao.placement.heading);
    const ax = [Math.sin(hd), -Math.cos(hd)], nw = [-Math.cos(hd), -Math.sin(hd)];
    let px = bt.placement.x, pz = bt.placement.z;
    search: for (let a = st.length / 2 + 4; a < 140; a += 2) {
      for (const l of [9, 12, 15]) {
        const x = ax[0] * a + nw[0] * l, z = ax[1] * a + nw[1] * l;
        let ok = true;
        for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3], [0, 0]]) if (terrain.heightAt(x + dx, z + dz) < 0.7) ok = false;
        if (ok) { px = x; pz = z; break search; }
      }
    }
    const ground = terrain.heightAt(px, pz);
    const pav = createStelePavilion(bt.states[0].params.size, bt.states[0].params.height, ground - 0.5, ground + 0.6);
    pav.position.set(px, 0, pz);
    pav.rotation.y = bridge.rotation.y;
    scene.add(pav);
  }

  // 锦带桥：断桥生成器，参数见 docs/research/锦带桥.md（全部 [推测]）
  const jd = geo.bridges.jindaiqiao;
  const jdb = createArchBridge({ span: 4, crownHeight: 4, length: 25, deckWidth: 5, steps: 12, vines: 0.5 }, bridgeMats, 5);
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
  // 地形着色器自己按米缩放；白堤的贴图用 repeat 缩放，所以克隆一份
  const tiled = (t: THREE.Texture, m: number) => { const c = t.clone(); c.repeat.set(1 / m, 1 / m); return c; };
  scene.add(createCauseway({
    tex: { grass: tiled(grass, 4), dirt: await loadTiled('textures/ground/dirt.jpg', 3), revetment, revetmentNormal, slab: slabTexture() },
    line: geo.baidi, topWidth: 8, bottomWidth: 12, height: 0.8,
    // 堤身一直伸到拱洞边，桥的坡道压在堤面上；只在拱洞处断开
    gaps: [[sDq - st.span / 2 - 0.3, sDq + st.span / 2 + 0.3], [sJd - 2.3, sJd + 2.3]],
    bridgeHalfWidth: 2.3, // 比两座桥（断桥 6 米、锦带桥 5 米）的半宽都小，收窄后整个藏进桥身
    taper: 12,
  }));


  // 植被
  const gaps: [number, number][] = [[sDq - st.length / 2 + 1, sDq + st.length / 2 - 1], [sJd - 11.5, sJd + 11.5]];
  scene.add(createVegetation({
    heightAt: terrain.heightAt, baidi: geo.baidi, gaps,
    duanqiaoWestFoot: sDq + st.length / 2, causewayHeight: 0.8,
  }));
  {
    // 枯树：西桥脚往西 6 米，堤的北侧（北里湖一侧）
    const s0 = sDq + st.length / 2 + 6;
    let acc = 0;
    for (let i = 0; i < geo.baidi.length - 1; i++) {
      const [ax, az] = geo.baidi[i], [bx, bz] = geo.baidi[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (acc + len >= s0) {
        const t = (s0 - acc) / len, dx = (bx - ax) / len, dz = (bz - az) / len;
        let sx = -dz, sz = dx;
        if (sz > 0) { sx = -sx; sz = -sz; } // 取偏北的一侧
        const dead = createDeadTree();
        dead.position.set(ax + t * (bx - ax) + sx * 3, 0.8, az + t * (bz - az) + sz * 3);
        scene.add(dead);
        break;
      }
      acc += len;
    }
  }

  // 保俶塔
  const pagoda = createPagoda(45);
  pagoda.position.set(geo.baochuta.x, terrain.heightAt(geo.baochuta.x, geo.baochuta.z), geo.baochuta.z);
  scene.add(pagoda);

  // 所有 PBR 材质接上级联阴影；桥、塔、亭、堤都投影和受影
  const done = new Set<THREE.Material>();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o === water.mesh || o === atmo.sky) return;
    if (o !== terrain.mesh) { o.castShadow = true; o.receiveShadow = true; }
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m instanceof THREE.MeshStandardMaterial && !done.has(m)) {
        // CSM 会覆盖 onBeforeCompile；地形材质原来的（混合贴图）要接在后面
        const own = m.onBeforeCompile;
        csm.setupMaterial(m);
        const csmHook = m.onBeforeCompile;
        if (own !== THREE.Material.prototype.onBeforeCompile) {
          m.onBeforeCompile = (sh, r) => { csmHook.call(m, sh, r); own.call(m, sh, r); };
        }
        done.add(m);
      }
    }
  });

  // 初始视角：大致是 1911 年《断桥残雪》的机位，站在桥的东南、外湖岸边往西北看
  const h = THREE.MathUtils.degToRad(duanqiao.placement.heading);
  const ax = new THREE.Vector3(Math.sin(h), 0, -Math.cos(h)); // 桥轴，指向东北
  const side = new THREE.Vector3(Math.cos(h), 0, Math.sin(h)); // 指向东南
  camera.position.copy(ax.clone().multiplyScalar(70).add(side.multiplyScalar(80))).setY(4);
  controls.target.set(-60 * Math.sin(h), 4, 60 * Math.cos(h));
  // 调试用：?cam=x,y,z,tx,ty,tz 指定机位和目标点
  const cam = query.get('cam')?.split(',').map(Number);
  if (cam && cam.length === 6 && cam.every(Number.isFinite)) {
    camera.position.set(cam[0], cam[1], cam[2]);
    controls.target.set(cam[3], cam[4], cam[5]);
  }
  controls.update();

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime();
    water.update(t);
    atmo.update(t);
    controls.update();
    csm.update();
    renderer.render(scene, camera);
  });
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

build();

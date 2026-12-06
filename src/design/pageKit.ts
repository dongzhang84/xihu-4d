import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';

/**
 * 设计页公用的架子（2026-12-04 刘庄、灵隐寺）：渲染器、天空、雾、太阳和阴影、名字牌、机位按钮、动画循环。
 * 写法照蒋庄设计页（jiangzhuangPreview.ts）拆出来，两页共用；蒋庄页没动。
 */
export function setupPage() {
  const query = new URLSearchParams(location.search);
  const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.42;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);
  const sunAt = sunPosition(parseLocalTime(query.get('t') ?? DEFAULT_TIME) ?? parseLocalTime(DEFAULT_TIME)!);
  const scene = new THREE.Scene();
  const atmo = createAtmosphere(renderer, scene, { ...DEFAULT_ATMOSPHERE, elevation: sunAt.elevation, azimuth: sunAt.azimuth });
  scene.fog = new THREE.FogExp2(atmo.fogColor, 0.00012);
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 60000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  const labels = new THREE.Group(); labels.name = '名字牌';
  scene.add(labels);
  const label = (text: string, x: number, y: number, z: number, size = 1.6) => {
    const c = document.createElement('canvas'), gg = c.getContext('2d')!;
    gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
    c.width = Math.ceil(gg.measureText(text).width) + 28; c.height = 64;
    gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
    gg.fillStyle = 'rgba(20,22,24,.72)'; gg.fillRect(0, 0, c.width, c.height);
    gg.fillStyle = '#f4efe2'; gg.textBaseline = 'middle'; gg.fillText(text, 14, 33);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
    s.scale.set((c.width / 64) * size, size, 1); s.position.set(x, y, z); s.renderOrder = 10;
    labels.add(s);
  };
  /** 太阳（带阴影，范围 r 米）+ 天光；材质带 envScale 的挂环境图（瓦面不发灰，W01） */
  const light = (center: THREE.Vector3, r: number) => {
    const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
    sun.position.copy(center).addScaledVector(atmo.sunDir, Math.max(400, r * 2.5)); // 12-05 龙井（用户截图：柱子在台面上没有影子，屋顶影子悬在半空）：
    // 原来太阳放 1200 米外、阴影深度 200–2600 米，bias −0.0003 折合 0.7 米，离地面 0.7 米以内的东西都不投影（柱脚、树干下段），影子和柱子脱开。
    // 改成太阳近一点、深度范围收紧，bias 折合约 4 厘米
    sun.target.position.copy(center);
    sun.castShadow = true;
    sun.shadow.mapSize.set(8192, 8192);
    const dist = Math.max(400, r * 2.5); Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: Math.max(1, dist - r * 1.6 - 200), far: dist + r * 1.6 + 60 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.04 / (sun.shadow.camera.far - sun.shadow.camera.near); sun.shadow.normalBias = 0.025; // bias 折合 4 厘米
    scene.add(sun, sun.target);
    scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
      }
    });
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** 机位：?view=名字 或 ?cam=x,y,z,tx,ty,tz；左上角一排按钮 */
  const views = (VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]>, def: string) => {
    const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
    const camArg = query.get('cam')?.split(',').map(Number);
    if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
    else { const v = VIEWS[query.get('view') ?? def] ?? VIEWS[def]; setCam(v[0], v[1]); }
    if ((query.get('view') ?? '').startsWith('top')) { camera.up.set(0, 0, -1); camera.lookAt(controls.target); }
    const el = document.getElementById('views');
    if (el) for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; el.appendChild(a); }
  };
  const run = (update: (t: number) => void) => {
    addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
    (window as unknown as { __ready: boolean }).__ready = false;
    const clock = new THREE.Clock();
    let frames = 0;
    renderer.setAnimationLoop(() => { controls.update(); update(clock.getElapsedTime()); renderer.render(scene, camera); if (++frames > 3) (window as unknown as { __ready: boolean }).__ready = true; });
  };
  return { query, renderer, scene, atmo, camera, controls, labels, label, light, V, views, run };
}

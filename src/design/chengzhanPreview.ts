import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial } from './previewGround';
import { createCanalWater } from '../scene/water';
import { createChengzhan } from '../landmarks/chengzhan';

/**
 * 杭州城站（1910–1937）设计稿（design/chengzhan.html，2026-12-06 设计稿 1）。独立页面，不进主地图；平地，局部坐标就是页面坐标。考据 docs/research/城站.md。
 * ?view=front（左前方看正面，对照 Commons 全景照）| clock（近看钟楼和左翼，对照《东南日报》1937，那张是镜像印的）| square（站前广场远看，对照 UMN）| back（岛式站台上看背面）| bird | top
 */
const { scene, atmo, light, views, run, V } = setupPage();
const site = createChengzhan(); scene.add(site);
const sm = THREE.MathUtils.smoothstep;
const RV = site.userData.river as { z0: number; z1: number; y: number };
const groundY = (z: number) => { if (z > RV.z1 + 0.5 || z < RV.z0 - 0.5) return 0; const s = Math.min(z - RV.z0 + 0.5, RV.z1 + 0.5 - z); return -2.2 * sm(s, 0, 4); };
{
  const W = 360, D = 260, g = new THREE.PlaneGeometry(W, D, W, D).rotateX(-Math.PI / 2).translate(0, 0, 10);
  const pos = g.getAttribute('position') as THREE.BufferAttribute, n = pos.count, splat = new Float32Array(n * 4), col = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const x = pos.getX(k), z = pos.getZ(k); pos.setY(k, groundY(z));
    const square = sm(z, 6, 9) * (1 - sm(z, 44, 50)) * sm(x, -38, -32) * (1 - sm(x, 32, 38)); // 站前土广场
    const bed = 1 - sm(Math.hypot(x + 9, z - 34), 12, 13); // 花坛里是草
    const track = sm(z, -29, -27) * (1 - sm(z, -8, -6)); // 站台、铁轨一带
    const bank = sm(z, RV.z0 - 3, RV.z0 + 1) * (1 - sm(z, RV.z1 - 1, RV.z1 + 3)); // 河边泥
    const mud = Math.min(1, Math.max(track * 0.8, bank)); void square; void bed;
    splat.set([1 - mud, 0, 0, mud], 4 * k);
    const c = 0.86 + 0.06 * Math.sin(x / 23) * Math.cos(z / 19); col.set([c, c, c], 3 * k);
  }
  g.setAttribute('splat', new THREE.BufferAttribute(splat, 4)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地面'; scene.add(land);
}
// 站前土广场：浅黄土（UMN 照片里发白的一片），单独一块，比地面高 2 厘米。12-06 用户：广场太大，进城会拆掉别的房子 → 180×93 米收到 64×38 米（比站房 50 米面宽两边各多 7 米）
{
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#b2a48a'; g.fillRect(0, 0, 256, 256);
  let sd = 3; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 3000; i++) { const v = r(); g.fillStyle = `rgba(${120 + v * 80},${108 + v * 70},${84 + v * 50},0.35)`; g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 16);
  const sh = new THREE.Shape([[-32, -7.4], [32, -7.4], [32, -45], [-32, -45]].map(([x, y]) => new THREE.Vector2(x, y)));
  const hole = new THREE.Path(); hole.absarc(-8, -24, 7.6, 0, Math.PI * 2, true); sh.holes.push(hole);
  const sq = new THREE.Mesh(new THREE.ShapeGeometry(sh, 48).rotateX(-Math.PI / 2).translate(0, 0.02, 0), new THREE.MeshStandardMaterial({ map: t, color: '#8a8070', roughness: 1 }));
  const uv = sq.geometry.getAttribute('uv') as THREE.BufferAttribute, ps = sq.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / 6, ps.getZ(i) / 6);
  t.repeat.set(1, 1); sq.receiveShadow = true; sq.name = '站前土广场'; scene.add(sq);
}
// 贴沙河：西湖同一套反光水（规矩）
{
  const x0 = -180, x1 = 180, a = RV.z0, b = RV.z1, y = RV.y;
  const tris = [x0, y, a, x0, y, b, x1, y, b, x0, y, a, x1, y, b, x1, y, a];
  const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
  normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
  const w = createCanalWater(tris, { normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42'), layer: 3, near: () => true }); w.name = '贴沙河'; scene.add(w);
}
installCoplanar(site, (o) => o.name === '铁栏杆');
(window as unknown as { __cz: unknown }).__cz = { site };
light(V(0, 8, -5), 90);
views({
  front: [V(-34, 1.7, 46), V(3, 8.5, 2)], // 左前方（全景照）
  clock: [V(-23, 1.7, 23), V(-6, 10.5, 2)], // 近看钟楼和左翼（东南日报，镜像回来）
  square: [V(20, 1.7, 62), V(-30, 8, 4)], // 站前广场远看（UMN）
  back: [V(-34, 2.2, -19.5), V(6, 7, -4)], // 岛式站台上看背面
  bird: [V(70, 75, 105), V(2, 4, -8)],
  top: [V(2, 170, -10.01), V(2, 0, -10)],
}, 'front');
run(() => {});

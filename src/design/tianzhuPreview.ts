import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { createCanalWater, setReflectionSky } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createTianzhu, tzFrame, type TzSpec } from '../landmarks/tianzhu';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';

/**
 * 三天竺设计页共用（design/xiatianzhu.html、zhongtianzhu.html、shangtianzhu.html，2026-12-05）。不进主地图。
 * 地形：主地图 DEM 原样（1 米网格插值），只有池、溪里压到水下；殿、房顺坡（块石台基、顺坡台阶）。
 * 机位按本寺中轴算（s 往里、u 横向）：VIEWS 的值是 [机位 s, u, 离地高, 目标 s, u, 离地高]。?view=名字；?cam=x,y,z,tx,ty,tz；?labels=0|1
 */
export async function runTianzhuPage(S: TzSpec, views: Record<string, [number, number, number, number, number, number]>, def = 'bird') {
  const K = setupPage();
  const { scene, atmo, label, labels, V, query } = K;
  const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
  const raw = new Int16Array(buf);
  const H = (x: number, z: number) => {
    const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
    const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
    return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
  };
  const F = tzFrame(S);
  const site = createTianzhu(S, H, label);
  scene.add(site);
  installCoplanar(site); // 叠面检查 window.__coplanar()
  (window as unknown as { __grade: unknown; __noSteps: unknown }).__grade = site.userData.grade; (window as unknown as { __noSteps: unknown }).__noSteps = site.userData.noSteps; // 整平挖填统计（cut 最大挖深、fill 最大垫高、levels 各层高）
  const G = site.userData.ground as (x: number, z: number) => number;

  // 地形：寺外扩 90 米的外接框，1 米网格
  let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9;
  for (const s of [S.path.s0 - 90, S.wall.s1 + 90]) for (const u of [-S.wall.u - 90, S.wall.u + 90]) { const [x, z] = F.toW(s, u); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
  X0 = Math.floor(X0); X1 = Math.ceil(X1); Z0 = Math.floor(Z0); Z1 = Math.ceil(Z1);
  { const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + (X0 + X1) / 2, z = pos.getZ(k) + (Z0 + Z1) / 2; pos.setXYZ(k, x, G(x, z), z); }
    g.computeVertexNormals(); addGroundAttributes(g);
    const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land); }

  // 水：西湖同一套反光倒影水
  const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
  setReflectionSky(atmo.sky.material as THREE.ShaderMaterial);
  atmo.sky.layers.enable(3); site.traverse((o) => o.layers.enable(3)); scene.getObjectByName('地形')?.layers.enable(3); // 倒影图层（G27：不开水面发黑）
  const waters: THREE.Object3D[] = [];
  for (const w of site.userData.waters as { tris: number[] }[]) { const m = createCanalWater(w.tris, { normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42'), layer: 3, near: () => true }); scene.add(m); waters.push(m); }

  labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && [def, 'top', null].includes(query.get('view')) && !query.get('cam'));
  const [cx, cz] = F.toW((S.path.s0 + S.wall.s1) / 2, 0);
  K.light(V(cx, G(cx, cz), cz), Math.max(S.wall.s1 - S.path.s0, 2 * S.wall.u) / 2 + 80);
  const VW: Record<string, [THREE.Vector3, THREE.Vector3]> = {};
  for (const [k, [s, u, h, ts, tu, th]] of Object.entries(views)) { const [x, z] = F.toW(s, u), [tx, tz] = F.toW(ts, tu); VW[k] = [V(x, G(x, z) + h, z), V(tx, G(tx, tz) + th, tz)]; }
  K.views(VW, def);
  K.run((t) => { for (const w of waters) (w as unknown as { update?: (t: number) => void }).update?.(t); });
}

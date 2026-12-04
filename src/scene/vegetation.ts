import * as THREE from 'three';
import { buildTree, buildDeadTree, leafTexture, barkTexture, rng, SHAPES, type TreeShape } from '../generators/tree';
import { buildSpeciesTree, speciesLeafTexture, bambooCulmTexture, speciesBillboardTexture, speciesBillboardGeometry, type Species } from '../generators/speciesTree';

/**
 * 植被（1910 年代）。依据见 docs/research/白堤.md 和老照片：
 * - 山上大多是草和矮灌木，零星小树（1911《断桥残雪》里的宝石山、1918 甘博葛岭照片），不是今天的满山林子；
 * - 孤山、沿岸、村落有成片的大树；
 * - 白堤两侧各一排稀疏的小树，夹几棵大树；西桥脚北侧一棵大枯树。
 * 树的具体位置都是 [推测]，以后靠照片对齐逐棵校准。
 */

interface Placement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
}

const VARIANTS = 3;

let leafMat: THREE.MeshStandardMaterial | null = null;
let barkMat: THREE.MeshStandardMaterial | null = null;

/** 远景树影贴片的材质（每种一份）：叶片材质 + 顶点着色器里按实例中心在视空间展开（横向 = 屏幕右、竖向 = 世界向上），始终正对镜头 */
const bbMats = new Map<Species, THREE.MeshStandardMaterial>();
export function billboardTreeMaterial(kind: Species): THREE.MeshStandardMaterial {
  const hit = bbMats.get(kind); if (hit) return hit;
  const mat = createLeafMaterial(0xffffff, speciesBillboardTexture(kind));
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, rr) => {
    prev.call(mat, sh, rr);
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `
      vec4 bbC = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float bbS = length(instanceMatrix[0].xyz);
      vec3 bbUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      vec3 bbRight = normalize(vec3(1.0, 0.0, 0.0) - bbUp * bbUp.x);
      vec4 mvPosition = vec4(bbC.xyz + bbRight * position.x * bbS + bbUp * position.y * bbS, 1.0);
      gl_Position = projectionMatrix * mvPosition;`);
  };
  mat.customProgramCacheKey = () => 'billboard-tree';
  bbMats.set(kind, mat); return mat;
}

/**
 * 树干、树枝的共用材质（2026-12-03 用户："树干都像电线杆，应该改成真实树干的质料"——所有树）：树皮贴图 + 同一张当凹凸，
 * 天光压低一半（竖着的树干原来被天光照成浅灰，像水泥杆）。全场的树都用这一份，别再各写一份平涂的
 */
export function barkMaterial(): THREE.MeshStandardMaterial {
  if (barkMat) return barkMat;
  const t = barkTexture();
  barkMat = new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 3, color: '#ffffff', roughness: 0.95, metalness: 0, userData: { vege: true, envScale: 0.5 } });
  return barkMat;
}
let leafTex: THREE.Texture | null = null;

/** 叶片卡片的共用材质（树、灌木） */
export function leafMaterial(): THREE.MeshStandardMaterial {
  return (leafMat ??= createLeafMaterial());
}

/** 新建一份叶片材质；color 用来整体调色（藤蔓比树叶暗）；map 换叶片贴图（不给 = 默认叶簇） */
export function createLeafMaterial(color: THREE.ColorRepresentation = 0xffffff, map?: THREE.Texture): THREE.MeshStandardMaterial {
  leafTex ??= leafTexture();
  const leafMat = new THREE.MeshStandardMaterial({
    color,
    map: map ?? leafTex, // map：别的叶片贴图（2026-12-03 山上五种树，speciesTree.ts）
    alphaTest: 0.35,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: 1,
    // 叶片暗，天空的镜面反射会把它冲成灰白色；压低环境反射
    envMapIntensity: 0.5,
    metalness: 0,
  });
  // 双面材质默认会把背面的法线翻过来，树冠就一半亮一半黑；叶片卡片不要翻
  leafMat.onBeforeCompile = (sh) => {
    // 远处贴图用的是缩小的 mip 层，透明度被平均掉，叶子会被剪光、整棵树消失。
    // 按 mip 层级把透明度放大回来（Ben Golus 的做法），远近都能保住树冠的轮廓。
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `{
  vec2 tx = vMapUv * 256.0;
  float lod = max(0.0, 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))));
  diffuseColor.a *= 1.0 + lod * 0.35;
}
#include <alphatest_fragment>`,
    );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif',
    );
  };
  leafMat.customProgramCacheKey = () => 'leaf-cards';
  return leafMat;
}

export interface VegetationInput {
  heightAt(x: number, z: number): number;
  baidi: [number, number][];
  /** 白堤上不种树的区间（沿中线距离），即桥的位置 */
  gaps: [number, number][];
  /** 断桥西桥脚在白堤中线上的距离 */
  duanqiaoWestFoot: number;
  causewayHeight: number;
  /** 苏堤（1915）：两侧各一行小桑树（1912 年伐柳改种），桥头、碑亭旁几棵大柳树 */
  sudi?: { line: [number, number][]; gaps: [number, number][]; big: { x: number; z: number }[]; height: number };
  /** 不种树的空地（圆）：比如西泠桥和苏小小墓之间 */
  clearings?: { x: number; z: number; r: number }[];
}

export function createVegetation(o: VegetationInput): THREE.Group {
  const group = new THREE.Group();
  const leafMat = leafMaterial();
  const barkMat = barkMaterial(); // 共用树皮材质（userData.vege：自查时和树叶一起隐藏）

  const r = rng(2026);
  const slope = (x: number, z: number) =>
    Math.hypot(o.heightAt(x + 4, z) - o.heightAt(x - 4, z), o.heightAt(x, z + 4) - o.heightAt(x, z - 4)) / 8;
  // 成片的林子和空地：几百米尺度的斑块
  const grove = (x: number, z: number) =>
    0.5 + 0.5 * Math.sin(x / 210 + Math.sin(z / 170) * 1.7) * Math.cos(z / 190 + Math.sin(x / 260) * 1.3);

  const lists: Record<string, Placement[]> = { young: [], mid: [], big: [], broad: [], tall: [], willow: [], shrub: [], shrubFar: [] };

  // ---- 白堤：两排，间距 20–38 米（2026-11-30 用户要求加密一点），约六分之一是大树
  {
    const pts = o.baidi.map(([x, z]) => new THREE.Vector2(x, z));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const at = (s: number) => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1]);
      const p = pts[i - 1].clone().lerp(pts[i], t);
      const d = pts[i].clone().sub(pts[i - 1]).normalize();
      return { p, side: new THREE.Vector2(-d.y, d.x) };
    };
    const start = o.duanqiaoWestFoot + 12;
    for (const lateral of [-3, 3]) {
      for (let s = start + r() * 15; s < cum[cum.length - 1] - 10; s += 20 + r() * 18) {
        if (o.gaps.some(([a, b]) => s > a - 4 && s < b + 4)) continue;
        const { p, side } = at(s);
        const big = r() < 0.17;
        lists[big ? 'big' : 'young'].push({
          x: p.x + side.x * lateral, y: o.causewayHeight, z: p.y + side.y * lateral,
          scale: big ? 0.6 + r() * 0.3 : 0.8 + r() * 0.4, rot: r() * Math.PI * 2,
        });
      }
    }
  }

  // ---- 苏堤：两侧各一行小树，间距 6–9 米；桥上不种
  if (o.sudi) {
    const pts = o.sudi.line.map(([x, z]) => new THREE.Vector2(x, z));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const at = (s: number) => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1]);
      const d = pts[i].clone().sub(pts[i - 1]).normalize();
      return { p: pts[i - 1].clone().lerp(pts[i], t), side: new THREE.Vector2(-d.y, d.x) };
    };
    // 各种树混种，大树多、小树少（用户 2026-12-01：做各种不同的树，小树少一点、大树多一点）；间距 8–13 米
    const pick = (): [string, number] => {
      const u = r();
      if (u < 0.22) return ['big', 0.75 + r() * 0.35];
      if (u < 0.42) return ['willow', 0.8 + r() * 0.35];
      if (u < 0.58) return ['broad', 0.75 + r() * 0.35];
      if (u < 0.7) return ['tall', 0.8 + r() * 0.3];
      if (u < 0.82) return ['mid', 0.8 + r() * 0.3];
      return ['young', 0.6 + r() * 0.3];
    };
    for (const lateral of [-3.9, 3.9]) {
      for (let s = 10 + r() * 6; s < cum[cum.length - 1] - 10; s += 8 + r() * 5) {
        if (o.sudi.gaps.some(([a, b]) => s > a - 2 && s < b + 2)) continue;
        if (r() < 0.1) continue; // 偶尔缺一棵
        const { p, side } = at(s);
        const l = lateral + (r() - 0.5) * 0.8;
        const [kind, scale] = pick();
        lists[kind].push({ x: p.x + side.x * l, y: o.sudi.height - 0.05, z: p.y + side.y * l, scale, rot: r() * Math.PI * 2 });
      }
    }
    for (const b of o.sudi.big) lists.willow.push({ x: b.x, y: o.sudi.height - 0.1, z: b.z, scale: 0.85 + r() * 0.3, rot: r() * Math.PI * 2 });
  }

  // ---- 低地（孤山、沿岸、村落）：成片的大树和中等树，城里（湖东）少
  // 孤山（OSM 岛屿节点）：老照片里林木茂密，整座山都按成片的林子种
  const GUSHAN = { x: -889, z: 742, r: 420 };
  for (let x = -2200; x < 1500; x += 16) {
    for (let z = -1200; z < 2600; z += 16) {
      const px = x + r() * 16, pz = z + r() * 16;
      const y = o.heightAt(px, pz);
      const onGushan = Math.hypot(px - GUSHAN.x, pz - GUSHAN.z) < GUSHAN.r;
      if (y < 1.0 || (y > 12 && !onGushan)) continue;
      let p = onGushan ? 0.55 : 0.4 * Math.pow(grove(px, pz), 2);
      if (px > 350) p *= 0.25; // 湖东是杭州城
      if (r() > p) continue;
      const big = r() < 0.4;
      lists[big ? 'big' : 'mid'].push({ x: px, y: y - 0.2, z: pz, scale: 0.75 + r() * 0.5, rot: r() * Math.PI * 2 });
    }
  }

  // ---- 山上的五种树（2026-12-03）：另用一串随机数 rs，不动 r 的序列。
  // 1915 年山上树稀：大面积马尾松零散；海拔 35 米以下的山脚、山坳多苦槠、樟树、枫香；几个山坳成片毛竹 [推测]（docs/research/山上的树.md）
  const rs = rng(19150416);
  // 山上树的疏密：默认 3 倍（12-03 用户比较 1 倍和 3 倍后定"用 3 倍吧"；1 倍 = 照 1915 年老照片山上树稀）。?hilltrees=倍数 可临时调
  const hillK = Math.max(0, Number(new URLSearchParams(globalThis.location?.search ?? '').get('hilltrees') ?? 3) || 3);
  const species: Record<Species, Placement[]> = { pine: [], kuzhu: [], sweetgum: [], camphor: [], bamboo: [] };
  const bambooZone = (x: number, z: number) => 0.5 + 0.5 * Math.sin(x / 97 + Math.sin(z / 83) * 2.1) * Math.cos(z / 89 + Math.sin(x / 113) * 1.7);
  const speciesCell = (px: number, pz: number, y: number, sl: number) => {
    const g = grove(px, pz), low = y < 35, u = rs();
    if (low && sl < 0.5 && y < 70 && bambooZone(px, pz) > 0.9) { // 竹林：成片
      if (u < Math.min(0.9, 0.22 * hillK)) species.bamboo.push({ x: px, y: y - 0.2, z: pz, scale: 0.8 + rs() * 0.35, rot: rs() * Math.PI * 2 });
      return;
    }
    if (u > 0.022 * hillK * (1 - sl) * (0.5 + g)) return;
    const v = rs();
    const kind: Species = low ? (v < 0.3 ? 'pine' : v < 0.6 ? 'kuzhu' : v < 0.8 ? 'camphor' : 'sweetgum') : (v < 0.7 ? 'pine' : v < 0.9 ? 'kuzhu' : 'sweetgum');
    species[kind].push({ x: px, y: y - 0.3, z: pz, scale: 0.72 + rs() * 0.5, rot: rs() * Math.PI * 2 });
  };

  // ---- 山上：近处（2.5 公里内）灌木密、零星小树；远处灌木放大、稀疏，只负责远看的质感
  for (let x = -2800; x < 2000; x += 8) {
    for (let z = -2000; z < 2800; z += 8) {
      const px = x + r() * 8, pz = z + r() * 8;
      const y = o.heightAt(px, pz);
      if (y < 10 || Math.hypot(px - GUSHAN.x, pz - GUSHAN.z) < GUSHAN.r) continue;
      const sl = slope(px, pz);
      if (sl > 0.9) continue; // 陡处露岩
      const u = r();
      // 山上的树换成五种（2026-12-03 用户："先换西湖周边能看清的近山，我看一下效果"；样板 design/trees.html）：
      // 原来这里种 mid（缩到 0.5–0.9），现在不种了，但 r() 照样取两次——这串随机数后面还要种灌木、远处的灌木，次数一变全场都变（P04、T03）
      speciesCell(px, pz, y, sl);
      if (u < 0.012 * (1 - sl)) {
        r(); r();
      } else if (u < 0.3 * (0.4 + 0.6 * grove(px, pz)) * (1 - sl * 0.7)) {
        lists.shrub.push({ x: px, y: y - 0.3, z: pz, scale: 0.7 + r() * 0.8, rot: r() * Math.PI * 2 });
      }
    }
  }
  for (let x = -7000; x < 3000; x += 22) {
    for (let z = -3000; z < 8000; z += 22) {
      if (x > -2800 && x < 2000 && z > -2000 && z < 2800) continue;
      const px = x + r() * 22, pz = z + r() * 22;
      const y = o.heightAt(px, pz);
      if (y < 10 || slope(px, pz) > 0.9) continue;
      if (r() > 0.35 * (0.3 + 0.7 * grove(px, pz))) continue;
      lists.shrubFar.push({ x: px, y: y - 0.5, z: pz, scale: 2 + r() * 1.5, rot: r() * Math.PI * 2 });
    }
  }

  for (const k of Object.keys(lists)) {
    lists[k] = lists[k].filter((p) => !(o.clearings ?? []).some((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.r));
  }

  const add = (shape: TreeShape, list: Placement[], seedBase: number, castShadow: boolean, tint: () => THREE.Color) => {
    const buckets: Placement[][] = Array.from({ length: VARIANTS }, () => []);
    list.forEach((p, i) => buckets[i % VARIANTS].push(p));
    buckets.forEach((items, vi) => {
      if (!items.length) return;
      const { trunk, leaves } = buildTree(shape, seedBase + vi * 101, 'low');
      const leafMesh = new THREE.InstancedMesh(leaves, leafMat, items.length);
      const trunkMesh = trunk ? new THREE.InstancedMesh(trunk, barkMat, items.length) : null;
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
      items.forEach((p, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot);
        sc.setScalar(p.scale);
        m.compose(pos.set(p.x, p.y, p.z), q, sc);
        leafMesh.setMatrixAt(i, m);
        leafMesh.setColorAt(i, tint());
        trunkMesh?.setMatrixAt(i, m);
      });
      for (const mesh of [leafMesh, trunkMesh]) {
        if (!mesh) continue;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
    });
  };

  const green = () => new THREE.Color().setHSL(0.22 + r() * 0.06, 0.3 + r() * 0.2, 0.75 + r() * 0.2);
  const olive = () => new THREE.Color().setHSL(0.14 + r() * 0.06, 0.2 + r() * 0.15, 0.55 + r() * 0.2);
  add(SHAPES.young, lists.young, 11, true, green);
  add(SHAPES.big, lists.big, 23, true, green);
  add(SHAPES.mid, lists.mid, 37, true, green);
  add(SHAPES.broad, lists.broad, 79, true, green);
  add(SHAPES.tall, lists.tall, 83, true, () => new THREE.Color().setHSL(0.24 + r() * 0.05, 0.25 + r() * 0.15, 0.7 + r() * 0.15));
  add(SHAPES.willow, lists.willow, 97, true, () => new THREE.Color().setHSL(0.2 + r() * 0.04, 0.45 + r() * 0.2, 0.8 + r() * 0.15));
  add(SHAPES.shrub, lists.shrub, 51, true, olive);
  add(SHAPES.shrub, lists.shrubFar, 67, false, olive);

  // 山上五种树：每种 3 个变体，实例化；竹竿用竹竿材质，叶片各自的贴图；每棵叶色略有深浅
  {
    const culmTex = bambooCulmTexture(); culmTex.wrapS = culmTex.wrapT = THREE.RepeatWrapping;
    const culmMat = new THREE.MeshStandardMaterial({ map: culmTex, roughness: 0.6, metalness: 0, userData: { vege: true, envScale: 0.5 } });
    (Object.keys(species) as Species[]).forEach((kind, ki) => {
      const list = species[kind].filter((p) => !(o.clearings ?? []).some((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.r));
      const lm = createLeafMaterial(0xffffff, speciesLeafTexture(kind));
      const buckets: Placement[][] = Array.from({ length: VARIANTS }, () => []);
      list.forEach((p, i) => buckets[i % VARIANTS].push(p));
      buckets.forEach((items, vi) => {
        if (!items.length) return;
        const { trunk, leaves } = buildSpeciesTree(kind, 3000 + ki * 97 + vi * 13, { detail: 'low' });
        const leafMesh = new THREE.InstancedMesh(leaves, lm, items.length), trunkMesh = new THREE.InstancedMesh(trunk, kind === 'bamboo' ? culmMat : barkMat, items.length);
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color();
        items.forEach((p, i) => {
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot); sc.setScalar(p.scale);
          m.compose(pos.set(p.x, p.y, p.z), q, sc);
          leafMesh.setMatrixAt(i, m); trunkMesh.setMatrixAt(i, m);
          leafMesh.setColorAt(i, col.setHSL(0.25, 0.1, 0.86 + rs() * 0.14));
        });
        for (const mesh of [leafMesh, trunkMesh]) { mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); mesh.name = `山上的树·${kind}`; group.add(mesh); }
      });
    });
    console.info('[植被] 山上五种树', JSON.stringify(Object.fromEntries(Object.entries(species).map(([k, v]) => [k, v.length]))));
  }

  // ---- 远处的山（2026-12-03 用户："先做远处的山一起做了吧"→"只有几 MB 那我没意见，你就做吧"）：近山以外分两档，同一套树种规矩。
  // 中景（离近山边界 2.5 公里内）：简化 3D 树（'far'：叶片约三成、不画树干），按 2.5 公里一块分组，看不见的块整块跳过；
  // 远景（更远）：每棵一张正对镜头的树影贴片（两个三角形）。都不投影子。另用一串随机数 rf，不动 r、rs
  {
    const rf = rng(19150417), NB = { x0: -2800, x1: 2000, z0: -2000, z1: 2800 }, MID = 2500, TILE = 2500;
    const pick = (low: boolean, v: number): Species => (low ? (v < 0.3 ? 'pine' : v < 0.6 ? 'kuzhu' : v < 0.8 ? 'camphor' : 'sweetgum') : (v < 0.7 ? 'pine' : v < 0.9 ? 'kuzhu' : 'sweetgum'));
    const midTiles = new Map<string, Record<Species, Placement[]>>();
    const farL: Record<Species, Placement[]> = { pine: [], kuzhu: [], sweetgum: [], camphor: [], bamboo: [] };
    let nMid = 0, nFar = 0;
    for (let x = -7000; x < 4000; x += 22) for (let z = -3000; z < 8000; z += 22) {
      if (x > NB.x0 && x < NB.x1 && z > NB.z0 && z < NB.z1) continue;
      const px = x + rf() * 22, pz = z + rf() * 22, u = rf(), v = rf(), sc = 0.72 + rf() * 0.5, rot = rf() * Math.PI * 2;
      const y = o.heightAt(px, pz);
      if (y < 10) continue;
      const sl = slope(px, pz);
      if (sl > 0.9) continue;
      const d = Math.hypot(Math.max(NB.x0 - px, 0, px - NB.x1), Math.max(NB.z0 - pz, 0, pz - NB.z1)), mid = d < MID, low = y < 35;
      let kind: Species | null = null;
      if (low && sl < 0.5 && bambooZone(px, pz) > 0.92) { if (u < (mid ? 0.5 : 0.35)) kind = 'bamboo'; }
      else if (u < (mid ? 0.16 : 0.12 * Math.max(0.4, 1 - (d - MID) / 6000)) * (hillK / 3) * (1 - sl) * (0.5 + grove(px, pz))) kind = pick(low, v);
      if (!kind) continue;
      if ((o.clearings ?? []).some((c) => Math.hypot(px - c.x, pz - c.z) < c.r)) continue;
      const p: Placement = { x: px, y: y - 0.3, z: pz, scale: sc, rot };
      if (mid) {
        const key = `${Math.floor(px / TILE)},${Math.floor(pz / TILE)}`;
        if (!midTiles.has(key)) midTiles.set(key, { pine: [], kuzhu: [], sweetgum: [], camphor: [], bamboo: [] });
        midTiles.get(key)![kind].push(p); nMid++;
      } else { farL[kind].push(p); nFar++; }
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), scv = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color();
    const fill = (mesh: THREE.InstancedMesh, items: Placement[], rotate: boolean, bright = 1) => {
      items.forEach((it, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotate ? it.rot : 0); scv.setScalar(it.scale);
        mesh.setMatrixAt(i, m.compose(pos.set(it.x, it.y, it.z), q, scv));
        mesh.setColorAt(i, col.setHSL(0.25, 0.1, 0.84 + rf() * 0.16).multiplyScalar(bright));
      });
      mesh.castShadow = false; mesh.receiveShadow = false; mesh.computeBoundingSphere(); group.add(mesh);
    };
    // 中景：每块每种一组叶片、一组树干（变体按块轮换）
    const midLeaf = Object.fromEntries((Object.keys(farL) as Species[]).map((k) => [k, createLeafMaterial(0xffffff, speciesLeafTexture(k))])) as Record<Species, THREE.MeshStandardMaterial>;
    const midGeo = new Map<string, { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry }>();
    const culmTexMid = bambooCulmTexture(); culmTexMid.wrapS = culmTexMid.wrapT = THREE.RepeatWrapping;
    const culmMatMid = new THREE.MeshStandardMaterial({ map: culmTexMid, roughness: 0.6, metalness: 0, userData: { vege: true, envScale: 0.5 } });
    let ti = 0;
    for (const [key, L] of midTiles) {
      for (const kind of Object.keys(L) as Species[]) {
        if (!L[kind].length) continue;
        const gk = kind + (ti % 3);
        if (!midGeo.has(gk)) midGeo.set(gk, buildSpeciesTree(kind, 4000 + (ti % 3) * 17 + kind.length, { detail: 'far' }));
        const g = midGeo.get(gk)!;
        const mesh = new THREE.InstancedMesh(g.leaves, midLeaf[kind], L[kind].length); mesh.name = `中景树·${key}·${kind}`;
        fill(mesh, L[kind], true);
        // 树干（12-03 用户："你画的许多树木没有树干"——原来中景只画叶片）：同一批位置，fill 里的随机数要和叶片那次一样，先存起来再复用
        const tm = new THREE.InstancedMesh(g.trunk, kind === 'bamboo' ? culmMatMid : barkMat, L[kind].length); tm.name = `中景树干·${key}·${kind}`;
        for (let i = 0; i < L[kind].length; i++) { const mm = new THREE.Matrix4(); mesh.getMatrixAt(i, mm); tm.setMatrixAt(i, mm); }
        tm.castShadow = false; tm.receiveShadow = false; tm.computeBoundingSphere(); group.add(tm);
      }
      ti++;
    }
    // 远景：贴片，正对镜头（顶点着色器里按实例中心在视空间展开：横向 = 屏幕右、竖向 = 世界向上）
    for (const kind of Object.keys(farL) as Species[]) {
      if (!farL[kind].length) continue;
      const mat = billboardTreeMaterial(kind);
      const mesh = new THREE.InstancedMesh(speciesBillboardGeometry(kind), mat, farL[kind].length); mesh.name = `远景树贴片·${kind}`;
      fill(mesh, farL[kind], false, 1.45); // 贴片比中景的 3D 树暗（贴图下半压暗、法线朝上），调亮接上
      mesh.frustumCulled = false; // 贴片在着色器里展开，包围球按原几何算不准；整片远景两三万个三角形，不剔也便宜
    }
    console.info('[植被] 远处的山', JSON.stringify({ 中景: nMid, 中景块: midTiles.size, 远景: nFar, 远景各种: Object.fromEntries(Object.entries(farL).map(([k, v]) => [k, v.length])) }));
  }

  console.info('[植被]', Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.length])));
  return group;
}

/** 西桥脚北侧的大枯树（1911 年两张照片里都有）。位置 [推测] */
export function createDeadTree(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    buildDeadTree(13, 7),
    barkMaterial(), // 枯树也用树皮材质
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

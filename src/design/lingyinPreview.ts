import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCanalWater, setReflectionSky } from '../scene/water';
import { createLingyin, lingyinFrame, lingyinGround, lingyinWaterTris, type LingyinData } from '../landmarks/lingyin';
import { setupPage } from './pageKit';
import { createTerrainPatch, createGrassTufts, gridSampler, mudPatches, type HeightGrid } from './terrainPatch';
import { installCoplanar } from './coplanarCheck';
import ly from '../../data/features/lingyin.json';

/**
 * 灵隐寺（约 1915）设计稿预览页（design/lingyin.html，2026-12-04；不进 3D 大图）。
 * 用户："方法是先打地基，然后做建筑。"——?mode=foundation 只看地基（台地、台基、甬道、台阶、墙基、溪岸），默认 full 放上建筑。
 * 地形：主场景 heightAt 每 10 米取样（lingyin.json 的 terrain），插值成 2 米网格，台地、路、溪按 lingyinGround 改；冷泉溪用西湖同一套反光倒影水。
 * ?view=front|bird|top|axis|court|hall|stream|gate|side；?labels=0；?cam=x,y,z,tx,ty,tz（世界坐标）
 */
const K = setupPage();
const { scene, atmo, label, labels, V, query } = K;
const D = ly as unknown as LingyinData & { terrain: HeightGrid };
const mode = query.get('mode') === 'foundation' ? 'foundation' : 'full'; // 默认放上建筑；?mode=foundation 只看地基
const F = lingyinFrame(D);
const natural = gridSampler(D.terrain);
const GR = lingyinGround(D, natural);
const stone = new THREE.MeshStandardMaterial({ color: '#5f5b53', roughness: 0.95 }); // 浅了在太阳下发白

// 地形（世界坐标网格）：草、林、岩、泥按位置混。寺里台地底下压在台面下；飞来峰（溪南）林地、陡处露岩；路边、溪边露泥
const box = { x0: -5080, x1: -4580, z0: 1860, z1: 2290 };
const splat = (x: number, z: number, h: number): [number, number, number, number] => {
  const [lx, lz] = F.toLocal(x, z);
  const slope = Math.hypot(GR.terrain(...F.toLocal(x + 1, z)) - GR.terrain(...F.toLocal(x - 1, z)), GR.terrain(...F.toLocal(x, z + 1)) - GR.terrain(...F.toLocal(x, z - 1))) / 2;
  const rock = Math.max(0, Math.min(1, (slope - 0.6) * 1.6));
  if (h < D.waterY) return [0, 0, 0.3, 0.7];
  const south = lz < -60, inTemple = Math.abs(lx) < 48 && lz > -36 && lz < 136;
  const mud = Math.abs(lz + 40) < 4.5 || inTemple ? 0.55 : 0.1;
  const forest = south ? 0.75 : lz > 120 || Math.abs(lx) > 60 ? 0.6 : 0.2;
  const mud2 = Math.max(mud, 0.55 * mudPatches(x, z)); // 草地上自然露泥（多尺度噪声）
  const g = Math.max(0, 1 - forest - mud2);
  return [g * (1 - rock), forest * (1 - rock), rock, mud2 * (1 - rock)];
};
scene.add(await createTerrainPatch({ box, cell: 2, height: (x, z) => GR.terrain(...F.toLocal(x, z)), splat }));

const site = createLingyin(D, { stone, ground: GR.ground, terraceY: GR.terraceY }, mode);
scene.add(site);
{ // 草丛（第三轮"草地质感"，和刘庄页同一套）：寺外草地、飞来峰脚；寺里铺石板的台地、路、溪、陡坡不长
  const weight = (x: number, z: number) => {
    const [lx, lz] = F.toLocal(x, z), h = GR.terrain(lx, lz);
    if (h < D.waterY + 0.6) return 0;
    if (D.terraces.some((t) => lx > t.x0 - 0.5 && lx < t.x1 + 0.5 && lz > t.z0 - 0.5 && lz < t.z1 + 0.5)) return 0;
    if (Math.abs(lz + 40) < 3.2 || (Math.abs(lx) < 6 && lz > -40 && lz < -33)) return 0; // 寺前路、门前路
    const sl = Math.abs(GR.terrain(lx + 1, lz) - GR.terrain(lx - 1, lz)) + Math.abs(GR.terrain(lx, lz + 1) - GR.terrain(lx, lz - 1));
    return sl > 1.6 ? 0.15 : (1 - 0.8 * mudPatches(x, z)) * (lz < -60 ? 0.5 : 1);
  };
  scene.add(createGrassTufts({ box: { x0: -4990, x1: -4630, z0: 1900, z1: 2240 }, count: 40000, weight, height: (x, z) => GR.terrain(...F.toLocal(x, z)) }));
}

// 飞来峰北坡的石灰岩露头（布景）[推测]：灰白石灰岩，表面多尺度起伏、竖向溶蚀纹，缝里压暗；石头上、石缝里长灌木、小树
{ const g = new THREE.Group(); g.name = '飞来峰石';
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#4e4c46', roughness: 0.97 }); // 顶点色只管缝里压暗；底色给灰白石灰岩（只靠顶点色时太阳下发白）
  const bushMat = new THREE.MeshStandardMaterial({ color: '#2f4220', roughness: 1 });
  let sd = 5; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const bushes: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 34; k++) {
    const lx = -150 + r() * 300, lz = -68 - r() * 55, [x, z] = F.toWorld(lx, lz), geo = new THREE.IcosahedronGeometry(1, 4), p = geo.getAttribute('position'), col: number[] = [];
    const sx = 2.5 + r() * 5, sy = 1.6 + r() * 3.5, sz = 2 + r() * 4, ph = r() * 10;
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
      const n = 1 + 0.22 * Math.sin(X * 3.1 + ph) * Math.cos(Z * 2.7 + ph) + 0.12 * Math.sin(X * 7.3 + Y * 5.1 + ph) + 0.06 * Math.sin(Y * 17 + X * 3) /* 竖向溶蚀纹 */;
      p.setXYZ(i, X * sx * n, Math.max(Y, -0.3) * sy * n, Z * sz * n);
      const cav = 0.5 + 0.5 * Math.sin(X * 7.3 + Y * 5.1 + ph), v = 0.55 + 0.3 * cav - (Y < 0 ? 0.2 : 0) + (Y > 0.6 ? 0.1 : 0); // 凸处亮、缝里暗、底部发暗
      col.push(v * 1.0, v * 0.98, v * 0.92);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, rockMat), gy = GR.terrain(lx, lz); m.position.set(x, gy - 0.4, z); m.rotation.y = r() * 6; m.castShadow = m.receiveShadow = true; g.add(m);
    for (let b = 0; b < 3 + Math.floor(r() * 4); b++) { // 石头顶上、边上的灌丛
      const a = r() * Math.PI * 2, rr = 0.4 + r() * 0.7, bx = x + Math.cos(a) * sx * rr, bz = z + Math.sin(a) * sz * rr, s2 = 0.6 + r() * 1.1;
      bushes.push(new THREE.IcosahedronGeometry(s2, 1).scale(1, 0.75, 1).translate(bx, gy - 0.4 + sy * (1 - rr * 0.8) * 0.9 + s2 * 0.4, bz));
    }
  }
  g.add(new THREE.Mesh(mergeGeometries(bushes.map((q) => { q.deleteAttribute('uv'); return q; })), bushMat));
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g); }

const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
setReflectionSky(atmo.sky.material as THREE.ShaderMaterial);
const LAYER = 3;
const water = createCanalWater(lingyinWaterTris(D), { normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42'), layer: LAYER, near: () => true });
scene.add(water);

// 名字牌（本地坐标 → 世界）
const L = (text: string, lx: number, lz: number, up: number, size = 1.8) => { const [x, z] = F.toWorld(lx, lz); label(text, x, GR.ground(lx, lz) + up, z, size); };
L('天王殿', 0, 0, mode === 'full' ? 19 : 4);
L('大雄宝殿（三重檐）', 0, 85, mode === 'full' ? 31 : 5);
L('罗汉堂', 67, 110, mode === 'full' ? 15 : 3);
L('中院', 0, 40, 3);
L('门前广场', 0, -27.5, 2.5);
L('寺前路', -80, -40, 2.5);
L('冷泉溪', 20, -54, 2);
L('冷泉亭', D.lengquan.x, D.lengquan.z, mode === 'full' ? 9 : 3.5);
L('壑雷亭', D.helei.x, D.helei.z, mode === 'full' ? 9 : 3);
L('春淙亭、回龙桥', D.chuncong.x, D.chuncong.z, mode === 'full' ? 11 : 3);
L('理公塔', D.ligong.x, D.ligong.z, mode === 'full' ? 11 : 3);
L('头山门', D.gate.x, D.gate.z, mode === 'full' ? 10 : 3);
L('经幢', 15, -27, mode === 'full' ? 12 : 3, 1.4);
L('石塔', 20, 57, mode === 'full' ? 13 : 3, 1.4);
L('东配房', -38, 41, 8); L('西配房', 38, 41, 8);
L('联灯阁', 0, 148, mode === 'full' ? 16 : 3); L('库房', -31, 148, mode === 'full' ? 9 : 3); L('方丈楼', 31, 148, mode === 'full' ? 12 : 3); L('客堂', -28, 121, 8); L('禅堂', 28, 121, 8); L('后院高台', 0, 175, 3); L('西小门', 80, -33.5, 6); L('东墙', -140, 20, 7);
L('飞来峰', 0, -130, 40, 3);
labels.visible = query.get('labels') !== '0';

const [cx, cz] = F.toWorld(0, 30);
K.light(V(cx, 60, cz), 260);
scene.traverse((o) => { if (o !== water && o !== labels && !labels.children.includes(o as THREE.Sprite)) o.layers.enable(LAYER); });
installCoplanar(site);
(window as unknown as { __site: THREE.Object3D; __scene: THREE.Scene }).__site = site; (window as unknown as { __scene: THREE.Scene }).__scene = scene;

// 机位：本地坐标写，换成世界
const C = (lx: number, ly: number, lz: number, tx: number, ty: number, tz: number): [THREE.Vector3, THREE.Vector3] => { const [a, b] = F.toWorld(lx, lz), [c2, d2] = F.toWorld(tx, tz); return [V(a, ly, b), V(c2, ty, d2)]; };
const Y = D.Y0;
K.views({
  front: C(-30, Y + 14, -95, 0, Y + 4, 10), // 溪南（飞来峰脚）往北看寺前、天王殿
  bird: C(-140, Y + 110, -120, 0, Y, 50),
  top: C(0, Y + 330, 30.01, 0, Y, 30),
  axis: C(0, Y + 3.5, -46, 0, Y + 6, 20), // 寺前路上顺中轴看天王殿大台阶
  court: C(-8, Y + 5, 20, 0, Y + 10, 85), // 中院往北看大殿
  hall: C(-30, Y + 9, 58, 0, Y + 12, 85), // 大殿东南角
  rail: C(-14, Y + 5.5, 60, 0, Y + 6.5, 70), // 大殿台地石栏、香炉
  stream: C(-70, Y + 2.5, -46, 40, Y + 1, -56), // 路上往西看溪、冷泉亭、春淙亭
  gate: C(-175, Y + 5, -48, -120, Y + 3, -38), // 头山门东面
  side: C(110, Y + 30, 60, 30, Y + 4, 60), // 西面高处看罗汉堂、西配房
  road: C(-30, Y + 2.2, -44, 10, Y, -39), // 寺前路近看
  back: C(-30, Y + 24, 95, 0, Y + 12, 150), // 大殿东北角高处往后看：殿后院、联灯阁院、后院高台
  rear: C(0, Y + 9, 126, 0, Y + 15, 150), // 殿后院台阶上看联灯阁
  rocks: C(-20, Y + 6, -55, 20, Y + 6, -95), // 溪边往南看飞来峰北坡的石灰岩
  walls: C(-175, Y + 30, -90, -40, Y, 40), // 东南高处看一圈院墙：溪边长墙、头山门、东墙
  westgate: C(80, Y + 4, -48, 80, Y + 3, -30), // 寺前路上看西小门
  backhill: C(-60, Y + 30, 150, 0, Y + 14, 185), // 东边高处看后院高台接后山
  grass: C(-100, Y + 3, -20, -80, Y + 1, 10), // 寺东草地近景（离地 3 米）
}, 'front');
K.run(() => {});

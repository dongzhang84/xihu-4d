/**
 * 杭州城绿化（2026-12-03 用户："弄完之后开始加入绿化"）。
 * 树的位置在 cityHouses.ts 里算（它有占用网格、院落、菜地、河街），这里只负责画：同一树种 3 个变体，同一变体一次画（InstancedMesh）。
 * - 河街靠水一侧垂柳；约四分之一的院子里一棵树（叶片少一些的城里小树）；菜地、空地边成丛的树；
 *   新市场新路两边的树苗（照片《新市场新路基》）；旗营临湖一带两排密树（用户给的老照片）。
 * - 树叶、树干都在 HOUSE_LAYER：只有最近一层级联阴影画它们的影子（同院落，P02）。
 */
import * as THREE from 'three';
import { buildTree, SHAPES, type TreeShape } from '../generators/tree';
import { leafMaterial } from '../scene/vegetation';
import { HOUSE_LAYER } from './cityHouses';

export type CityTreeKind = 'yard' | 'willow' | 'mid' | 'big' | 'broad' | 'sapling';
export interface CityTreeSpot { x: number; y: number; z: number; kind: CityTreeKind; scale: number }

const CITY_SHAPES: Record<CityTreeKind, TreeShape> = {
  // 院子里的树：七八米，叶片数比山上的少四分之一（两万个院落、几千棵，省三角形）
  yard: { ...SHAPES.mid, height: 7, crownRadius: 2.6, cards: 52, cardSize: 2.1 },
  willow: { ...SHAPES.willow, cards: 90 },
  mid: { ...SHAPES.mid, cards: 50 },
  big: SHAPES.big,
  broad: { ...SHAPES.broad, cards: 60 },
  // 树苗：两三米高的细树（照片里新路边插的）
  sapling: { ...SHAPES.young, height: 3.2, crownRadius: 0.9, cards: 14, cardSize: 0.8, trunkRadius: 0.05 },
};

export function buildCityTrees(spots: CityTreeSpot[]): { group: THREE.Group; stats: Record<string, number> } {
  const grp = new THREE.Group();
  grp.name = '杭州城树木';
  const bark = new THREE.MeshStandardMaterial({ color: '#4a3f35', roughness: 0.95, metalness: 0, userData: { vege: true } });
  const leaf = leafMaterial();
  let sd = 1915; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const stats: Record<string, number> = {};
  for (const kind of Object.keys(CITY_SHAPES) as CityTreeKind[]) {
    const list = spots.filter((s) => s.kind === kind);
    stats[kind] = list.length;
    if (!list.length) continue;
    for (let v = 0; v < 3; v++) {
      const items = list.filter((_, i) => i % 3 === v);
      if (!items.length) continue;
      const { trunk, leaves } = buildTree(CITY_SHAPES[kind], 500 + v * 101 + kind.length * 7);
      const lm = new THREE.InstancedMesh(leaves, leaf, items.length);
      const tm = trunk ? new THREE.InstancedMesh(trunk, bark, items.length) : null;
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      items.forEach((s, i) => {
        m.compose(p.set(s.x, s.y, s.z), q.setFromAxisAngle(up, r() * Math.PI * 2), sc.setScalar(s.scale));
        lm.setMatrixAt(i, m); tm?.setMatrixAt(i, m);
        lm.setColorAt(i, kind === 'willow' ? new THREE.Color().setHSL(0.2 + r() * 0.04, 0.45 + r() * 0.2, 0.8 + r() * 0.15) : new THREE.Color().setHSL(0.22 + r() * 0.07, 0.32 + r() * 0.2, 0.3 + r() * 0.16)); // 比山上的树深：城里地面、白墙亮，树叶同样颜色发白发薄（12-03 截图，阳光下亮部被压扁，要压到 0.3–0.46）
      });
      for (const mesh of [lm, tm]) {
        if (!mesh) continue;
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        mesh.layers.set(HOUSE_LAYER);
        mesh.name = `城里的树 ${kind}`;
        grp.add(mesh);
      }
    }
  }
  return { group: grp, stats };
}

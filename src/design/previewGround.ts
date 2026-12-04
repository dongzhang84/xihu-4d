import * as THREE from 'three';
import { createSplatMaterial } from '../scene/terrain';
import { loadTiled } from '../scene/textures';

/**
 * 设计稿页面的地面用主地图同一套地形材质（草、林地、岩石、泥四张贴图混合；2026-12-04 用户："草质感还是这么假"——原来是一块平涂的绿色）。
 * 地表权重：整平过的庙院、园子里只有草，近湖面的地方混泥（同主地图 terrain.ts 的规则、同 yuewangPlace.ts 局部地面）。
 */
export async function previewGroundMaterial(): Promise<THREE.MeshStandardMaterial> {
  const [grass, forest, rock, mud] = await Promise.all(['grass', 'forest', 'rock', 'mud'].map((n) => loadTiled(`textures/ground/${n}.jpg`, 1)));
  return createSplatMaterial({ grass, forest, rock, mud });
}

/** 给预览地面加 splat、color 两个属性（主地形材质要用） */
export function addGroundAttributes(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute, n = pos.count, splat = new Float32Array(n * 4), col = new Float32Array(n * 3);
  const sm = THREE.MathUtils.smoothstep;
  for (let k = 0; k < n; k++) {
    const y = pos.getY(k), mud = 1 - sm(y, 0.4, 1.1);
    splat.set([1 - mud, 0, 0, mud], 4 * k);
    const c = 0.86 + 0.08 * Math.sin(pos.getX(k) / 37) * Math.cos(pos.getZ(k) / 29); // 宏观明暗（同主地图的斑块，幅度小）
    col.set([c, c, c], 3 * k);
  }
  g.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

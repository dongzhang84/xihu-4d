import * as THREE from 'three';

const loader = new THREE.TextureLoader();
let maxAniso = 8;

export function setMaxAnisotropy(n: number) {
  maxAniso = n;
}

/**
 * 读一张可平铺的贴图。颜色贴图按 sRGB，法线等数据贴图按线性。
 * 场景里的 UV 一律以米为单位，所以 repeat = 1 / 贴图对应的边长（米）。
 */
export async function loadTiled(path: string, tileMeters: number, srgb = true): Promise<THREE.Texture> {
  const t = await loader.loadAsync(`${import.meta.env.BASE_URL}${path}`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tileMeters, 1 / tileMeters);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

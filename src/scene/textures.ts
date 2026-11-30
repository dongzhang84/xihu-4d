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

/** 白堤正中的石板路：长条石板顺着路铺，接缝深色。用画布现画，不用下载。 */
export function slabTexture(): THREE.CanvasTexture {
  const W = 128, H = 1024; // u 横向 0.6 米，v 纵向 9.6 米（约 8 块石板）
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3d3b36';
  g.fillRect(0, 0, W, H);
  let y = 0;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  while (y < H) {
    const len = 90 + rnd() * 60;
    const shade = 120 + rnd() * 30;
    g.fillStyle = `rgb(${shade},${shade - 3},${shade - 10})`;
    g.fillRect(4, y + 3, W - 8, Math.min(len, H - y) - 6);
    // 表面斑驳
    for (let k = 0; k < 40; k++) {
      const v = shade + (rnd() - 0.5) * 40;
      g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.35)`;
      g.fillRect(4 + rnd() * (W - 16), y + rnd() * len, 2 + rnd() * 10, 2 + rnd() * 10);
    }
    y += len;
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  t.repeat.set(1 / 0.6, 1 / 9.6);
  return t;
}

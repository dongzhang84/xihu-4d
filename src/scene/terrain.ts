import * as THREE from 'three';

export interface TerrainMeta {
  nx: number;
  nz: number;
  x0: number;
  z0: number;
  cell: number;
  unit: number;
}

export interface Terrain {
  mesh: THREE.Mesh;
  meta: TerrainMeta;
  /** 本地坐标 (x, z) 处的地面高度（米，相对湖面），双线性插值 */
  heightAt(x: number, z: number): number;
}

// 配色：低饱和，接近手工上色的老照片
const C_SHORE = new THREE.Color('#77745f');
const C_FIELD = new THREE.Color('#7d8669');
const C_FOREST = new THREE.Color('#56644d');
const C_HIGH = new THREE.Color('#5d6655');
const C_ROCK = new THREE.Color('#7a756a');

export async function loadTerrain(base: string): Promise<Terrain> {
  const meta: TerrainMeta = await (await fetch(`${base}data/terrain.json`)).json();
  const buf = await (await fetch(`${base}data/terrain.bin`)).arrayBuffer();
  const raw = new Int16Array(buf);
  const { nx, nz, x0, z0, cell, unit } = meta;
  const h = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) h[i] = raw[i] * unit;

  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const c = new THREE.Color();
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const y = h[k];
      pos[3 * k] = x0 + i * cell;
      pos[3 * k + 1] = y;
      pos[3 * k + 2] = z0 + j * cell;
      // 坡度
      const hx = h[j * nx + Math.min(i + 1, nx - 1)] - h[j * nx + Math.max(i - 1, 0)];
      const hz = h[Math.min(j + 1, nz - 1) * nx + i] - h[Math.max(j - 1, 0) * nx + i];
      const slope = Math.hypot(hx, hz) / (2 * cell);
      if (y < 0.6) c.copy(C_SHORE);
      else if (y < 12) c.copy(C_FIELD).lerp(C_FOREST, THREE.MathUtils.smoothstep(y, 4, 12) * 0.5);
      else c.copy(C_FOREST).lerp(C_HIGH, THREE.MathUtils.smoothstep(y, 60, 250));
      c.lerp(C_ROCK, THREE.MathUtils.smoothstep(slope, 0.5, 1.0) * 0.6);
      // 一点随机明暗，避免大片死板
      const n = 0.94 + 0.12 * fract(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453);
      col[3 * k] = c.r * n;
      col[3 * k + 1] = c.g * n;
      col[3 * k + 2] = c.b * n;
    }
  }
  const index = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let t = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
      index[t++] = a; index[t++] = d; index[t++] = b;
      index[t++] = b; index[t++] = d; index[t++] = e;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true }));

  function heightAt(x: number, z: number): number {
    const fx = THREE.MathUtils.clamp((x - x0) / cell, 0, nx - 1.001);
    const fz = THREE.MathUtils.clamp((z - z0) / cell, 0, nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const k = j * nx + i;
    return h[k] * (1 - u) * (1 - v) + h[k + 1] * u * (1 - v) + h[k + nx] * (1 - u) * v + h[k + nx + 1] * u * v;
  }

  return { mesh, meta, heightAt };
}

function fract(v: number) {
  return v - Math.floor(v);
}

/** 高度场范围以外的平地，一直铺到雾里，免得看见地形的边。中间挖掉高度场那一块。 */
export function createOuterGround(meta: TerrainMeta, color: THREE.Color): THREE.Mesh {
  const W = 60000;
  const x1 = meta.x0 + meta.cell * (meta.nx - 1);
  const z1 = meta.z0 + meta.cell * (meta.nz - 1);
  const shape = new THREE.Shape([
    new THREE.Vector2(-W, -W), new THREE.Vector2(W, -W), new THREE.Vector2(W, W), new THREE.Vector2(-W, W),
  ]);
  // Shape 在 xy 平面，转到 xz 平面时 y → -z
  shape.holes.push(new THREE.Path([
    new THREE.Vector2(meta.x0, -meta.z0), new THREE.Vector2(meta.x0, -z1),
    new THREE.Vector2(x1, -z1), new THREE.Vector2(x1, -meta.z0),
  ]));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.92, color }));
  mesh.position.y = 0.8;
  return mesh;
}

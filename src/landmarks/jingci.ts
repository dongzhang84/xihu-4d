import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { slabTexture } from '../generators/courtyard';

/**
 * 净慈寺地基轮廓（2026-12-03 第一步，只勾范围）：按 1937 年地图的院落轮廓，
 * 沿边砌一圈贴地条石边，里面铺一层顺地面起伏的石板地。地形不动；各进台地高度留到 3D 设计。
 * 见 data/features/jingcisi.json、docs/调研/净慈寺.md。
 */
export interface JingciData {
  footprint: { ring: [number, number][]; eastBlock: [number, number][]; axis: [number, number][] };
}

function inside(x: number, z: number, ring: [number, number][]) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** 多边形里按 1 米格子铺贴地面片（格子中心在多边形里才铺），离地 15 厘米（地形网格的三角剖分和 heightAt 双线性插值差几厘米，太低会被草地顶穿） */
function drape(ring: [number, number][], heightAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const pos: number[] = [], uv: number[] = [];
  const S = 1;
  for (let x = Math.floor(Math.min(...xs)); x < Math.max(...xs); x += S) {
    for (let z = Math.floor(Math.min(...zs)); z < Math.max(...zs); z += S) {
      if (!inside(x + S / 2, z + S / 2, ring)) continue;
      const v = (a: number, b: number) => { pos.push(a, heightAt(a, b) + 0.15, b); uv.push(a / 4, b / 4); };
      v(x, z); v(x, z + S); v(x + S, z); v(x + S, z); v(x, z + S); v(x + S, z + S);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** 沿闭合折线每 1 米一块条石，宽 0.6、露出地面 0.3 */
function curb(ring: [number, number][], heightAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = heightAt(x, z);
      const b = new THREE.BoxGeometry(0.6, 1.1, L / n + 0.6 * (k === 0 || k === n - 1 ? 1 : 0));
      b.rotateY(Math.atan2(bx - ax, bz - az));
      b.translate(x, y + 0.3 - 0.55, z);
      parts.push(b.toNonIndexed());
    }
  }
  return mergeGeometries(parts);
}

/** 点在寺院范围里（主院或东边小院落）：清随机植被用 */
export function inJingci(d: JingciData, x: number, z: number): boolean {
  return inside(x, z, d.footprint.ring) || inside(x, z, d.footprint.eastBlock);
}

export function createJingciFootprint(d: JingciData, heightAt: (x: number, z: number) => number, stone: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '净慈寺地基';
  const floor = new THREE.MeshStandardMaterial({ map: slabTexture(), color: '#b8b2a6', roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const ring of [d.footprint.ring, d.footprint.eastBlock]) {
    const f = new THREE.Mesh(drape(ring, heightAt), floor);
    f.receiveShadow = true;
    grp.add(f);
    const c = new THREE.Mesh(curb(ring, heightAt), stone);
    c.castShadow = c.receiveShadow = true;
    grp.add(c);
  }
  return grp;
}

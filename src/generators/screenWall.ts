import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGardenWall, gableCap } from './gardenWall';
import { tileTexture } from './pavilion';

/**
 * 嵌石刻的白墙（照壁式）：南屏晚钟御碑亭旁那道墙（2026-12-03 第一次用）。
 * 墙身和小青瓦墙帽用江南院墙（createGardenWall），再加：两头矮墙垛（带小瓦帽）、墙帽上一道深色花脊和两头卷起的脊头、
 * 墙面一排浅色方石刻（字是深色笔画）、墙帽下一道深色线。
 * 依据：二我轩 1911 相册《南屏晚钟》、布里斯托 Ar01-003（1908–1910）。尺寸按照片里和碑亭柱高的比例量 [推测]。
 */
export interface ScreenWallParams {
  /** 墙中心 */
  x: number; z: number;
  /** 正面朝向（单位向量，指向看墙的人） */
  facing: [number, number];
  /** 墙身长（不含两头墙垛） */
  length: number;
  /** 墙身高（地面到墙帽檐口） */
  height: number;
  /** 石刻块数 */
  tablets: number;
  seed?: number;
}

function inscriptionTexture(seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8f8b83'; // 灰白石面，比粉墙暗一点
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#6e6a63'; // 石框
  g.lineWidth = 4;
  g.strokeRect(2, 2, 60, 60);
  g.strokeStyle = '#3c3a36';
  g.lineWidth = 1.5;
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let col = 0; col < 3; col++) for (let row = 0; row < 3; row++) { // 三行三列的字，每个字几笔
    const cx = 14 + col * 18, cy = 14 + row * 18;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.moveTo(cx + (r() - 0.5) * 8, cy + (r() - 0.5) * 8);
      g.lineTo(cx + (r() - 0.5) * 8, cy + (r() - 0.5) * 8);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createScreenWall(p: ScreenWallParams, groundAt: (x: number, z: number) => number): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '石刻白墙';
  const [fx, fz] = p.facing;
  const ax = -fz, az = fx; // 沿墙方向（站在正面看，从右往左）
  const L = p.length, H = p.height, T = 0.4;
  const A: [number, number] = [p.x - ax * L / 2, p.z - az * L / 2], B: [number, number] = [p.x + ax * L / 2, p.z + az * L / 2];
  grp.add(createGardenWall({ path: [A, B], height: H, thick: T, seed: p.seed ?? 23 }, groundAt));

  const g0 = groundAt(p.x, p.z);
  const rotY = Math.atan2(ax, az); // 盒子局部 z 沿墙
  const at = (along: number, out: number) => [p.x + ax * along + fx * out, p.z + az * along + fz * out] as const;
  const box = (w: number, h: number, d: number, along: number, y: number, out: number) => {
    const g = new THREE.BoxGeometry(d, h, w);
    g.rotateY(rotY);
    const [x, z] = at(along, out);
    g.translate(x, y, z);
    return g;
  };

  const white = new THREE.MeshStandardMaterial({ color: '#d4cfc4', roughness: 0.97 });
  const dark = new THREE.MeshStandardMaterial({ color: '#1c1d1e', roughness: 0.9, userData: { envScale: 0.25, roof: true } });
  const tileMat = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });

  // 两头墙垛：比墙身矮、比墙厚，带小两坡瓦帽
  const PW = 0.8, PH = 1.75, PD = 0.6;
  const whites: THREE.BufferGeometry[] = [], darks: THREE.BufferGeometry[] = [], tiles: THREE.BufferGeometry[] = [];
  for (const sg of [-1, 1]) {
    const along = sg * (L / 2 + PW / 2);
    const [x, z] = at(along, 0), gy = groundAt(x, z);
    whites.push(box(PW, PH + 0.8, PD, along, gy - 0.8 + (PH + 0.8) / 2, 0));
    const e0 = at(along - PW / 2 - 0.1, 0), e1 = at(along + PW / 2 + 0.1, 0);
    const cap = gableCap([[e0[0], e0[1]], [e1[0], e1[1]]], [gy + PH, gy + PH], PD / 2 + 0.15, 0.18);
    tiles.push(cap.roof); darks.push(cap.under, cap.ridge);
  }

  // 墙帽上的花脊（深色一道）和两头卷起的脊头
  const ridgeTop = g0 + H + 0.2; // 墙帽坡高 0.2
  darks.push(box(L - 0.3, 0.3, 0.16, 0, ridgeTop + 0.15, 0));
  for (const sg of [-1, 1]) {
    const tor = new THREE.TorusGeometry(0.2, 0.06, 6, 12, Math.PI * 1.4);
    tor.rotateZ(sg > 0 ? -0.2 : Math.PI + 0.2 - Math.PI * 0.4);
    tor.rotateY(rotY + Math.PI / 2); // 圆环在墙面所在的竖直平面里
    const [x, z] = at(sg * (L / 2 - 0.15), 0);
    tor.translate(x, ridgeTop + 0.45, z);
    darks.push(tor);
  }
  // 墙帽下一道深色线
  darks.push(box(L, 0.08, 0.02, 0, g0 + H - 0.45, T / 2 + 0.01));

  // 石刻：一排浅色方石，略凸出墙面
  const S = 0.5, n = p.tablets, gap = L / n;
  for (let i = 0; i < n; i++) {
    const along = -L / 2 + gap * (i + 0.5);
    const [x, z] = at(along, 0), gy = groundAt(x, z);
    const m = new THREE.Mesh(box(S, S, 0.04, along, gy + 1.2, T / 2 + 0.02), new THREE.MeshStandardMaterial({ map: inscriptionTexture(i + 1), roughness: 0.9 }));
    grp.add(m);
  }

  // 合并前只留共有的属性（gableCap 的檐底、瓦脊没有 uv）
  const add = (gs: THREE.BufferGeometry[], mat: THREE.Material, keep = ['position', 'normal']) => {
    const mesh = new THREE.Mesh(mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); return g; })), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    grp.add(mesh);
  };
  add(whites, white); add(darks, dark); add(tiles, tileMat, ['position', 'normal', 'uv']);
  return grp;
}

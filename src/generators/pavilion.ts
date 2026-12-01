import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 方形御碑亭（断桥残雪碑亭）。形制依据（docs/research/断桥.md）：
 * - 二我轩明信片 21 号（[推测] 是断桥东头的碑亭，1921–1929 年间）：方亭，四根方石柱、柱上刻对联，
 *   四角攒尖顶、翼角高翘、顶上宝顶，亭内立碑；
 * - 用户提供的老照片（桥门尚在）：东桥脚旁的方亭、飞檐；
 * - 今天的御碑（2014 年照片）：整块石碑，碑首双龙，碑座。
 * 尺寸全部 [推测]。
 */
export interface PavilionParams {
  /** 柱网边长（柱中到柱中） */
  span: number;
  /** 柱高 */
  columnHeight: number;
  /** 屋檐出挑（从柱中算） */
  overhang: number;
  /** 屋面高（檐口到顶） */
  roofHeight: number;
  /** 台基高 */
  baseHeight: number;
}

export const DEFAULT_PAVILION: PavilionParams = {
  span: 4.2,
  columnHeight: 3.2,
  overhang: 1.3,
  roofHeight: 2.4,
  baseHeight: 0.6,
};

/** 小青瓦：顺着坡往下一垄一垄，用代码画 */
function tileTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 64, 0);
  // 一垄瓦：两边深（瓦沟），中间亮（瓦背）
  grad.addColorStop(0, '#2a2c2d');
  grad.addColorStop(0.25, '#4b4f50');
  grad.addColorStop(0.5, '#5d6162');
  grad.addColorStop(0.75, '#4b4f50');
  grad.addColorStop(1, '#2a2c2d');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 256);
  // 瓦片一片压一片的横纹
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 64, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 屋面边缘（r = 1）上的点，t ∈ [0, 4) 绕方形一圈；和 roofGeometry 用同一个公式 */
function eavePoint(half: number, eaveY: number, t: number): THREE.Vector3 {
  const side = Math.floor(t) % 4, f = t - Math.floor(t);
  const a = f * 2 - 1;
  const [u, v] = [[1, a], [-a, 1], [-1, -a], [a, -1]][side];
  const flare = Math.min(Math.abs(u), Math.abs(v)) ** 2;
  const scale = half * (1 + 0.12 * flare);
  return new THREE.Vector3(u * scale, eaveY + 0.55 * flare, v * scale);
}

/** 檐口：沿屋面边缘一圈竖直的带子，让屋檐有厚度 */
function eaveRim(half: number, eaveY: number, depth = 0.26): THREE.BufferGeometry {
  const N = 160;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k <= N; k++) {
    const pt = eavePoint(half, eaveY, (k / N) * 4);
    pos.push(pt.x, pt.y + 0.02, pt.z, pt.x * 0.985, pt.y - depth, pt.z * 0.985);
    if (k > 0) {
      const a = (k - 1) * 2, b = a + 1, c = k * 2, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * 四角攒尖屋面：在 [-1,1]² 方格上取点，r = max(|u|,|v|) 是到顶点的“方形距离”。
 * 屋面下凹（越到檐口越平），翼角处往外伸、往上翘。
 */
function roofGeometry(half: number, height: number, eaveY: number): THREE.BufferGeometry {
  const N = 40;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * 2 - 1, v = (j / N) * 2 - 1;
      const r = Math.max(Math.abs(u), Math.abs(v));
      // 角部系数：在对角线上为 1，在每条檐边中点为 0
      const corner = r > 1e-6 ? Math.min(Math.abs(u), Math.abs(v)) / r : 0;
      const flare = Math.pow(r, 3) * Math.pow(corner, 2);
      const scale = half * (1 + 0.12 * flare); // 翼角往外伸
      const x = u * scale, z = v * scale;
      // 下凹的屋面：顶部陡、檐口平
      const y = eaveY + height * Math.pow(1 - r, 1.7) + 0.55 * flare; // 翼角往上翘
      pos.push(x, y, z);
      // 瓦垄顺坡：东西两坡沿 v 排，南北两坡沿 u 排
      const across = Math.abs(u) > Math.abs(v) ? v : u;
      uv.push((across * half) / 0.28, r * 4);
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** baseBottom：台基底（落在水里时从水下起）；ground：台基外地面高度 */
export function createStelePavilion(
  p: PavilionParams = DEFAULT_PAVILION, baseBottom = -1.5, ground = 0.8,
  tex?: { stone: THREE.Texture; stoneNormal?: THREE.Texture },
): THREE.Group {
  const grp = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: '#a7a397', roughness: 0.9, metalness: 0, map: tex?.stone ?? null, normalMap: tex?.stoneNormal ?? null });
  const darkStone = new THREE.MeshStandardMaterial({ color: '#8a867b', roughness: 0.9, metalness: 0, map: tex?.stone ?? null });
  const wood = new THREE.MeshStandardMaterial({ color: '#5b3a2a', roughness: 0.8, metalness: 0 });
  const tiles = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#3a3c3d', roughness: 0.8, metalness: 0 });

  const top = ground + p.baseHeight;
  const half = p.span / 2;
  const baseHalf = half + 0.9;

  // 台基 + 前面三级台阶（朝 +x）
  const stoneParts = [box(baseHalf * 2, top - baseBottom, baseHalf * 2, 0, (top + baseBottom) / 2, 0)];
  for (let k = 0; k < 3; k++) {
    const h = top - ground - (k * p.baseHeight) / 3;
    stoneParts.push(box(0.35, h, 1.8, baseHalf + 0.175 + k * 0.35, ground + h / 2, 0));
  }
  grp.add(new THREE.Mesh(mergeGeometries(stoneParts), stone));

  // 四根方石柱，柱础略大
  const colParts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    colParts.push(box(0.34, p.columnHeight, 0.34, sx * half, top + p.columnHeight / 2, sz * half));
    colParts.push(box(0.5, 0.18, 0.5, sx * half, top + 0.09, sz * half));
  }
  grp.add(new THREE.Mesh(mergeGeometries(colParts), stone));

  // 柱头之间的额枋、檐下一圈
  const beamY = top + p.columnHeight - 0.15;
  const beamParts = [
    box(p.span + 0.4, 0.3, 0.22, 0, beamY, half), box(p.span + 0.4, 0.3, 0.22, 0, beamY, -half),
    box(0.22, 0.3, p.span + 0.4, half, beamY, 0), box(0.22, 0.3, p.span + 0.4, -half, beamY, 0),
  ];
  grp.add(new THREE.Mesh(mergeGeometries(beamParts), wood));

  // 屋面
  const eaveY = top + p.columnHeight + 0.15;
  const roofHalf = half + p.overhang;
  const roof = new THREE.Mesh(roofGeometry(roofHalf, p.roofHeight, eaveY), tiles);
  grp.add(roof);
  const rim = new THREE.Mesh(eaveRim(roofHalf, eaveY), new THREE.MeshStandardMaterial({ color: '#2f2b28', roughness: 0.85, side: THREE.DoubleSide }));
  grp.add(rim);

  // 四条垂脊：从顶点沿对角线到翼角，末端随翼角上翘
  const ridgeParts: THREE.BufferGeometry[] = [];
  for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 24; k++) {
      const r = k / 24;
      const flare = Math.pow(r, 3);
      const sc = roofHalf * (1 + 0.12 * flare) * (1 + 0.04 * r);
      pts.push(new THREE.Vector3(su * r * sc, eaveY + p.roofHeight * Math.pow(1 - r, 1.7) + 0.55 * flare + 0.12, sv * r * sc));
    }
    ridgeParts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.09, 6, false));
  }
  // 宝顶：葫芦形
  const finial = new THREE.LatheGeometry(
    [[0.01, 0], [0.32, 0.05], [0.3, 0.2], [0.18, 0.32], [0.26, 0.5], [0.2, 0.7], [0.06, 0.85], [0.01, 0.95]]
      .map(([x, y]) => new THREE.Vector2(x, y)),
    12,
  );
  finial.translate(0, eaveY + p.roofHeight + 0.05, 0);
  ridgeParts.push(finial);
  grp.add(new THREE.Mesh(mergeGeometries(ridgeParts.map((g) => g.index ? g.toNonIndexed() : g)), ridgeMat));

  // 御碑：碑座、碑身、碑首（圆角，象征双龙碑首）
  const steleParts = [
    box(1.3, 0.45, 0.6, 0, top + 0.225, 0),
    box(0.95, 2.3, 0.28, 0, top + 0.45 + 1.15, 0),
  ];
  // 半圆碑首：在碑面所在的竖直平面里，厚度方向沿 z
  const head = new THREE.CylinderGeometry(0.5, 0.5, 0.32, 20, 1, false, -Math.PI / 2, Math.PI);
  head.rotateX(-Math.PI / 2);
  head.translate(0, top + 0.45 + 2.3, 0);
  steleParts.push(head);
  grp.add(new THREE.Mesh(mergeGeometries(steleParts.map((g) => g.index ? g.toNonIndexed() : g)), darkStone));

  grp.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return grp;
}

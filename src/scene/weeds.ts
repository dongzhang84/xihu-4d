import * as THREE from 'three';
import { rng } from '../generators/tree';

/**
 * 堤上（白堤、苏堤）外侧草地上的杂草：一丛丛立体的草（交叉的草叶卡片）。
 * 扎堆长：沿堤每隔 2–5 米一个草丛中心，多在堤边草坡上沿和泥路边，中间少；每个中心周围长几丛，大小高矮不一。
 * 泥路以内不长（泥路半宽约 1.6 米，边缘参差，这里从 2 米以外开始种）。
 * 2026-12-01 改：原来是均匀撒，远看像一片黑点（用户：杂草是否太多太乱）——总量减约四成、改成扎堆、颜色调浅。
 */
export interface WeedsInput {
  line: [number, number][];
  /** 不长草的区间（沿中线距离），即桥 */
  gaps: [number, number][];
  /** 堤面高度 */
  height: number;
  /** 堤面半宽 */
  halfWidth: number;
}

/** 草叶贴图：透明底上画一丛细长弯曲的草叶，少数带草穗 */
export function bladeTexture(): THREE.CanvasTexture {
  const W = 256, H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const r = rng(7);
  for (let k = 0; k < 70; k++) {
    const x0 = W * (0.3 + r() * 0.4);
    const len = H * (0.45 + r() * 0.5);
    const lean = (r() - 0.5) * W * 0.5;
    const hue = 65 + r() * 40, light = 30 + r() * 22, sat = 25 + r() * 25; // 调浅一点，接近草地本色
    g.strokeStyle = `hsl(${hue}, ${sat}%, ${light}%)`;
    g.lineWidth = 1.5 + r() * 2.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, H);
    g.quadraticCurveTo(x0 + lean * 0.3, H - len * 0.6, x0 + lean, H - len);
    g.stroke();
    // 少数带草穗
    if (r() < 0.12) {
      g.fillStyle = `hsl(${45 + r() * 15}, 30%, ${40 + r() * 15}%)`;
      g.beginPath();
      g.ellipse(x0 + lean, H - len, 2.5, 9, Math.atan2(lean, len), 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 一丛草：三片交叉的卡片，底边贴地，法线朝上（受光像一片草地而不是一面墙） */
function tuftGeometry(): THREE.BufferGeometry {
  const parts: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI;
    const dx = Math.cos(a) * 0.5, dz = Math.sin(a) * 0.5;
    const b = parts.length / 3;
    parts.push(-dx, 0, -dz, dx, 0, dz, dx, 1, dz, -dx, 1, -dz);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(parts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(parts.length / 3).fill(0).flatMap(() => [0, 1, 0]), 3));
  g.setIndex(idx);
  return g;
}

export function createWeeds(o: WeedsInput): THREE.InstancedMesh {
  const r = rng(314);
  const pts = o.line.map(([x, z]) => new THREE.Vector2(x, z));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const total = cum[cum.length - 1];
  const at = (s: number) => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1]);
    const d = pts[i].clone().sub(pts[i - 1]).normalize();
    return { p: pts[i - 1].clone().lerp(pts[i], t), side: new THREE.Vector2(-d.y, d.x) };
  };

  const items: { x: number; z: number; s: number; h: number; rot: number }[] = [];
  // 几十米尺度的疏密
  const patch = (s: number, side: number) => 0.5 + 0.5 * Math.sin(s / 23 + side * 1.7) * Math.sin(s / 61 + 0.4);
  for (const side of [-1, 1]) {
    for (let s = r() * 3; s < total; s += 2 + r() * 3) {
      if (o.gaps.some(([a, b]) => s > a - 3 && s < b + 3)) continue;
      if (r() > 0.45 + 0.55 * patch(s, side)) continue;
      // 草丛中心：一半在堤边草坡上沿，三成在泥路边，其余随便
      const u = r();
      const lat0 = u < 0.5 ? o.halfWidth - 0.4 - r() * 0.6 : u < 0.8 ? 2.1 + r() * 0.5 : 2.2 + (o.halfWidth - 2.6) * r();
      const n = 3 + Math.floor(r() * r() * 8);
      const rad = 0.5 + r() * 1.0;
      for (let k = 0; k < n; k++) {
        const ds = (r() - 0.5) * 2 * rad, dl = (r() - 0.5) * 2 * rad * 0.6;
        const lat = Math.min(o.halfWidth - 0.15, Math.max(2.0, lat0 + dl));
        const { p: c, side: sd } = at(Math.min(total, Math.max(0, s + ds)));
        // 中间的大、边上的小；少数高草
        const core = 1 - Math.min(1, Math.hypot(ds, dl) / rad);
        const tall = r() < 0.07;
        items.push({
          x: c.x + sd.x * lat * side, z: c.y + sd.y * lat * side,
          s: (tall ? 0.6 : 0.2 + 0.3 * core) + r() * 0.35,
          h: (tall ? 0.55 : 0.12 + 0.18 * core) + r() * (tall ? 0.35 : 0.2),
          rot: r() * Math.PI,
        });
      }
    }
  }

  const mat = new THREE.MeshStandardMaterial({
    map: bladeTexture(),
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.6,
  });
  // 远处贴图缩小后透明度被平均：开 alphaToCoverage 会变成半透明方块，不开又会被剪光。
  // 和树叶一样按 mip 层级把透明度放大回来，远处草丛保住细长的轮廓。
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `{
  vec2 tx = vMapUv * 256.0;
  float lod = max(0.0, 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))));
  diffuseColor.a *= 1.0 + lod * 0.3;
}
#include <alphatest_fragment>`,
    );
  };
  mat.customProgramCacheKey = () => 'weeds';
  const mesh = new THREE.InstancedMesh(tuftGeometry(), mat, items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const col = new THREE.Color();
  items.forEach((it, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.rot);
    m.compose(pos.set(it.x, o.height - 0.02, it.z), q, sc.set(it.s, it.h, it.s));
    mesh.setMatrixAt(i, m);
    // 有的青、有的发黄
    mesh.setColorAt(i, col.setHSL(0.2 + r() * 0.08, 0.25 + r() * 0.2, 0.8 + r() * 0.2));
  });
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.computeBoundingSphere();
  console.info('[杂草]', items.length, '丛');
  return mesh;
}

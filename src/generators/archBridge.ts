import * as THREE from 'three';

/** 单孔石拱桥（驼峰形）的参数，单位米。见 data/features/duanqiao.json */
export interface ArchBridgeParams {
  span: number;
  /** 拱顶桥面离水面 */
  crownHeight: number;
  /** 总长，含两侧坡道 */
  length: number;
  deckWidth: number;
  /** 桥脚处的地面高度（接堤面） */
  footHeight?: number;
  /** 拱圈厚度 */
  ringThickness?: number;
  /** 拱顶两侧的矮墙残基 */
  gateRemnants?: { count: number; height: number };
}

/**
 * 生成桥体。桥轴沿局部 x 轴，桥面宽度沿 z 轴，水面 y = 0。
 * 侧面轮廓：拱顶一段平台（长度等于拱跨），两侧坡道上陡下缓（台阶段在上、石板缓坡在下）。
 */
export function createArchBridge(p: ArchBridgeParams): THREE.Group {
  const foot = p.footHeight ?? 0.8;
  const ring = p.ringThickness ?? 0.8;
  const half = p.length / 2;
  const flat = p.span / 2;
  const r = p.span / 2;
  const base = -1.5;

  const deckY = (u: number) => {
    const a = Math.abs(u);
    if (a <= flat) return p.crownHeight;
    const t = (a - flat) / (half - flat);
    return foot + (p.crownHeight - foot) * Math.pow(1 - t, 1.5);
  };

  const outline: THREE.Vector2[] = [];
  const N = 48;
  for (let i = 0; i <= N; i++) {
    const u = -half + (p.length * i) / N;
    outline.push(new THREE.Vector2(u, deckY(u)));
  }
  outline.push(new THREE.Vector2(half, base), new THREE.Vector2(-half, base));
  const shape = new THREE.Shape(outline.reverse());

  // 拱洞：半圆拱下面接直墙，拱顶离桥面一个拱圈厚度
  const spring = p.crownHeight - ring - r;
  const hole = new THREE.Path();
  hole.moveTo(-r, base + 0.3);
  hole.lineTo(-r, spring);
  hole.absarc(0, spring, r, Math.PI, 0, true);
  hole.lineTo(r, base + 0.3);
  hole.lineTo(-r, base + 0.3);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, { depth: p.deckWidth, bevelEnabled: false, curveSegments: 24 });
  geo.translate(0, 0, -p.deckWidth / 2);
  const stone = new THREE.MeshStandardMaterial({ roughness: 0.92, color: '#86837a' });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, stone));

  // 矮墙残基：拱顶平台两侧各一段
  const g = p.gateRemnants;
  if (g && g.count > 0) {
    const wallMat = new THREE.MeshStandardMaterial({ roughness: 0.92, color: '#7d7a70' });
    for (const side of [-1, 1].slice(0, g.count)) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(p.span * 0.6, g.height, 0.5), wallMat);
      wall.position.set(0, p.crownHeight + g.height / 2, side * (p.deckWidth / 2 - 0.25));
      group.add(wall);
      for (const end of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, g.height + 0.3, 0.6), wallMat);
        post.position.set((end * p.span * 0.6) / 2, p.crownHeight + (g.height + 0.3) / 2, side * (p.deckWidth / 2 - 0.25));
        group.add(post);
      }
    }
  }
  return group;
}

/** 把桥轴（局部 x）转到方位角 heading（度，北起顺时针） */
export function headingToRotationY(headingDeg: number): number {
  return THREE.MathUtils.degToRad(90 - headingDeg);
}

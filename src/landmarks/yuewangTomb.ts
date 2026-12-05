import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { agedWallTexture } from '../generators/gardenWall';
import { buildSpeciesTree, speciesLeafTexture, SPECIES, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import type { YueData, YueMats, yueGround } from './yuewang';
import { rotY } from './yuewangBuildings';

/**
 * 岳王庙第 3 步：墓园和树（2026-12-04）。两座三合土圆顶墓、"宋岳鄂王墓"碑、石供桌、香炉；石像生（文官、武将、马、羊、虎）；
 * 四尊铁跪像和铁栅；院里的树（铺地的院子里种在树池里）。依据见 data/features/yuewang.json 各条 notes。
 * 坐标同 yuewang.ts：x = u、z = v。石像都是从简的几何体（看得出是什么、比例对），不是雕塑细节。
 */
type Rot = '+v' | '-v' | '+u' | '-u';
export interface YueTombData {
  domes: { name: string; c: [number, number]; r: number; h: number }[];
  stele: { c: [number, number]; w: number; h: number; t: number; text: string; rot: Rot };
  altar: { c: [number, number]; w: number; d: number; h: number; rot: Rot };
  burner: { c: [number, number] };
  statues: { kind: 'civil' | 'military' | 'horse' | 'sheep' | 'tiger'; c: [number, number]; face: Rot | 'axis' }[];
  kneelers: { name: string; c: [number, number] }[];
  trees: { kind: Species; c: [number, number]; h: number }[];
}

/** 碑文：灰石面、深色阴刻，一列从上往下 */
function steleTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 384;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7d7972'; g.fillRect(0, 0, 128, 384);
  for (let k = 0; k < 300; k++) { g.fillStyle = `rgba(${40 + Math.random() * 40},${40 + Math.random() * 40},${35 + Math.random() * 30},0.12)`; g.fillRect(Math.random() * 128, Math.random() * 384, 3 + Math.random() * 10, 3 + Math.random() * 10); }
  g.fillStyle = '#2a2825'; g.font = '700 58px "Songti SC", "STSong", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = [...text], step = 330 / chars.length; chars.forEach((ch, i) => g.fillText(ch, 64, 28 + step * (i + 0.5)));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 一尊石像（本地：原点在地面、面朝 +z），返回几何 */
export function statueGeo(kind: YueTombData['statues'][number]['kind']): THREE.BufferGeometry {
  const P: THREE.BufferGeometry[] = [];
  const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, seg = 12) => P.push(new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y + h / 2, z));
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => P.push(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z));
  const ell = (rx: number, ry: number, rz: number, x: number, y: number, z: number) => P.push(new THREE.SphereGeometry(1, 14, 10).scale(rx, ry, rz).translate(x, y, z));
  if (kind === 'civil' || kind === 'military') { // 立像约 2.6 米（照片里比人高一头多）
    box(0.9, 0.3, 0.75, 0, 0, 0); // 座
    cyl(0.3, 0.44, 1.55, 0, 0.3, 0, 14); // 袍下摆
    cyl(0.33, 0.3, 0.45, 0, 1.85, 0, 14); // 上身
    ell(0.42, 0.14, 0.26, 0, 2.27, 0); // 肩
    ell(0.16, 0.2, 0.17, 0, 2.48, 0.02); // 头
    for (const sx of [-1, 1]) P.push(new THREE.SphereGeometry(1, 10, 8).scale(0.15, 0.5, 0.17).rotateX(-0.35).translate(sx * 0.3, 1.78, 0.14)); // 袖子（两手合在胸前）
    box(0.5, 0.18, 0.2, 0, 1.45, 0.3); // 袖口合拢
    if (kind === 'civil') { box(0.3, 0.3, 0.26, 0, 2.6, 0); box(0.08, 0.7, 0.04, 0, 1.6, 0.33); /* 冠、笏 */ }
    else { ell(0.2, 0.17, 0.2, 0, 2.6, 0); box(0.07, 1.3, 0.07, 0, 0.75, 0.42); box(0.3, 0.06, 0.08, 0, 1.95, 0.42); /* 盔、剑 */ }
  } else if (kind === 'horse') { // 立马，身长约 1.9
    box(2.3, 0.3, 0.9, 0, 0, 0);
    for (const sx of [-0.7, 0.7]) for (const sz of [-0.2, 0.2]) cyl(0.1, 0.09, 0.95, sx, 0.3, sz, 8);
    ell(0.95, 0.42, 0.33, 0, 1.55, 0);
    P.push(new THREE.CylinderGeometry(0.17, 0.25, 0.8, 10).rotateZ(-0.7).translate(0.95, 1.95, 0));
    P.push(new THREE.BoxGeometry(0.55, 0.25, 0.24).rotateZ(-0.5).translate(1.35, 2.2, 0));
    P.forEach((g) => g.rotateY(-Math.PI / 2)); // 头朝 +z
  } else if (kind === 'sheep') { // 跪卧的羊
    box(1.5, 0.3, 0.8, 0, 0, 0); ell(0.68, 0.38, 0.33, 0, 0.68, 0); ell(0.2, 0.22, 0.2, 0.62, 1.05, 0);
    for (const s of [-1, 1]) P.push(new THREE.TorusGeometry(0.12, 0.05, 6, 10).translate(0.6, 1.12, s * 0.17));
    P.forEach((g) => g.rotateY(-Math.PI / 2));
  } else { // 蹲坐的虎
    box(1.4, 0.3, 0.85, 0, 0, 0); ell(0.6, 0.38, 0.34, -0.1, 0.72, 0); ell(0.3, 0.55, 0.3, 0.38, 1.05, 0); ell(0.25, 0.22, 0.24, 0.5, 1.6, 0);
    for (const s of [-1, 1]) cyl(0.08, 0.09, 0.75, 0.55, 0.3, s * 0.16, 8);
    P.forEach((g) => g.rotateY(-Math.PI / 2));
  }
  return mergeGeometries(P.map((g) => g.index ? g.toNonIndexed() : g));
}

/** 跪像（反剪双手、跪着，原点在地面、面朝 +z），约 1.3 米高 */
function kneelerGeo(female: boolean): THREE.BufferGeometry {
  const P: THREE.BufferGeometry[] = [];
  P.push(new THREE.BoxGeometry(0.75, 0.12, 1.0).translate(0, 0.06, -0.1)); // 铁座
  P.push(new THREE.BoxGeometry(0.5, 0.26, 0.7).translate(0, 0.25, -0.25)); // 小腿（跪地）
  P.push(new THREE.CylinderGeometry(0.2, 0.25, 0.65, 10).translate(0, 0.7, 0.02)); // 上身
  P.push(new THREE.SphereGeometry(0.15, 10, 8).translate(0, 1.13, 0.05)); // 头
  P.push(new THREE.SphereGeometry(female ? 0.11 : 0.09, 8, 6).translate(0, female ? 1.27 : 1.25, -0.02)); // 发髻 / 冠
  P.push(new THREE.BoxGeometry(0.34, 0.12, 0.14).translate(0, 0.62, -0.22)); // 反剪在背后的手
  return mergeGeometries(P.map((g) => (g.index ? g.toNonIndexed() : g)));
}

export function createYueTomb(D: YueData & YueTombData, M: YueMats, G: ReturnType<typeof yueGround>): THREE.Group {
  const grp = new THREE.Group(); grp.name = '岳王庙墓园';
  const marble = new THREE.MeshStandardMaterial({ color: '#a29d92', roughness: 0.9, userData: { envScale: 0.2 } });
  const iron = new THREE.MeshStandardMaterial({ color: '#2b2622', roughness: 0.55, metalness: 0.6, userData: { envScale: 0.4 } });
  const lime = new THREE.MeshStandardMaterial({ map: agedWallTexture(57, 0.8, 0.1, 0.85), color: '#e2dac8', roughness: 0.97, userData: { envScale: 0.3 } }); // 灰白、雨痕，不要青苔绿（照片 Hn02-226）
  (lime.map as THREE.Texture).wrapS = (lime.map as THREE.Texture).wrapT = THREE.RepeatWrapping;

  // ---- 圆顶墓：墓基（第 1 步）上面一个压扁的半球，三合土抹面 ----
  for (const d of D.domes) {
    const t = D.tombs.find((q) => q.name === d.name)!, y = G.ground(d.c[0], d.c[1]) + t.baseH;
    const g = new THREE.SphereGeometry(d.r, 48, 18, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, d.h / d.r, 1);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 4, uv.getY(k));
    const m = new THREE.Mesh(g, lime); m.position.set(d.c[0], y - 0.02, d.c[1]); m.name = d.name; grp.add(m);
  }

  // ---- 碑、石供桌、香炉 ----
  {
    const S = D.stele, y = G.ground(S.c[0], S.c[1]);
    const stele = new THREE.Group();
    stele.add(new THREE.Mesh(new THREE.BoxGeometry(S.w + 0.4, 0.45, S.t + 0.5).translate(0, 0.22, 0), M.stone)); // 碑座
    const mats = [M.stone, M.stone, M.stone, M.stone, new THREE.MeshStandardMaterial({ map: steleTexture(S.text), roughness: 0.9 }), M.stone];
    stele.add(new THREE.Mesh(new THREE.BoxGeometry(S.w, S.h, S.t).translate(0, 0.45 + S.h / 2, 0), mats)); // 正面（+z）刻字
    stele.position.set(S.c[0], y, S.c[1]); stele.rotation.y = rotY(S.rot); stele.name = '宋岳鄂王墓碑'; grp.add(stele);
    const A = D.altar, ya = G.ground(A.c[0], A.c[1]), altar = new THREE.Group();
    altar.add(new THREE.Mesh(new THREE.BoxGeometry(A.w, 0.16, A.d).translate(0, A.h - 0.08, 0), M.stone));
    for (const s of [-1, 1]) altar.add(new THREE.Mesh(new THREE.BoxGeometry(0.35, A.h - 0.16, A.d - 0.15).translate(s * (A.w / 2 - 0.3), (A.h - 0.16) / 2, 0), M.stone));
    altar.position.set(A.c[0], ya, A.c[1]); altar.rotation.y = rotY(A.rot); altar.name = '石供桌'; grp.add(altar);
    const B = D.burner, yb = G.ground(B.c[0], B.c[1]), burner = new THREE.Group(); // 三足香炉 + 前面一只圆石盆（Boerschmann）
    burner.add(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.5, 16).translate(0, 0.75, 0), iron));
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; burner.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.5, 6).translate(Math.cos(a) * 0.28, 0.25, Math.sin(a) * 0.28), iron)); }
    burner.add(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.5, 0.22, 18).translate(1.3, 0.11, 0), M.stone));
    burner.position.set(B.c[0], yb, B.c[1]); burner.name = '香炉'; grp.add(burner);
  }

  // ---- 石像生 ----
  {
    const parts: THREE.BufferGeometry[] = [];
    for (const s of D.statues) {
      const g = statueGeo(s.kind).clone();
      const face = s.face === 'axis' ? (s.c[1] < 0 ? '+v' : '-v') : s.face; // 两侧的面朝中轴
      g.rotateY(rotY(face)); g.translate(s.c[0], G.ground(s.c[0], s.c[1]), s.c[1]); parts.push(g);
    }
    const m = new THREE.Mesh(mergeGeometries(parts), marble); m.name = '石像生'; grp.add(m);
  }

  // ---- 铁跪像（面朝西、朝墓）+ 每侧一圈铁栅 ----
  {
    const parts: THREE.BufferGeometry[] = [], bars: THREE.BufferGeometry[] = [];
    for (const k of D.kneelers) { const g = kneelerGeo(k.name === '王氏'); g.rotateY(rotY('-u')); g.translate(k.c[0], G.ground(k.c[0], k.c[1]), k.c[1]); parts.push(g); }
    for (const s of [-1, 1]) { // 栅：每侧两尊外面一圈，高 1.1
      const vs = D.kneelers.filter((k) => Math.sign(k.c[1]) === s).map((k) => k.c[1]), u0 = D.kneelers[0].c[0] - 0.9, u1 = D.kneelers[0].c[0] + 0.9, v0 = Math.min(...vs) - 0.8, v1 = Math.max(...vs) + 0.8, y = G.ground(u0, v0);
      const ring: [number, number][] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0, v0]];
      for (let i = 0; i < 4; i++) {
        const [a, b] = ring[i], [c, d] = ring[i + 1], L = Math.hypot(c - a, d - b), n = Math.round(L / 0.15);
        for (let j = 0; j < n; j++) bars.push(new THREE.CylinderGeometry(0.018, 0.018, 1.1, 5).translate(a + (c - a) * j / n, y + 0.55, b + (d - b) * j / n));
        for (const h of [0.15, 1.05]) { const r = new THREE.BoxGeometry(L, 0.04, 0.04); r.rotateY(-Math.atan2(d - b, c - a)); r.translate((a + c) / 2, y + h, (b + d) / 2); bars.push(r); }
      }
    }
    const m = new THREE.Mesh(mergeGeometries(parts), iron); m.name = '铁跪像'; grp.add(m);
    const b = new THREE.Mesh(mergeGeometries(bars.map((g) => (g.index ? g.toNonIndexed() : g))), iron); b.name = '铁栅'; grp.add(b);
  }

  // ---- 树：铺地院子里的长在树池里（2.4 米见方土面 + 矮石沿，土面高出铺地 5 厘米） ----
  {
    const bark = barkMaterial(), leafMats = new Map<Species, THREE.Material>(), soil = new THREE.MeshStandardMaterial({ color: '#4a3d2e', roughness: 1 });
    const curbs: THREE.BufferGeometry[] = [];
    D.trees.forEach((t, i) => {
      const [u, v] = t.c, terr = G.terraceAt(u, v), y = G.ground(u, v);
      if (!leafMats.has(t.kind)) leafMats.set(t.kind, createLeafMaterial(SPECIES[t.kind].tint, speciesLeafTexture(t.kind)));
      const { trunk, leaves } = buildSpeciesTree(t.kind, 7100 + i * 37, { height: t.h, detail: 'high' });
      const tree = new THREE.Group(); tree.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, leafMats.get(t.kind)!));
      tree.position.set(u, y - 0.1, v); tree.rotation.y = i * 1.7; tree.name = `树·${SPECIES[t.kind].name}`; grp.add(tree);
      if (terr?.pave === 'slab') {
        const pit = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), soil); pit.position.set(u, y + 0.1, v); grp.add(pit);
        for (const [dx, dz, w, d] of [[0, -1.25, 2.7, 0.2], [0, 1.25, 2.7, 0.2], [-1.25, 0, 0.2, 2.3], [1.25, 0, 0.2, 2.3]]) curbs.push(new THREE.BoxGeometry(w, 0.22, d).translate(u + dx, y + 0.11, v + dz));
      }
    });
    if (curbs.length) { const m = new THREE.Mesh(mergeGeometries(curbs), M.stone); m.name = '树池'; grp.add(m); }
  }

  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

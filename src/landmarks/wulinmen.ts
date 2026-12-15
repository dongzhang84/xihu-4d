import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';
import { agedWallTexture } from '../generators/gardenWall';
import { createLeafMaterial } from '../scene/vegetation';

/**
 * 武林门（约 1915，杭州城北关）城楼和城台，设计稿 1（2026-12-14）。调研卡 docs/research/武林门.md。
 * 依据：Turner 相册 UMN p16022coll261:2259（"武林"匾城楼，城墙顶上拍）、:2067（城里石拱桥后的城楼）、Liddell 1907 水彩（城墙爬满藤草的荒旧感）。
 * 城楼照片：城台顶一圈带柱的外廊上压一道很宽的披檐，中层深色墙开小窗，再一道腰檐，上层挂白底黑字"武林"横匾，重檐歇山顶，正脊透空花脊、两头鸱吻。
 * 尺寸全是 [推测]：城台沿墙 24、厚 11、高 9 米，同主地图通用城门（city.ts），换上时位置不变。
 *
 * 局部坐标：原点在门洞中心的地面，城墙沿 z，门洞穿墙方向沿 x，**+x 是城外**。不放地形，ground 由调用方给（设计页是平地）。
 */
export const WLM = {
  tai: { w: 24, d: 11, h: 9 }, // 城台：沿墙 24、穿墙 11、高 9
  arch: { w: 4.6, spring: 4.2, floor: 0.0 }, // 门洞宽、起拱高
  wall: { h: 7.5, bot: 7, top: 5, para: 1.0, len: 34 }, // 两侧各接一段城墙（同 city.ts 断面）
  merlon: { len: 1.6, gap: 1.0, h: 0.9, t: 0.48 },
};

export interface WulinmenOpts {
  /** 城砖条石材质（主地图用城墙那一份，设计页自己按 wall.jpg 做） */
  wallMat: THREE.Material;
  /** 带两侧城墙（设计页要，主地图城墙另有就不要） */
  wings?: boolean;
  /** 墙面藤草（Liddell 水彩的荒旧感） */
  weeds?: boolean;
  /** 只要城楼和藤草（主地图：城台、门扇用杭州城通用城门那一份，尺寸相同，2026-12-14） */
  towerOnly?: boolean;
}

/** 条石贴图坐标：竖面 u 沿墙（x + z）、v 按高，水平面按水平铺，一块 4 米（同 city.ts） */
function stoneUV(g: THREE.BufferGeometry) {
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pa = g.getAttribute('position'), na = g.getAttribute('normal'), uv = new Float32Array(pa.count * 2);
  for (let k = 0; k < pa.count; k++) { const flat = Math.abs(na.getY(k)) > 0.7; uv[k * 2] = (flat ? pa.getX(k) : pa.getX(k) + pa.getZ(k)) / 4; uv[k * 2 + 1] = (flat ? pa.getZ(k) : pa.getY(k)) / 4; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** 白底黑字横匾（照片：白底、黑色大字，从右往左"武林"），带深色边框 */
function plaqueTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 176;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b2119'; g.fillRect(0, 0, 512, 176);
  g.fillStyle = '#d9d3c2'; g.fillRect(12, 12, 488, 152);
  g.fillStyle = '#16120e'; g.font = 'bold 120px "Songti SC", "STSong", "SimSun", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 132px "Songti SC", "STSong", "SimSun", serif'; g.fillText('武', 340, 92); g.fillText('林', 172, 92); // 从右往左读
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 透空花脊：一排钱纹、菱花，透明底（alphaTest） */
function ridgeTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 512, 64); g.strokeStyle = '#1a1b1c'; g.fillStyle = '#1a1b1c'; g.lineWidth = 7;
  g.fillRect(0, 0, 512, 9); g.fillRect(0, 55, 512, 9); // 上下边
  for (let i = 0; i < 8; i++) { const x = 32 + i * 64; g.beginPath(); g.arc(x, 32, 20, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(x - 14, 32); g.lineTo(x, 18); g.lineTo(x + 14, 32); g.lineTo(x, 46); g.closePath(); g.stroke(); g.fillRect(x + 28, 6, 8, 52); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}

/** 墙面藤草：从上沿垂下来的一绺绺藤（Liddell 水彩），边缘参差，透明底 */
function vineTex(seed: number): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!; let sd = seed; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let st = 0; st < 9; st++) {
    let x = S * (0.12 + r() * 0.76); const len = S * (0.35 + r() * 0.62);
    for (let y = 0; y < len; y += 3) {
      x += (r() - 0.5) * 3; const w = 10 + 14 * (1 - y / len) * r();
      for (let k = 0; k < 3; k++) { const v = 60 + r() * 75, lx = x + (r() - 0.5) * w * 2; g.fillStyle = `rgb(${v * 0.62},${v * 0.8},${v * 0.42})`; g.beginPath(); g.ellipse(lx, y + r() * 4, 3 + r() * 4, 2 + r() * 3, r() * Math.PI, 0, Math.PI * 2); g.fill(); }
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 墙顶荒草：竖细叶 */
function grassTex(seed: number): THREE.CanvasTexture {
  const W = 128, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!; let sd = seed; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 60; k++) { const x0 = W / 2 + (r() - 0.5) * W * 0.5, v = 90 + r() * 70; g.strokeStyle = `rgb(${v * 0.8},${v * 0.85},${v * 0.5})`; g.lineWidth = 1.5 + r() * 2; g.beginPath(); g.moveTo(x0, H); g.quadraticCurveTo(x0 + (r() - 0.5) * 30, H * 0.5, x0 + (r() - 0.5) * 60, H * (0.05 + r() * 0.4)); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createWulinmen(o: WulinmenOpts): THREE.Group {
  const grp = new THREE.Group(); grp.name = '武林门';
  const { tai, arch, wall, merlon } = WLM;
  const stoneParts: THREE.BufferGeometry[] = [];

  // ---- 城台：正面轮廓（沿墙 z × 高）挖拱形门洞，沿 x 挤出（门洞是真的通道） ----
  if (!o.towerOnly) {
    const sh = new THREE.Shape();
    sh.moveTo(-tai.w / 2, -1); sh.lineTo(tai.w / 2, -1); sh.lineTo(tai.w / 2, tai.h); sh.lineTo(-tai.w / 2, tai.h); sh.lineTo(-tai.w / 2, -1);
    const hole = new THREE.Path();
    hole.moveTo(-arch.w / 2, arch.floor); hole.lineTo(arch.w / 2, arch.floor); hole.lineTo(arch.w / 2, arch.spring); hole.absarc(0, arch.spring, arch.w / 2, 0, Math.PI, false); hole.lineTo(-arch.w / 2, arch.floor);
    sh.holes.push(hole);
    const tg = new THREE.ExtrudeGeometry(sh, { depth: tai.d, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -tai.d / 2).rotateY(Math.PI / 2).toNonIndexed();
    tg.computeVertexNormals(); stoneUV(tg); stoneParts.push(tg);
    // 城台顶外侧一道矮垛墙（照片里披檐外露出一圈墙沿）
    for (const sx of [1, -1]) { const b = new THREE.BoxGeometry(0.5, 0.7, tai.w).translate(sx * (tai.d / 2 - 0.25), tai.h + 0.35, 0).toNonIndexed(); stoneUV(b); stoneParts.push(b); }
  }
  // ---- 两侧城墙（梯形断面 + 城外一侧垛墙和垛子），沿 z 各一段 ----
  if (o.wings !== false && !o.towerOnly) {
    for (const sz of [1, -1]) {
      const z0 = sz * (tai.w / 2 - 0.5), z1 = sz * (tai.w / 2 + wall.len);
      const sh = new THREE.Shape(); // 断面（x, y），城外 +x
      sh.moveTo(-wall.bot / 2, -1); sh.lineTo(wall.bot / 2, -1); sh.lineTo(wall.top / 2, wall.h); sh.lineTo(-wall.top / 2, wall.h); sh.lineTo(-wall.bot / 2, -1);
      const L = Math.abs(z1 - z0);
      const g = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false }).translate(0, 0, Math.min(z0, z1)).toNonIndexed(); stoneUV(g); stoneParts.push(g);
      const pw = new THREE.BoxGeometry(0.5, wall.para, L).translate(wall.top / 2 - 0.25, wall.h + wall.para / 2, (z0 + z1) / 2).toNonIndexed(); stoneUV(pw); stoneParts.push(pw);
      const pi = new THREE.BoxGeometry(0.4, 0.6, L).translate(-wall.top / 2 + 0.2, wall.h + 0.3, (z0 + z1) / 2).toNonIndexed(); stoneUV(pi); stoneParts.push(pi); // 城里一侧女墙
      for (let t = 0.6; t + merlon.len < L; t += merlon.len + merlon.gap) { const zc = Math.min(z0, z1) + t + merlon.len / 2; const m = new THREE.BoxGeometry(merlon.t, merlon.h, merlon.len).translate(wall.top / 2 - 0.25 - 0.06, wall.h + wall.para + merlon.h / 2, zc).toNonIndexed(); stoneUV(m); stoneParts.push(m); }
    }
  }
  if (stoneParts.length) { const stone = new THREE.Mesh(mergeGeometries(stoneParts), o.wallMat); stone.name = '城台城墙'; stone.castShadow = stone.receiveShadow = true; grp.add(stone); }

  // ---- 门洞：两扇木门，白天开着，装在城外那头往里 1.2 米，门扇转到贴着门洞两侧 ----
  if (!o.towerOnly) {
    const doorWood = new THREE.MeshStandardMaterial({ color: '#4a3424', roughness: 0.9, userData: { envScale: 0.4 } });
    const dh = arch.spring + arch.w / 2 - 0.6, leaf = arch.w / 2 - 0.05;
    const fixed = [-1, 1].map((sz) => new THREE.BoxGeometry(leaf, dh, 0.12).translate(tai.d / 2 - 1.2 - leaf / 2, dh / 2 + 0.05, sz * (arch.w / 2 - 0.14))); // 门扇顺着门洞贴侧壁
    const dm = new THREE.Mesh(mergeGeometries(fixed), doorWood); dm.name = '城门门扇'; grp.add(dm);
    // 门洞地面石板
    const fl = new THREE.Mesh(new THREE.BoxGeometry(tai.d + 0.2, 0.1, arch.w - 0.02), o.wallMat); fl.receiveShadow = true; fl.name = '门洞地面'; grp.add(fl);
  }

  // ---- 城楼：构件库"杭州厅堂"，底层外廊一圈柱 + 披檐、中层深色墙开小窗、腰檐、上层、重檐歇山 [推测：尺寸] ----
  const hall = createHall({
    width: 18, depth: 7.6, bays: 7, storeys: 2, storey1: 3.0, storey2: 2.7, storey3: 2.7, upperInset: 0.2, upperInset3: 0.45,
    veranda: 1.55, /* 12-14 用户：外廊柱子悬在城台外。1.9 时连主楼进深 7.6 共 11.4 米，城台只有 11 米；改 1.55 → 10.7 米，两边各留 15 厘米 */ skirtOver: 1.6, roofOver: 1.4, roofHeight: 3.2, lift: 0.85, /* 照片里城楼横向很宽、层高矮，底下披檐盖满城台顶 */
    front: 'window', back: 'window', sillHeight: 1.0, upperPlain: true, upperWin: { front: 'all', back: 'all' },
    plaque: '武林', woodColor: '#2f2620', wallColor: '#7b7369', aged: 0.6, agedSeed: 113, /* 12-14 用户：正面（一、二层）是深色砖墙，调淡一点和深色窗框分开（原 #615a52）；侧面做旧白墙见下；木头保持深色。设计稿 4 白墙淡木头不对，已退回 */
  });
  // 底层两头山墙是白墙（用户 12-14："城门楼一层侧面的两个是白色的……可以稍微做得旧一点，但得是白墙"；照片左边一层山墙也是白的）。
  // 厅自带的山墙是深色，外面贴一层做旧白粉墙盖住：外皮比原山墙凸 6 厘米
  {
    /* 二层两头也是白墙（用户 12-14："如果三层的话，第二层的侧面也是白墙面"）。尺寸同 createHall：一层墙 0–3.0 米、半面阔 9；
       二层每边缩 0.2（半面阔 8.8、半进深 3.6），墙脚在 3.0 + 0.75 − 0.05 = 3.7，高 2.7 */
    const t = 0.12, tex = agedWallTexture(171, 0.7, 0, 0.5); tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(7.5 / 6, 1);
    const pl = new THREE.MeshStandardMaterial({ map: tex, color: '#ebe6da', roughness: 0.97, userData: { envScale: 0.4 } });
    const parts: THREE.BufferGeometry[] = [];
    for (const [hx, D, y0, H] of [[9, 7.5, 0, 3.0], [8.8, 7.1, 3.7, 2.64]] as const)
      for (const s of [-1, 1]) parts.push(new THREE.BoxGeometry(t, H, D).translate(s * (hx + 0.06 - t / 2 + 0.06), y0 + H / 2, 0));
    const m = new THREE.Mesh(mergeGeometries(parts), pl); m.name = '白山墙（一、二层）'; m.castShadow = m.receiveShadow = true; hall.add(m);
    /* 转角立深色木角柱，把白侧墙和正面砖墙分开（用户 12-14："二楼正面的墙……要和旁边的侧墙稍微区分开来"） */
    const posts: THREE.BufferGeometry[] = [];
    for (const [hx, hd, y0, H] of [[9, 3.8, 0, 3.0], [8.8, 3.6, 3.7, 2.64]] as const)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) posts.push(new THREE.BoxGeometry(0.28, H, 0.28).translate(sx * (hx + 0.02), y0 + H / 2, sz * (hd + 0.02)));
    const pm = new THREE.Mesh(mergeGeometries(posts), new THREE.MeshStandardMaterial({ color: '#2f2620', roughness: 0.85, userData: { envScale: 0.4 } })); pm.name = '转角木柱'; pm.castShadow = true; hall.add(pm);
    /* 一楼正面砖墙再淡一点（用户 12-14："一楼正面的墙可以稍微再做淡一点点"）：厅的墙是一块网格，按三角形高度拆出一楼那部分换个材质 */
    const wallMesh: THREE.Mesh[] = [];
    hall.traverse((o) => { const mm = o as THREE.Mesh; const mt = mm.material as THREE.MeshStandardMaterial | undefined; if (mm.isMesh && mt?.color?.getHex() === 0x7b7369) wallMesh.push(mm); });
    for (const wm of wallMesh) {
      const g = wm.geometry.index ? wm.geometry.toNonIndexed() : wm.geometry, pa = g.getAttribute('position');
      const lo: number[] = [], hi: number[] = [];
      for (let t = 0; t < pa.count; t += 3) ((pa.getY(t) + pa.getY(t + 1) + pa.getY(t + 2)) / 3 < 3.35 ? lo : hi).push(t);
      if (!lo.length || !hi.length) continue;
      const pick = (ids: number[]) => { const ng = new THREE.BufferGeometry(); for (const [k, at] of Object.entries(g.attributes)) { const A = at as THREE.BufferAttribute, out = new Float32Array(ids.length * 3 * A.itemSize); ids.forEach((t, i) => { for (let v = 0; v < 3; v++) for (let c = 0; c < A.itemSize; c++) out[(i * 3 + v) * A.itemSize + c] = A.array[(t + v) * A.itemSize + c]; }); ng.setAttribute(k, new THREE.BufferAttribute(out, A.itemSize)); } return ng; };
      wm.geometry = pick(hi);
      const m1 = (wm.material as THREE.MeshStandardMaterial).clone(); m1.color.set('#c2baae');
      const low = new THREE.Mesh(pick(lo), m1); low.position.copy(wm.position); low.rotation.copy(wm.rotation); low.scale.copy(wm.scale); low.name = '一楼正面砖墙'; low.castShadow = low.receiveShadow = true; wm.parent!.add(low);
    }
  }
  hall.rotation.y = Math.PI / 2; // 厅的面阔（x）转到沿墙（z），正面（+z）转到城外（+x）
  hall.position.y = tai.h + 0.05;
  hall.name = '城楼';
  grp.add(hall);
  // 匾换成白底黑字、放大（照片里匾约占上层面阔的四分之一）
  hall.traverse((m) => {
    const mesh = m as THREE.Mesh; const geo = mesh.geometry as THREE.PlaneGeometry | undefined;
    if (geo?.type === 'PlaneGeometry' && geo.parameters.width === 2.8 && geo.parameters.height === 0.8) {
      mesh.material = new THREE.MeshStandardMaterial({ map: plaqueTex(), roughness: 0.8, userData: { envScale: 0.4 } });
      mesh.scale.set(1.5, 1.4, 1); mesh.position.y -= 0.62; /* 夹在平座栏杆顶（上层地面 + 0.9）和檐枋（上层顶 − 0.35）之间 */ mesh.position.z += 0.1; /* 往外挪 10 厘米：上层正面中柱外皮在 ud + 0.09，原位 ud + 0.06 被柱子切成两半 */ mesh.name = '武林匾';
    }
  });
  // 门窗格子压暗（照片里城楼通体深色木板墙，看不出红格子）
  hall.traverse((m) => { const mat = (m as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (mat?.map && mat.color.getHex() === 0xffffff && !mat.userData?.roof && (m as THREE.Mesh).name !== '武林匾') mat.color.setScalar(0.32); });
  // 正脊：透空花脊（加高一截）+ 大鸱吻。找厅自带的脊（0.35 见方长条）和正吻（0.3×0.9×0.4）
  {
    const rtex = ridgeTex();
    let ridge: THREE.Mesh | undefined; const kisses: THREE.Mesh[] = [];
    hall.traverse((m) => { const g = (m as THREE.Mesh).geometry as THREE.BoxGeometry | undefined; if (g?.type !== 'BoxGeometry') return; const p = g.parameters; if (p.height === 0.35 && p.depth === 0.35 && p.width > 5) ridge = m as THREE.Mesh; if (p.width === 0.3 && p.height === 0.9 && p.depth === 0.4) kisses.push(m as THREE.Mesh); });
    if (ridge) {
      const L = (ridge.geometry as THREE.BoxGeometry).parameters.width - 1.2, y = ridge.position.y + 0.17;
      rtex.repeat.set(Math.max(2, Math.round(L / 2.6)), 1); /* 一格约 2.6 米，远看还认得出钱纹 */
      const pm = new THREE.MeshStandardMaterial({ map: rtex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, userData: { envScale: 0.25, roof: true } });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.75).translate(0, y + 0.375, 0), pm); panel.name = '透空花脊'; hall.add(panel);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(L + 0.2, 0.16, 0.24).translate(0, y + 0.8, 0) /* 厚 0.24，侧面不和鸱吻（0.3）共面 */, ridge.material as THREE.Material); hall.add(cap);
      // 鸱吻：侧影是一条往里卷的鱼尾（挤出 0.35 厚），立在脊两头
      const sh = new THREE.Shape();
      sh.moveTo(0, 0); sh.lineTo(0.75, 0); sh.quadraticCurveTo(0.9, 0.7, 0.55, 1.3); sh.quadraticCurveTo(0.2, 1.75, -0.25, 1.55); sh.quadraticCurveTo(0.15, 1.35, 0.25, 1.0); sh.quadraticCurveTo(0.2, 0.5, 0, 0.35); sh.lineTo(0, 0);
      const kg = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false, curveSegments: 6 }).translate(-0.55, 0, -0.15); /* 厚 0.3，比脊（0.35）窄，侧面不和脊共面 */
      for (const s of [-1, 1]) { const k = new THREE.Mesh(kg, ridge.material as THREE.Material); k.position.set(s * (L / 2 + 0.25), y - 0.05, 0); k.scale.set(s, 1, 1); /* 卷尾朝里（脊中间） */ hall.add(k); }
      for (const k of kisses) k.visible = false;
    }
  }

  // ---- 藤草：城台和城墙两面一团团爬藤（照 Liddell 水彩），墙顶、城台顶一丛丛荒草 [推测] ----
  if (o.weeds !== false) {
    let sd = 4127; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const vineMat = createLeafMaterial('#9aa586', vineTex(17)); vineMat.userData.envScale = 0.5;
    const spots: THREE.Matrix4[] = [];
    const faceAt = (sx: number, z: number) => { // 墙面外皮 x（城台面或梯形墙面），和高 y 处
      return (y: number) => Math.abs(z) < tai.w / 2 ? sx * (tai.d / 2) : sx * (wall.bot / 2 - (wall.bot - wall.top) / 2 * (y + 1) / (wall.h + 1));
    };
    for (let k = 0; k < 150; k++) {
      const sx = r() < 0.6 ? 1 : -1, z = (r() * 2 - 1) * (tai.w / 2 + wall.len - 2);
      const topY = Math.abs(z) < tai.w / 2 ? tai.h : wall.h;
      const hgt = 2 + r() * 3.5, y = r() < 0.7 ? topY - hgt / 2 + 0.2 : hgt / 2 - 0.3 + r() * 1.5; // 多半从墙上沿垂下来，少数从墙脚往上爬
      if (Math.abs(z) < arch.w / 2 + 1 && y < arch.spring + arch.w / 2 + 0.6) continue; // 门洞口不挡
      const fx = faceAt(sx, z)(y), s = 2 + r() * 2.5;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(fx + sx * 0.06, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, (r() - 0.5) * 0.08)), new THREE.Vector3(s, hgt, 1));
      spots.push(m);
    }
    const vines = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), vineMat, spots.length);
    spots.forEach((m, i) => vines.setMatrixAt(i, m)); vines.name = '墙面藤'; grp.add(vines);
    const grassMat = createLeafMaterial('#b7b48a', grassTex(29)); grassMat.userData.envScale = 0.55;
    const cross = mergeGeometries([0, 1].map((k) => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((k / 2) * Math.PI)));
    const gsp: THREE.Matrix4[] = [];
    for (let k = 0; k < 160; k++) {
      const z = (r() * 2 - 1) * (tai.w / 2 + wall.len - 1);
      const onTai = Math.abs(z) < tai.w / 2;
      const x = onTai ? (r() < 0.5 ? 1 : -1) * (tai.d / 2 - 0.6 - r() * 0.6) : (r() * 2 - 1) * (wall.top / 2 - 0.7);
      if (onTai && Math.abs(z) < 9.5 && Math.abs(x) < 5.2) continue; // 城楼外廊里不长
      const y = onTai ? tai.h : wall.h, s = 0.5 + r() * 0.9;
      gsp.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * Math.PI, 0)), new THREE.Vector3(s, s * (0.8 + r() * 0.6), s)));
    }
    const grass = new THREE.InstancedMesh(cross, grassMat, gsp.length);
    gsp.forEach((m, i) => grass.setMatrixAt(i, m)); grass.name = '墙顶荒草'; grp.add(grass);
    { const n = cross.getAttribute('normal') as THREE.BufferAttribute; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); } // 草卡片法线朝上（同蕉石鸣琴），不随视角忽明忽暗
  }
  grp.traverse((m) => { const mat = (m as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (mat && mat.userData && mat.userData.envScale === undefined) mat.userData.envScale = 0.4; });
  return grp;
}

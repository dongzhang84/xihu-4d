import * as THREE from 'three';

/** 浣纱河样板的贴图（2026-12-14）。都在画布上现画，近看 3–4 米要清楚，所以一张 1024–2048。随机数固定种子，每次一样。 */
export const rnd = (seed: number) => { let s = seed || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
type G2 = CanvasRenderingContext2D;
function canvas(w: number, h: number, draw: (g: G2) => void): HTMLCanvasElement { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); return c; }
function tex(c: HTMLCanvasElement, repeat: boolean, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const speck = (g: G2, r: () => number, x: number, y: number, w: number, h: number, n: number, a: number) => {
  for (let k = 0; k < n; k++) { const v = r() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v * 0.9},${a * r()})`; g.fillRect(x + r() * w, y + r() * h, 1 + r() * 3, 1 + r() * 2); }
};
const blob = (g: G2, x: number, y: number, rr: number, c: string, a: number) => { const q = g.createRadialGradient(x, y, 0, x, y, rr); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); };

/** 乱块石驳岸：长短不一的石块，缝里塞小石片（照旗营驳岸照片）。一张 3 米 */
export function stoneWall() {
  const S = 1024, r = rnd(17), px = S / 3;
  const c = canvas(S, S, (g) => {
    g.fillStyle = '#34322b'; g.fillRect(0, 0, S, S);
    const rows: number[] = []; let t = 0; while (t < S - 50) { const h = px * (0.09 + r() * 0.17); rows.push(h); t += h; } const k = S / t;
    let y = 0;
    for (const h0 of rows) {
      const h = h0 * k; let x = 0; const off = r() * 200;
      while (x < S) {
        let w = r() < 0.3 ? px * (0.07 + r() * 0.09) : px * (0.16 + r() * 0.44); if (S - x - w < px * 0.12) w = S - x;
        const v = 74 + r() * 58, wm = r() * 14, j = () => (r() - 0.5) * 9;
        for (const dx of [off - S, off]) {
          g.fillStyle = `rgb(${v + wm},${v + wm * 0.6},${v - 7})`;
          g.beginPath(); const m = 2 + r() * 2.5; g.moveTo(x + dx + m + j() * 0.4, y + m + j() * 0.5); g.lineTo(x + dx + w * 0.5, y + m + j() * 0.6); g.lineTo(x + dx + w - m + j() * 0.4, y + m + j() * 0.5); g.lineTo(x + dx + w - m + j() * 0.4, y + h - m + j() * 0.5); g.lineTo(x + dx + w * 0.4, y + h - m + j() * 0.6); g.lineTo(x + dx + m + j() * 0.4, y + h - m + j() * 0.5); g.closePath(); g.fill();
          g.fillStyle = 'rgba(255,250,235,.10)'; g.fillRect(x + dx + 6, y + 5, Math.max(0, w - 12), 3);
          g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x + dx + 6, y + h - 9, Math.max(0, w - 12), 4);
          speck(g, r, x + dx + 5, y + 5, w - 10, h - 10, Math.round(w * h * 0.018), 0.13);
        }
        x += w;
      }
      y += h;
    }
    for (let q = 0; q < 46; q++) blob(g, r() * S, r() * S, 40 + r() * 130, r() < 0.7 ? '36,44,26' : '150,145,125', 0.26);
  });
  return tex(c, true);
}

/** 竖木板：每块宽 0.18–0.28 米，风化灰褐、木纹、钉眼。一张 3 米 */
export function planks() {
  const S = 1024, r = rnd(5), px = S / 3;
  const c = canvas(S, S, (g) => {
    g.fillStyle = '#15100c'; g.fillRect(0, 0, S, S); let x = 0;
    while (x < S) {
      let w = px * (0.18 + r() * 0.1); if (S - x - w < px * 0.12) w = S - x;
      const v = 0.82 + r() * 0.36, gy = r() * 14;
      g.fillStyle = `rgb(${(128 + gy) * v},${(106 + gy) * v},${(84 + gy * 1.3) * v})`; g.fillRect(x + 1.5, 0, w - 3, S);
      for (let k = 0; k < w * 1.1; k++) { const gx = x + 2 + r() * (w - 4), a = 0.05 + r() * 0.17; g.strokeStyle = r() < 0.65 ? `rgba(30,20,12,${a})` : `rgba(215,195,165,${a * 0.7})`; g.lineWidth = 0.6 + r() * 1.3; g.beginPath(); const y0 = r() * S, L = 80 + r() * 600; for (const dy of [0, -S]) { g.moveTo(gx, y0 + dy); g.bezierCurveTo(gx + (r() - 0.5) * 5, y0 + dy + L * 0.3, gx + (r() - 0.5) * 5, y0 + dy + L * 0.7, gx, y0 + dy + L); } g.stroke(); }
      for (const ny of [0.09, 0.42, 0.75]) { g.fillStyle = 'rgba(20,14,10,.85)'; g.fillRect(x + w * 0.3, ny * S, 4, 4); g.fillRect(x + w * 0.7, ny * S + 2, 4, 4); g.fillStyle = 'rgba(30,20,14,.18)'; g.fillRect(x + w * 0.3, ny * S, 3, 60); }
      x += w;
    }
    for (let q = 0; q < 14; q++) blob(g, r() * S, r() * S, 60 + r() * 120, r() < 0.5 ? '25,20,14' : '170,160,140', 0.14);
  });
  return tex(c, true);
}

/** 旧白粉墙：宽 12 米、高 7 米一张（v 0 = 墙脚）。水渍、霉斑、几处剥落露出青砖 */
export function plaster() {
  const W = 2048, H = 1194, r = rnd(29), px = W / 12;
  const c = canvas(W, H, (g) => {
    g.fillStyle = '#bdb6a5'; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 150; k++) blob(g, r() * W, r() * H, 40 + r() * 170, r() < 0.62 ? '96,90,76' : '226,221,206', 0.2);
    // 雨痕：一缕缕细而弯，粗细、深浅都在变（不是整齐竖条）
    for (let k = 0; k < 120; k++) { const cx = r() * W, top = r() < 0.65 ? 0 : H * (0.25 + r() * 0.35), sp = 30 + r() * 110; blob(g, cx, top + 30, sp, '70,66,54', 0.22); for (let j = 0; j < 9; j++) { const x = cx + (r() - 0.5) * sp, L = H * (0.06 + r() * r() * 0.5), w = 1 + r() * 4, ph = r() * 9; for (let y = 0; y < L; y += 4) { g.fillStyle = `rgba(62,58,48,${(0.06 + r() * 0.17) * (1 - y / L)})`; g.fillRect(x + Math.sin(y * 0.013 + ph) * 5 + (r() - 0.5) * 2, top + y, w * (0.5 + r()), 5); } } }
    // 剥落露砖
    for (let k = 0; k < 12; k++) {
      const cx = r() * W, cy = H * (k < 7 ? 0.8 + r() * 0.18 : 0.15 + r() * 0.5), R = px * (0.2 + r() * 0.45), n = 90, f1 = r() * 6, f2 = r() * 6; g.save(); g.beginPath();
      for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, q = R * (0.66 + 0.17 * Math.sin(a * 2 + f1) + 0.12 * Math.sin(a * 5 + f2) + 0.07 * Math.sin(a * 11 + f1) + (r() - 0.5) * 0.06); g.lineTo(cx + Math.cos(a) * q * 1.5, cy + Math.sin(a) * q); }
      g.closePath(); g.strokeStyle = 'rgba(96,90,76,.4)'; g.lineWidth = 16; g.stroke(); g.strokeStyle = 'rgba(60,55,44,.5)'; g.lineWidth = 4; g.stroke(); g.clip(); g.fillStyle = '#6f6a60'; g.fillRect(cx - R * 2.5, cy - R * 1.6, R * 5, R * 3.2);
      for (let by = cy - R * 1.6, row = 0; by < cy + R * 1.6; by += px * 0.06, row++) for (let bx = cx - R * 2.5 - (row % 2) * px * 0.13; bx < cx + R * 2.5; bx += px * 0.26) { const v = 84 + r() * 34; g.fillStyle = `rgb(${v},${v - 1},${v - 5})`; g.fillRect(bx, by, px * 0.26 - 2.5, px * 0.06 - 2.5); }
      g.restore();
    }
    const eg = g.createLinearGradient(0, 0, 0, H * 0.16); eg.addColorStop(0, 'rgba(60,57,48,.5)'); eg.addColorStop(1, 'rgba(60,57,48,0)'); g.fillStyle = eg; g.fillRect(0, 0, W, H * 0.16);
    const q = g.createLinearGradient(0, H * 0.8, 0, H); q.addColorStop(0, 'rgba(52,54,40,0)'); q.addColorStop(1, 'rgba(46,50,36,.78)'); g.fillStyle = q; g.fillRect(0, H * 0.8, W, H * 0.2);
    for (let k = 0; k < 2600; k++) { const y = H - Math.pow(r(), 2.2) * H * 0.22; g.fillStyle = `rgba(${44 + r() * 25},${58 + r() * 26},${32 + r() * 12},${0.12 + r() * 0.25})`; g.fillRect(r() * W, y, 2 + r() * 7, 2 + r() * 4); }
    speck(g, r, 0, 0, W, H, 16000, 0.09);
  });
  const t = tex(c, true); t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/** 门窗图集 2048²：一块材质画完所有门窗、花格栏板。rect = [u0, v0, u1, v1] */
export const AT = { casement: [0, 0.5, 0.25, 1], shutter: [0.25, 0.5, 0.5, 1], door: [0.5, 0.5, 0.75, 1], small: [0.75, 0.75, 1, 1], dark: [0.8, 0.55, 0.95, 0.7], fret: [0, 0.25, 0.75, 0.5] } as const;
export function atlas() {
  const S = 2048, r = rnd(41);
  const c = canvas(S, S, (g) => {
    g.fillStyle = '#17120e'; g.fillRect(0, 0, S, S);
    const wood = (x: number, y: number, w: number, h: number, R: number, G: number, B: number) => { const v = 0.9 + r() * 0.2; g.fillStyle = `rgb(${R * v},${G * v},${B * v})`; g.fillRect(x, y, w, h); for (let k = 0; k < (w * h) / 260; k++) { g.fillStyle = `rgba(${r() < 0.6 ? '30,20,12' : '230,215,190'},${0.05 + r() * 0.1})`; if (h > w) g.fillRect(x + r() * w, y + r() * h, 1.2, Math.min(h * 0.4, 10 + r() * 60)); else g.fillRect(x + r() * w, y + r() * h, Math.min(w * 0.4, 10 + r() * 60), 1.2); } };
    const frame = (x: number, y: number, w: number, h: number, t: number, c3: [number, number, number]) => { wood(x, y, t, h, ...c3); wood(x + w - t, y, t, h, ...c3); wood(x, y, w, t, ...c3); wood(x, y + h - t, w, t, ...c3); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + t, y + t, w - 2 * t, 5); g.fillRect(x + t, y + t, 4, h - 2 * t); };
    const pale: [number, number, number] = [136, 120, 97], dk: [number, number, number] = [92, 70, 52];
    // 格子窗扇（照 UMN 木楼照片：2 × 4 格，浅色木框；窗格后面深，个别糊纸发白）
    g.fillStyle = '#20231f'; g.fillRect(0, 0, 512, 1024);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) { const p = r(); const x = 46 + i * 214, y = 46 + j * 236; if (p < 0.3) { g.fillStyle = 'rgba(190,178,148,.85)'; g.fillRect(x, y, 206, 228); blob(g, x + 60, y + 150, 90, '120,100,70', 0.4); } else { const q = g.createLinearGradient(x, y, x + 206, y + 228); q.addColorStop(0, '#2c322f'); q.addColorStop(0.5, '#171a18'); q.addColorStop(1, '#262b28'); g.fillStyle = q; g.fillRect(x, y, 206, 228); } }
    frame(0, 0, 512, 1024, 46, pale); wood(246, 46, 20, 932, ...pale); for (let j = 1; j < 4; j++) wood(46, 36 + j * 236, 420, 18, ...pale);
    // 木窗板
    for (let k = 0; k < 4; k++) { wood(512 + k * 128 + 2, 0, 124, 1024, ...dk); } for (const y of [90, 480, 880]) { wood(520, y, 496, 46, 74, 56, 42); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(520, y + 46, 496, 6); }
    // 两扇木板门：门框、门环、门槛
    for (let k = 0; k < 6; k++) wood(1024 + 24 + k * 78, 0, 75, 1024, 84, 64, 48); g.fillStyle = '#0d0a08'; g.fillRect(1024 + 252, 0, 8, 1024); frame(1024, 0, 512, 1100, 30, [66, 49, 37]); for (const y of [180, 760]) { wood(1056, y, 190, 34, 68, 51, 38); wood(1268, y, 190, 34, 68, 51, 38); }
    for (const x of [1236, 1276]) { g.strokeStyle = '#8a8270'; g.lineWidth = 6; g.beginPath(); g.arc(x, 500, 18, 0, 7); g.stroke(); }
    // 小窗：木棂
    g.fillStyle = '#141613'; g.fillRect(1536, 0, 512, 512); for (let k = 1; k < 7; k++) wood(1536 + k * 73 - 9, 0, 18, 512, 112, 90, 68); wood(1536, 246, 512, 20, 112, 90, 68); frame(1536, 0, 512, 512, 44, [104, 82, 62]);
    g.fillStyle = '#100e0c'; g.fillRect(1600, 600, 360, 340);
    // 花格栏板：1536 × 512，万字、步步锦一类的短棂拼成（几何镂空，照同一张照片）
    g.fillStyle = '#3d3126'; g.fillRect(0, 1024, 1536, 512); const L: [number, number, number] = [128, 110, 86], u = 48;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 30; i++) { const x = 30 + i * u, y = 1024 + 44 + j * 53; if ((i + j) % 2 === 0) wood(x, y, u, 15, ...L); else wood(x + u / 2 - 7, y - 4, 15, 57, ...L); if ((i + 2 * j) % 5 === 0) wood(x - 2, y, 15, 53, ...L); }
    frame(0, 1024, 1536, 512, 40, L); for (const x of [498, 998]) wood(x, 1024, 36, 512, ...L);
  });
  return tex(c, false);
}

/** 竹篾编席（船篷）：一张 0.5 米 */
export function matting() {
  const S = 512, r = rnd(8);
  const c = canvas(S, S, (g) => { g.fillStyle = '#2b2419'; g.fillRect(0, 0, S, S); const n = 16, u = S / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = 118 + r() * 60, h = (i + j) % 4 < 2; g.fillStyle = `rgb(${v},${v * 0.88},${v * 0.64})`; if (h) g.fillRect(i * u, j * u + 2, u + 1, u - 4); else g.fillRect(i * u + 2, j * u, u - 4, u + 1); g.fillStyle = 'rgba(0,0,0,.16)'; if (h) g.fillRect(i * u, j * u + u / 2, u, 2); else g.fillRect(i * u + u / 2, j * u, 2, u); }
    for (let k = 0; k < 8; k++) blob(g, r() * S, r() * S, 50 + r() * 60, '30,26,18', 0.2); });
  return tex(c, true);
}

/** 小青瓦一垄：中间瓦背亮、两边瓦沟黑，一片压一片。宽 1 垄、长 1 米 */
export function tiles() {
  const c = canvas(128, 512, (g) => { const r = rnd(3); for (let k = 0; k < 8; k++) { const v = 0.8 + r() * 0.45, q = g.createLinearGradient(0, 0, 128, 0); const m = (a: number) => `rgb(${a * v},${(a + 1) * v},${(a + 2) * v})`; q.addColorStop(0, m(13)); q.addColorStop(0.5, m(50)); q.addColorStop(1, m(13)); g.fillStyle = q; g.fillRect(0, k * 64, 128, 64); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, k * 64, 128, 6); g.fillStyle = 'rgba(190,195,190,.13)'; g.fillRect(0, k * 64 + 7, 128, 4); } speck(g, r, 0, 0, 128, 512, 900, 0.14); });
  return tex(c, true);
}

/** 岸缝里的草：一丛，透明底 */
export function weeds() {
  const c = canvas(256, 256, (g) => { const r = rnd(12); for (let k = 0; k < 95; k++) { const x = 128 + (r() - 0.5) * 110, t = (r() - 0.5) * 170, h = 80 + r() * 160, v = r(); g.strokeStyle = `rgb(${62 + v * 55},${82 + v * 50},${36 + v * 26})`; g.lineWidth = 2 + r() * 3.5; g.beginPath(); g.moveTo(x, 256); g.quadraticCurveTo(x + t * 0.2, 256 - h * 0.7, x + t, 256 - h * (0.75 + r() * 0.25)); g.stroke(); } });
  return tex(c, false);
}

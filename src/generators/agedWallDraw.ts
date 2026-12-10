import { rng } from './rng';

/** 做旧白粉墙贴图的画法（从 gardenWall.ts 挪出来，2026-12-09 手机精简 3D 和加载 第 2 步 A）：不引 three，主线程和后台线程（agedWallWorker.ts）共用同一段代码 */
export function drawAgedWall<C extends HTMLCanvasElement | OffscreenCanvas>(seed: number, strength: number, buried: number, desat: number, mk: (w: number, h: number) => C): C {
  const W = 768, H = 384;
  const c = mk(W, H);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const r = rng(seed);
  g.fillStyle = '#bcb5a5';
  g.fillRect(0, 0, W, H);
  // 大斑块：粉层新旧不一
  for (let k = 0; k < 60; k++) {
    const x = r() * W, y = r() * H, rad = 20 + r() * 90;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.6;
    gr.addColorStop(0, dark ? 'rgba(120,112,95,0.16)' : 'rgba(225,220,208,0.18)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // 檐下雨痕：从墙顶往下的竖条，越往下越淡
  // 雨痕：一段一段、宽窄不一、边缘不齐（不是整齐的竖条），集中在几处（檐口漏水的地方）
  for (let k = 0; k < 14; k++) {
    const cx = r() * W, spread = 20 + r() * 70, n = 3 + Math.floor(r() * 6), top = r() * H * 0.04;
    for (let j = 0; j < n; j++) {
      const x = cx + (r() - 0.5) * spread, len = H * (0.08 + r() * r() * 0.5), w = 1 + r() * 4;
      for (let y = 0; y < len; y += 3) {
        const a = (0.1 + r() * 0.12) * (1 - y / len);
        g.fillStyle = `rgba(78,72,62,${a})`;
        g.fillRect(x + Math.sin((y + j * 7) * 0.05) * 2, top + y, w * (0.6 + r() * 0.8), 3);
      }
    }
  }
  // 一整条檐下的灰（雨水溅、灰尘）
  const eg = g.createLinearGradient(0, 0, 0, H * 0.1);
  eg.addColorStop(0, 'rgba(70,68,60,0.35)'); eg.addColorStop(1, 'rgba(70,68,60,0)');
  g.fillStyle = eg; g.fillRect(0, 0, W, H * 0.1);
  // 墙脚：埋深（v 0–0.25 约 0.8 米在地下）以上半米发黑、带青苔（画布 y 向下，墙脚在底部）
  const foot = H * (1 - buried - 0.25); // 从这里往下（地面以上约半米开始）发暗
  const gr = g.createLinearGradient(0, foot, 0, H);
  gr.addColorStop(0, 'rgba(60,62,48,0)');
  gr.addColorStop(0.4, 'rgba(62,62,50,0.4)');
  gr.addColorStop(0.55, 'rgba(50,54,40,0.7)');
  gr.addColorStop(1, 'rgba(40,45,32,0.9)');
  g.fillStyle = gr;
  g.fillRect(0, foot, W, H - foot);
  // 墙脚青苔：细碎的小点连成不规则的片（不是一个个圆斑）
  for (let k = 0; k < 40; k++) {
    const cx = r() * W, cy = H * (1 - buried - 0.13 + r() * 0.18), sx = 15 + r() * 60, sy = 6 + r() * 25;
    for (let j = 0; j < 260; j++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r());
      g.fillStyle = `rgba(${50 + r() * 25},${66 + r() * 25},${36 + r() * 15},${0.08 + r() * 0.14})`;
      g.fillRect(cx + Math.cos(a) * d * sx, cy + Math.sin(a) * d * sy, 1 + r() * 3, 1 + r() * 2);
    }
  }
  // 檐下一点青苔、霉斑
  for (let k = 0; k < 25; k++) {
    const x = r() * W, y = r() * H * 0.08, rad = 6 + r() * 22;
    const m = g.createRadialGradient(x, y, 0, x, y, rad);
    m.addColorStop(0, 'rgba(70,82,55,0.4)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // 细碎的污点
  for (let k = 0; k < 1500; k++) {
    g.fillStyle = `rgba(80,75,65,${r() * 0.12})`;
    g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
  }
  // 轻度做旧：整张再罩一层原色，罩得越厚越新
  if (strength < 1) { g.globalAlpha = 1 - strength; g.fillStyle = '#bcb5a5'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  if (desat > 0) { g.globalCompositeOperation = 'saturation'; g.globalAlpha = desat; g.fillStyle = '#808080'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
  return c;
}

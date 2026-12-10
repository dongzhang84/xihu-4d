import { drawAgedWall } from './agedWallDraw';

/** 后台线程画做旧墙（2026-12-09 手机精简 3D 和加载 第 2 步 A）：收到清单（seed|strength|buried|desat），按顺序一张张画，画好一张送回一张 */
self.onmessage = (e: MessageEvent<string[]>) => {
  for (const key of e.data) {
    const [seed, strength, buried, desat] = key.split('|').map(Number);
    const c = drawAgedWall(seed, strength, buried, desat, (w, h) => new OffscreenCanvas(w, h));
    const bmp = c.transferToImageBitmap();
    (self as unknown as Worker).postMessage({ key, bmp }, [bmp]);
  }
};

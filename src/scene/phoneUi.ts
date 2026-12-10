/**
 * 手机界面（2026-12-10 手机精简 3D 和加载 Part VI 第 5 步，用户定：以横屏为准）。只在判成手机（body.phone，boot.ts 加）时起作用。
 * - 竖着拿：整屏盖一层“把手机横过来看”，3D 在后面照样加载。
 * - 横屏：标签栏两行都收成一行、能左右滑，字和按钮小一号。指北针缩小、不显示“朝某看”。左下角提示换成手指的说法。
 * - 全屏：安卓第一次在画面上点一下就进全屏、锁横屏（浏览器的地址栏、底栏占掉一大半高度，12-10 模拟器上网页只剩 251 像素高）。
 *   iPhone 网页不能自己全屏，提示一次“添加到主屏幕可以全屏”。
 * - 加载提示在矮屏幕（高 500 以下）上缩小、往下放。
 */
const CSS = `
body.phone #tabs { top: 6px; left: 8px; right: 62px; transform: none; width: auto; max-width: none; align-items: flex-start; gap: 4px; font-size: 12px; }
body.phone #tabs .row { flex-wrap: nowrap; justify-content: flex-start; gap: 4px; }
body.phone #tabs button { padding: 5px 10px; }
body.phone #tabs .sub button { padding: 4px 9px; font-size: 12px; }
body.phone #compass { top: 6px; right: 6px; width: 50px; }
body.phone #compass svg { width: 44px; height: 44px; }
body.phone #compass .lbl { display: none; }
body.phone #hud { left: 6px; bottom: 4px; }
body.phone.loading #hud-tip { display: none; }
body.phone #hud-credit { font-size: 9px; }
body.phone #toast { top: 64px; font-size: 14px; }
#rotate { display: none; position: fixed; inset: 0; z-index: 90; background: rgba(28,32,34,.9); color: #f2efe6; flex-direction: column; align-items: center; justify-content: center;
  gap: 16px; font: 20px/1.5 system-ui, sans-serif; letter-spacing: .12em; text-align: center; }
#rotate small { font-size: 14px; opacity: .75; letter-spacing: .06em; }
#rotate svg { width: 72px; height: 72px; animation: xihu-rot 2.4s ease-in-out infinite; }
@keyframes xihu-rot { 0%, 25% { transform: rotate(0); } 55%, 100% { transform: rotate(-90deg); } }
@media (orientation: portrait) { body.phone #rotate { display: flex; } }
@media (max-height: 500px) {
  #loading-msg { bottom: 14px; min-width: 0; padding: 6px 16px; }
  #loading-msg .t { font-size: 17px; }
  #loading-msg .bar { margin: 6px 0 5px; }
  #loading-msg .s { font-size: 13px; }
  #loading-msg .w { font-size: 13px; }
}
`;

export function setupPhoneUi(canvas: HTMLCanvasElement, toast: (s: string, ms?: number) => void) {
  if (!document.body.classList.contains('phone')) return;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const rot = document.createElement('div'); rot.id = 'rotate';
  rot.innerHTML = `<svg viewBox="0 0 64 64" fill="none" stroke="#f2efe6" stroke-width="3"><rect x="20" y="6" width="24" height="44" rx="4"/><line x1="29" y1="44" x2="35" y2="44"/></svg>
    <div>把手机横过来看</div><small>西湖 4D 按横屏做的，横过来看得全</small>`;
  document.body.appendChild(rot);
  const tip = document.getElementById('hud-tip');
  // 手机上提示只留手指的操作，一行写得下（时间、太阳角度那段藏起来，main.ts 还按 id 更新它）
  if (tip) tip.innerHTML = '<span id="hud-time" style="display:none">' + (document.getElementById('hud-time')?.textContent ?? '') + '</span>单指拖动转 · 双指缩放、平移 · 双击地点飞过去，双击天空回全景';
  const ios = /iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  let asked = false;
  canvas.addEventListener('pointerup', () => {
    if (asked || window.innerHeight > window.innerWidth) return;
    asked = true;
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    if (el.requestFullscreen && document.fullscreenEnabled) {
      el.requestFullscreen({ navigationUI: 'hide' }).then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => { /* 不让全屏就算了 */ });
    } else if (ios && !standalone) {
      toast('点分享按钮，“添加到主屏幕”，从桌面打开就是全屏', 5000);
    }
  });
}

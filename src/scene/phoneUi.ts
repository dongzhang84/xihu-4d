/**
 * 手机界面（2026-12-10 手机精简 3D 和加载 Part VI 第 5 步，用户定：以横屏为准）。只在判成手机（body.phone，boot.ts 加）时起作用。
 * - 竖着拿：整屏盖一层“把手机横过来看”，3D 在后面照样加载。
 * - 横屏：标签栏两行都收成一行、能左右滑，字和按钮小一号。指北针缩小、不显示“朝某看”。左下角提示换成手指的说法。
 * - 全屏：安卓第一次在画面上点一下就进全屏、锁横屏（浏览器的地址栏、底栏占掉一大半高度，12-10 模拟器上网页只剩 251 像素高）。
 *   iPhone 网页不能自己全屏，提示一次“添加到主屏幕可以全屏”。
 * - 加载提示在矮屏幕（高 500 以下）上缩小、往下放。
 * - 12-10 S20 试用（docs/performance/手机平板和加载-2026-12-10.md 第 4 节）：全屏锁了横屏以后只能从屏幕顶上往下划才退得出来，没人知道。
 *   全屏时右下角放“退出”按钮（右上角是指北针，左下角是提示和署名），点了解开横屏锁、退出全屏，竖回来画面跟着转。
 *   竖屏提醒加一个“确定”按钮：进全屏并锁横屏，手机关着自动旋转也能转过来。不让网页全屏的（iPhone）点了就关掉提醒，请用户自己横过来，不会卡在提醒上。
 *   （用户 12-10：“什么叫竖着看也行？没有这个”。原来的“竖着看也行”去掉）
 * - 按钮手指一抬起就处理（pointerup），不只等 click：12-10 用户在 S20 上点这几个按钮“一点反应都没有”，模拟器上复现不出来，
 *   不同浏览器把触摸转成 click 的做法不一样，抬起每家都有。同一下按的 click 跟着来时不再做第二遍。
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
#rotate .btns { display: flex; gap: 14px; margin-top: 6px; }
#rotate button { font: inherit; font-size: 16px; letter-spacing: .08em; color: #f2efe6; background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.45); border-radius: 22px; padding: 9px 20px; }
#rotate button.main { background: #f2efe6; color: #1c2022; border-color: #f2efe6; }
@media (orientation: portrait) { body.phone:not(.portrait-ok) #rotate { display: flex; } }
#fs-exit { display: none; position: fixed; right: 10px; bottom: 10px; z-index: 30; align-items: center; gap: 6px; padding: 7px 12px 7px 10px; border-radius: 10px;
  background: rgba(28,32,34,.55); color: #f2efe6; border: 1px solid rgba(255,255,255,.35); font: 13px/1 system-ui, sans-serif; letter-spacing: .1em; }
#fs-exit svg { width: 16px; height: 16px; }
body.phone.fullscreen #fs-exit { display: flex; }
@media (max-height: 500px) {
  #loading-msg { bottom: 14px; min-width: 0; padding: 6px 16px; }
  #loading-msg .t { font-size: 17px; }
  #loading-msg .bar { margin: 6px 0 5px; }
  #loading-msg .s { font-size: 13px; }
  #loading-msg .w { font-size: 13px; }
}
`;

/** 给开场镜头自己转用（scene/attract.ts，12-12）：哪些按下不算用户要自己操作，什么时候画面被盖着 */
export interface PhoneUiApi {
  /** 竖屏提醒正盖着画面 */
  rotateShowing(): boolean;
  /** 'ignore'：点的是“确定”“退出”按钮。'tap'：横着、还没进过全屏，这一下点画面只用来进全屏 */
  classify(e: Event): 'ignore' | 'tap' | undefined;
}

export function setupPhoneUi(canvas: HTMLCanvasElement, toast: (s: string, ms?: number) => void): PhoneUiApi | undefined {
  // 平板（body.tablet，12-16）：界面照电脑，只把左下角提示里鼠标的说法换成手指的（时间留着，main.ts 按 id 更新）
  const tip0 = document.getElementById('hud-tip');
  if (document.body.classList.contains('tablet') && tip0) {
    tip0.innerHTML = '西湖 4D · <span id="hud-time">' + (document.getElementById('hud-time')?.textContent ?? '约 1915 年') + '</span> · 点上方景点直接过去，点右上角指北针转到朝北 · 单指拖动转，双指缩放、平移 · 双击地点飞过去，双击天空回全景';
    return;
  }
  if (!document.body.classList.contains('phone')) return;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const rot = document.createElement('div'); rot.id = 'rotate';
  rot.innerHTML = `<svg viewBox="0 0 64 64" fill="none" stroke="#f2efe6" stroke-width="3"><rect x="20" y="6" width="24" height="44" rx="4"/><line x1="29" y1="44" x2="35" y2="44"/></svg>
    <div>把手机横过来看</div><small>西湖 4D 按横屏做的，横过来看得全</small>
    <div class="btns"><button class="main" id="rot-go">确定</button></div>`;
  document.body.appendChild(rot);
  const exitBtn = document.createElement('button'); exitBtn.id = 'fs-exit';
  exitBtn.innerHTML = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 1v5H1M10 1v5h5M6 15v-5H1M10 15v-5h5"/></svg>退出`;
  document.body.appendChild(exitBtn);
  const tip = document.getElementById('hud-tip');
  // 手机上提示只留手指的操作，一行写得下（时间、太阳角度那段藏起来，main.ts 还按 id 更新它）
  if (tip) tip.innerHTML = '<span id="hud-time" style="display:none">' + (document.getElementById('hud-time')?.textContent ?? '') + '</span>单指拖动转 · 双指缩放、平移 · 双击地点飞过去，双击天空回全景';
  const ios = /iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  let asked = false;
  const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void };
  const canFull = () => !!document.documentElement.requestFullscreen && document.fullscreenEnabled;
  const goFull = () => document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => orient.lock?.('landscape')).catch(() => { /* 不让全屏就算了 */ });
  canvas.addEventListener('pointerup', () => {
    if (asked || window.innerHeight > window.innerWidth) return;
    asked = true;
    if (canFull()) void goFull();
    else if (ios && !standalone) toast('点分享按钮，“添加到主屏幕”，从桌面打开就是全屏', 5000);
  });
  document.addEventListener('fullscreenchange', () => document.body.classList.toggle('fullscreen', !!document.fullscreenElement));
  /** 手指抬起就处理，同一下按跟着来的 click 不再处理（鼠标照样走 click） */
  const onTap = (el: Element, fn: () => void) => {
    let at = 0;
    el.addEventListener('pointerup', (e) => { if ((e as PointerEvent).pointerType === 'mouse') return; at = performance.now(); fn(); });
    el.addEventListener('click', () => { if (performance.now() - at > 800) fn(); });
  };
  onTap(exitBtn, () => { asked = true; try { orient.unlock?.(); } catch { /* 没锁过 */ } void document.exitFullscreen?.().catch(() => {}); });
  onTap(rot.querySelector('#rot-go')!, () => {
    asked = true;
    if (canFull()) void goFull().then(() => { if (!document.fullscreenElement) document.body.classList.add('portrait-ok'); }); // 全屏被拒了也别卡在提醒上
    else { document.body.classList.add('portrait-ok'); toast(ios && !standalone ? '请把手机横过来。点分享按钮“添加到主屏幕”，从桌面打开是全屏' : '请把手机横过来', 4000); }
  });
  const portraitMq = window.matchMedia('(orientation: portrait)');
  return {
    rotateShowing: () => portraitMq.matches && !document.body.classList.contains('portrait-ok'), // 和上面 CSS 里 #rotate 显示的条件一样，每帧调，不读样式
    classify(e) {
      const t = e.target as Element | null;
      if (t && (rot.contains(t) || exitBtn.contains(t))) return 'ignore';
      // 和上面 canvas 的 pointerup 同一个条件：这一下松手会拿去进全屏（或在 iPhone 上弹“添加到主屏幕”的提示）
      if (t === canvas && !asked && window.innerHeight <= window.innerWidth && (canFull() || (ios && !standalone))) return 'tap';
      return undefined;
    },
  };
}

/**
 * 手机兜底：静帧加一行字（2026-12-10 手机精简 3D 和加载 Part VI 第 4 步）。
 * 两种时候用：
 * - 这台手机上次 3D 太卡、被退回过（localStorage 记着），这次打开直接看静帧，不下载地形、不生成 3D（boot.ts 调）。
 * - 这次加载完以后太卡，或者显卡一分钟里掉线两次（main.ts 调，先停掉 3D、放掉显卡）。
 * 静帧是开场视角的截图（public/loading.webp）。下面一行：复制网址发到电脑上打开，或者“再试一次 3D”（清掉记号、刷新）。
 */
export const STATIC_KEY = 'xihuPhoneStatic';

export function rememberStatic(on: boolean) {
  try { if (on) localStorage.setItem(STATIC_KEY, String(Date.now())); else localStorage.removeItem(STATIC_KEY); } catch { /* 存不了就算了 */ }
}
export function wantsStatic(): boolean {
  try { return !!localStorage.getItem(STATIC_KEY); } catch { return false; }
}

export function showStatic(reason: string) {
  document.body.classList.remove('loading');
  document.getElementById('loading')?.remove();
  document.getElementById('loading-msg')?.remove();
  const root = document.createElement('div');
  root.id = 'phone-static';
  Object.assign(root.style, { position: 'fixed', inset: '0', zIndex: '80', background: '#c9d3d8' });
  const img = document.createElement('img');
  img.src = import.meta.env.BASE_URL + 'loading.webp'; img.alt = '';
  Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'cover', display: 'block' });
  const box = document.createElement('div');
  Object.assign(box.style, { position: 'absolute', left: '50%', bottom: '24px', transform: 'translateX(-50%)', width: 'calc(100% - 32px)', maxWidth: '640px', textAlign: 'center', color: '#f2efe6',
    textShadow: '0 1px 2px rgba(0,0,0,.6), 0 0 14px rgba(0,0,0,.45)', font: '16px/1.5 system-ui, sans-serif', letterSpacing: '.05em' });
  const url = location.origin + location.pathname;
  box.innerHTML = `<div style="font-size:20px;letter-spacing:.1em"><b>西湖 4D</b> · 约 1915 年的杭州</div>
    <div style="margin-top:6px">${reason}</div>
    <div style="margin-top:6px;color:#ffe2a8"><a id="ps-copy" style="color:#fff;text-decoration:underline">复制网址</a>，发到电脑上打开看完整的 · <a id="ps-retry" style="color:#fff;text-decoration:underline">再试一次 3D</a></div>`;
  root.append(img, box);
  document.body.appendChild(root);
  const copy = box.querySelector('#ps-copy') as HTMLElement;
  copy.addEventListener('click', () => {
    const done = () => { copy.textContent = '网址已复制'; };
    navigator.clipboard?.writeText(url).then(done, () => { copy.textContent = url; });
  });
  box.querySelector('#ps-retry')!.addEventListener('click', () => { rememberStatic(false); location.reload(); });
}

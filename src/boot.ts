/**
 * 入口（2026-12-09 手机精简 3D 和加载 Part IV 第 0 步）：手机先不进 3D。
 * 现在的完整版在手机上要 3 GB 以上内存，用户的三星 Galaxy S20 打开就卡死。精简版做好以前，判成手机的只显示开场静帧和一行字，
 * 不下载地形、不生成 3D。判法和 main.ts 选档位时一样（触屏、屏幕短边小于 600），iPad 这类大屏照旧进 3D。
 * ?force3d：手机上照样进 3D（测试用）
 */
const q = new URLSearchParams(location.search);
const touch = window.matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width, screen.height) < 600;
if (touch && small && !q.has('force3d')) {
  (window as unknown as { __phoneStop: boolean }).__phoneStop = true;
  document.body.classList.add('phone-stop');
  const box = document.getElementById('loading-msg');
  if (box) {
    box.querySelector('.bar')?.remove();
    const s = box.querySelector('.s'), w = box.querySelector('.w') as HTMLElement | null;
    if (s) s.textContent = '手机版正在做，请先用电脑打开';
    if (w) {
      const url = location.origin + location.pathname;
      w.innerHTML = `<a id="copy-link">复制网址</a>，发到电脑上打开`;
      box.classList.add('warn');
      w.querySelector('#copy-link')?.addEventListener('click', () => {
        const done = () => { w.textContent = '网址已复制：' + url; };
        navigator.clipboard?.writeText(url).then(done, () => { w.textContent = '网址：' + url; });
      });
    }
  }
} else {
  void import('./main');
}

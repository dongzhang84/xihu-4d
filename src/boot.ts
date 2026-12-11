/**
 * 入口。
 * 2026-12-09 第 0 步：手机先不进 3D（完整版在手机上要 3 GB 以上内存，S20 打开就卡死）。
 * 2026-12-10 第 4 步（docs/手机精简3D和加载-2026-12-09.md Part VI、VII，后续见 docs/手机平板和加载-2026-12-10.md）：手机精简版做好了，判成手机的自动走精简版（网址加 ?lite）。
 * 判法和 main.ts 选档位时一样（触屏、屏幕短边小于 600），iPad 这类大屏照旧进完整版。
 * 这台手机上次 3D 太卡被退回过静帧（phoneStatic.ts），这次直接看静帧，旁边有“再试一次 3D”。
 * ?phone：不管是什么设备都按手机走（精简版、手机界面、太卡退回静帧），iPad 代替 iPhone 测用。
 * ?full：手机上也走完整版（测试用）。?force3d：手机上不看记号，照样进 3D（测试用）。
 */
import { showStatic, wantsStatic } from './phoneStatic';

const q = new URLSearchParams(location.search);
const touch = window.matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width, screen.height) < 600;
const phone = (touch && small) || q.has('phone'); // ?phone：不是手机也按手机走（iPad 代替 iPhone 测 Safari，12-10 Part IX）
(window as unknown as { __phone: boolean }).__phone = phone;
if (phone) document.body.classList.add('phone');
if (phone && !q.has('force3d') && wantsStatic()) {
  (window as unknown as { __phoneStop: boolean }).__phoneStop = true;
  showStatic('上次在这台手机上 3D 太卡，先看静帧。');
} else {
  if (phone && !q.has('full') && !q.has('lite')) {
    q.set('lite', '');
    history.replaceState(history.state, '', location.pathname + '?' + q.toString().replace(/=(?=&|$)/g, '') + location.hash);
  }
  void import('./main');
}

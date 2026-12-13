/**
 * 入口。
 * 2026-12-09 第 0 步：手机先不进 3D（完整版在手机上要 3 GB 以上内存，S20 打开就卡死）。
 * 2026-12-10 第 4 步（docs/手机精简3D和加载-2026-12-09.md Part VI、VII，后续见 docs/手机平板和加载-2026-12-10.md）：手机精简版做好了，判成手机的自动走精简版（12-13 起不再往网址里加 ?lite，见下面）。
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
  // 判成手机就走精简版，只记在程序里，不再往网址里加 ?lite（GPT 12-13 反馈 P0：手机上复制网址发给别人，对方在电脑上打开也成了精简版，
  // 看不到完整的杭州城和灵隐寺这些）。手动带 ?lite 的照旧是精简版（测试用）
  if (phone && !q.has('full')) (window as unknown as { __xihuLite: boolean }).__xihuLite = true;
  void import('./main');
}

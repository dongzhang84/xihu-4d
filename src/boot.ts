/**
 * 入口。
 * 2026-12-09 第 0 步：手机先不进 3D（完整版在手机上要 3 GB 以上内存，S20 打开就卡死）。
 * 2026-12-10 第 4 步（docs/performance/手机精简3D和加载-2026-12-09.md Part VI、VII，后续见 docs/performance/手机平板和加载-2026-12-10.md）：手机精简版做好了，判成手机的自动走精简版（12-13 起不再往网址里加 ?lite，见下面）。
 * 判法和 main.ts 选档位时一样（触屏、屏幕短边小于 600），iPad 这类大屏照旧进完整版。
 * 这台手机上次 3D 太卡被退回过静帧（phoneStatic.ts），这次直接看静帧，旁边有“再试一次 3D”。
 * ?phone：不管是什么设备都按手机走（精简版、手机界面、太卡退回静帧），iPad 代替 iPhone 测用。
 * ?full：手机上也走完整版（测试用）。?force3d：手机上不看记号，照样进 3D（测试用）。
 * 2026-12-16 平板（iPad 这类）：用户在 iPad Safari 上打开正式版，加载中一直“画面需要重新加载”、自己刷新——完整版内存超了，Safari 收回显卡，
 * 刷新完又超。改成平板也走精简版、低档，太卡、掉线两次退回静帧，和手机一样。界面不用手机那套（不提示横过来、按钮照电脑大小、横竖都能看），
 * 只把左下角提示换成手指的说法（phoneUi.ts）。新 iPad 上 Safari 自称是 Mac：自称 Mac 又能多指触摸的算平板。?tablet：按平板走（测试用）。
 */
import { showStatic, wantsStatic } from './phoneStatic';

const q = new URLSearchParams(location.search);
const touch = window.matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width, screen.height) < 600;
const phone = (touch && small) || q.has('phone'); // ?phone：不是手机也按手机走（iPad 代替 iPhone 测 Safari，12-10 Part IX）
const ipadAsMac = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
const tablet = !phone && (q.has('tablet') || ((touch || ipadAsMac) && !small));
(window as unknown as { __phone: boolean; __tablet: boolean }).__phone = phone;
(window as unknown as { __tablet: boolean }).__tablet = tablet;
if (phone) document.body.classList.add('phone');
if (tablet) document.body.classList.add('tablet');
if ((phone || tablet) && !q.has('force3d') && wantsStatic()) {
  (window as unknown as { __phoneStop: boolean }).__phoneStop = true;
  showStatic(`上次在这台${phone ? '手机' : '平板'}上 3D 太卡，先看静帧。`);
} else {
  // 判成手机就走精简版，只记在程序里，不再往网址里加 ?lite（GPT 12-13 反馈 P0：手机上复制网址发给别人，对方在电脑上打开也成了精简版，
  // 看不到完整的杭州城和灵隐寺这些）。手动带 ?lite 的照旧是精简版（测试用）
  if ((phone || tablet) && !q.has('full')) (window as unknown as { __xihuLite: boolean }).__xihuLite = true;
  void import('./main');
}

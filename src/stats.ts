// 访问统计（2026-12-17，GoatCounter，后台 https://xihu4d.goatcounter.com）：index.html 里那段脚本记每次打开网页，这里记两类事件：
// 加载到哪一步（画面出来、全部出齐），点了哪个景点标签。不记名字、不记 IP。本机（localhost）不计数，GoatCounter 自己跳过。
// 统计脚本是异步加载的，可能比事件晚到：先排队，脚本到了再发；国内连不上或被广告插件拦了，就一直排着，30 秒后放弃，不影响网页。
type GC = { count: (o: { path: string; title?: string; event?: boolean }) => void };
const queue: string[] = [];
let timer = 0, waited = 0;
const flush = () => {
  const gc = (window as unknown as { goatcounter?: GC }).goatcounter;
  if (gc?.count) { for (const p of queue.splice(0)) gc.count({ path: p, title: p, event: true }); clearInterval(timer); timer = 0; return; }
  if ((waited += 500) > 30000) { queue.length = 0; clearInterval(timer); timer = 0; }
};
export function stat(path: string) {
  queue.push(path);
  flush();
  if (queue.length && !timer) { waited = 0; timer = window.setInterval(flush, 500); }
}

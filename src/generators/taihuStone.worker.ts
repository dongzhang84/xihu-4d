// 后台线程算太湖石（2026-12-03 加载优化，见 taihuStone.ts 的 prebuildTaihu）。收 [高度, 种子]，回 { pos, nrm, col, idx }（转移所有权，不复制）。
import { taihuStoneArrays } from './taihuStone';

self.onmessage = (e: MessageEvent<[number, number]>) => {
  const a = taihuStoneArrays(e.data[0], e.data[1]);
  (self as unknown as Worker).postMessage(a, [a.pos.buffer, a.nrm.buffer, a.col.buffer, a.idx.buffer]);
};

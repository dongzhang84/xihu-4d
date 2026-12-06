import { runTianzhuPage } from './tianzhuPreview';
import { ZQ } from '../landmarks/zhaoqing';

/** 昭庆寺设计稿（design/zhaoqing.html，2026-12-05）。机位 [s, u, 离地, 目标 s, u, 离地]，s 沿中轴往里（往北） */
await runTianzhuPage(ZQ, {
  bird: [-110, 90, 80, 90, 0, 4],
  front: [-52, 6, 2.0, -10, 0, 4], // 湖边看青莲池、万善桥、天王殿（照 1925）
  bridge: [-34, -12, 2.2, -10, 0, 3],
  pond: [-40, 8, 9, -18, 0, 0], // 斜上看青莲池荷叶
  hall: [24, -16, 2.0, 60, 0, 9], // 过廊后看大雄宝殿
  jietan: [80, -24, 2.0, 112, 0, 11],
  back: [128, -34, 14, 172, 0, 6],
  side: [100, 110, 45, 100, 0, 5],
  top: [100, 0.01, 260, 100, 0, 0],
});

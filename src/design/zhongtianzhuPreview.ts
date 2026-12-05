import { runTianzhuPage } from './tianzhuPreview';
import { TZ_ZHONG } from '../landmarks/tianzhu';

/** 中天竺法净寺设计稿（design/zhongtianzhu.html，2026-12-05）。机位 [s, u, 离地, 目标 s, u, 离地]，s 沿中轴往里 */
await runTianzhuPage(TZ_ZHONG, {
  bird: [-70, 60, 55, 50, 0, 4],
  front: [-22, 7, 2.2, 0, 0, 4], // 门外看前殿（照 1911）
  pond: [8, -9, 3.2, 26, 0, 1], // 前殿后看金莲池、石板桥
  hall: [30, -3, 2.0, 52, 0, 6], // 香炉前看大殿（照 1920）
  back: [66, 10, 3, 88, 0, 5],
  side: [50, 70, 30, 50, 0, 4],
  top: [50, 0.01, 200, 50, 0, 0],
});

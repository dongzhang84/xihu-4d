import { runTianzhuPage } from './tianzhuPreview';
import { TZ_XIA } from '../landmarks/tianzhu';

/** 下天竺法镜寺设计稿（design/xiatianzhu.html，2026-12-05）。机位 [s, u, 离地, 目标 s, u, 离地]，s 沿中轴往里 */
await runTianzhuPage(TZ_XIA, {
  bird: [-70, 60, 55, 40, 0, 4], // 东南高处看全寺
  front: [-30, 6, 2.2, 10, 0, 4], // 溪外路上看葛洪川、石板桥、天王殿
  court: [8, -8, 3.5, 40, 0, 6], // 天王殿后看正殿、经幢、古树
  hall: [22, 12, 2.5, 40, -2, 6], // 正殿东南角近看
  back: [55, -10, 3, 76, 0, 5], // 正殿后看后殿
  side: [40, -60, 26, 40, 0, 4], // 西南高处看侧面（台基顺坡）
  top: [40, 0.01, 190, 40, 0, 0],
});

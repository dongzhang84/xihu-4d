import { runTianzhuPage } from './tianzhuPreview';
import { TZ_SHANG } from '../landmarks/tianzhu';

/** 上天竺法喜寺设计稿（design/shangtianzhu.html，2026-12-05）。机位 [s, u, 离地, 目标 s, u, 离地]，s 沿中轴往里 */
await runTianzhuPage(TZ_SHANG, {
  bird: [-90, 80, 80, 110, 0, 6],
  gate: [-24, 6, 2.2, 0, 0, 4], // 门外看山门（"法喜寺"）
  plaza: [20, 4, 6, 75, 0, 5], // 门前广场看天王殿、大树、经幢（照 1926 的角度）
  hall: [112, -9, 2.2, 138, 0, 7], // 天王殿后看圆通大殿高台、石栏（照 1920）
  second: [150, 9, 2.5, 176, 0, 6], // 大殿后顺坡踏步看第二殿（"慈航普渡"）
  back: [185, -12, 5, 212, 0, 8], // 第二殿后看大悲阁
  side: [120, -95, 40, 120, 0, 6], // 西面高处看侧面
  top: [110, 0.01, 290, 110, 0, 0],
});

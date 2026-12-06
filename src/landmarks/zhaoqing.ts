import type { TzSpec } from './tianzhu';

/**
 * 昭庆寺（大昭庆律寺，钱塘门外，约 1915；2026-12-05 设计稿 1，design/zhaoqing.html）。调研 docs/research/昭庆寺.md。
 * 用户："先把昭庆寺的建模做出来"——"你就单独建模吧，独立建模之后给我 review 一下"。借三天竺的寺院生成器（tianzhu.ts）。
 * 依据：徐珂《增訂西湖遊覽指南》（民国四年十二月调查）"有古剎巍然，面湖立者，曰昭慶寺……寺外有青蓮池、萬善橋，內有戒壇、千佛閣、藏經閣、定觀堂、觀音井、看山亭、臥牛石"；
 *       马尔智 1925 照片（万善桥和天王殿；重檐大殿高石台石栏）；马尔智日记"寺院前面有一个水池，三面都围着红墙"；今天少年宫里仅存的大雄宝殿（重檐歇山五开间）；
 *       寺志"后殿五间，高六丈六尺六寸"（万寿戒坛）；1937 日本图院落约 330 × 200 米、坐北朝南面湖。
 * 位置：1937 图院落中轴 x ≈ 250，前沿 z ≈ −300（配准误差约 40 米）[推测]；中轴朝北（往里 = −z）。各殿间距、尺寸、配殿名位 [推测]。
 */
const plaster = '#d9d1bf'; // 殿墙：粉墙（1925 照片天王殿浅色墙、圆窗）
const red = '#9c4a36'; // 寺墙：红墙（马尔智："三面都围着红墙"；12-05 用户："既然是红色的墙，那我们就坚持红色吧"）
export const ZQ: TzSpec = {
  name: '昭庆寺', origin: [250, -300], dir: [0, -1],
  halls: [
    { name: '天王殿', label: '天王殿（山门）', s: 0, stepW: 5, hall: { width: 21, depth: 10, bays: 5, storeys: 1, storey1: 5.0, roofOver: 1.2, roofHeight: 3.2, lift: 0.8, front: 'lattice', back: 'lattice', frontBays: ['round', 'wall', 'gate', 'wall', 'round'], backBays: ['wall', 'wall', 'gate', 'wall', 'wall'], wallColor: plaster, plaque: '大昭慶律寺', aged: 0.35, agedSeed: 201 } },
    { name: '过廊', label: '五开间过廊', s: 24, stepW: 4, hall: { width: 19, depth: 6, bays: 5, storeys: 1, storey1: 4.2, roofOver: 0.9, roofHeight: 2.2, lift: 0.4, front: 'open', back: 'open', sides: 'open', wallColor: plaster, aged: 0.35, agedSeed: 203 } },
    { name: '大雄宝殿', label: '大雄宝殿（重檐、石台石栏）', s: 60, stepW: 7, rail: true, pad: 1.6, hall: { width: 27, depth: 19, bays: 5, storeys: 2, storey1: 6.6, storey2: 3.6, upperInset: 2.0, skirtOver: 1.8, roofOver: 1.8, roofHeight: 4.6, lift: 1.2, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'geshan', 'geshan', 'kanchuang'], backBays: ['wall', 'wall', 'geshan', 'wall', 'wall'], wallColor: plaster, plaque: '大雄寶殿', aged: 0.3, agedSeed: 205 } },
    { name: '万寿戒坛', label: '万寿戒坛（后殿五间，高约 22 米）', s: 112, stepW: 6, pad: 1.2, hall: { width: 28, depth: 22, bays: 5, storeys: 2, storey1: 8.0, storey2: 5.2, upperInset: 2.2, skirtOver: 1.8, roofOver: 1.8, roofHeight: 5.0, lift: 1.2, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'geshan', 'geshan', 'kanchuang'], backBays: ['wall', 'wall', 'wall', 'wall', 'wall'], wallColor: plaster, plaque: '萬壽戒壇', aged: 0.3, agedSeed: 207 } },
    { name: '千佛阁', label: '千佛阁（两层）', s: 152, stepW: 5, hall: { width: 23, depth: 12, bays: 5, storeys: 2, storey1: 4.8, storey2: 3.8, upperInset: 0.8, skirtOver: 1.3, roofOver: 1.4, roofHeight: 3.4, lift: 0.95, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'geshan', 'geshan', 'kanchuang'], backBays: ['wall', 'wall', 'wall', 'wall', 'wall'], wallColor: plaster, plaque: '千佛閣', aged: 0.35, agedSeed: 209 } },
    { name: '藏经阁', label: '藏经阁（两层）', s: 184, stepW: 4, hall: { width: 21, depth: 11, bays: 5, storeys: 2, storey1: 4.4, storey2: 3.6, upperInset: 0.8, skirtOver: 1.2, roofOver: 1.3, roofHeight: 3.2, lift: 0.9, front: 'window', back: 'wall', wallColor: plaster, plaque: '藏經閣', aged: 0.35, agedSeed: 211 } },
  ],
  houses: [
    { name: '钟楼', s: 34, u: 26, w: 8, d: 8, front: 'door' }, { name: '鼓楼', s: 34, u: -26, w: 8, d: 8, front: 'door' },
    { name: '客堂', s: 72, u: 36, w: 18, d: 8 }, { name: '斋堂', s: 72, u: -36, w: 18, d: 8 },
    { name: '定观堂', s: 118, u: 37, w: 18, d: 8 }, { name: '庆云堂', s: 118, u: -37, w: 18, d: 8 },
    { name: '东寮房', s: 158, u: 38, w: 24, d: 8 }, { name: '西寮房', s: 158, u: -38, w: 24, d: 8 },
  ],
  waters: [{ name: '青莲池', s0: -28, s1: -9, u0: -17, u1: 17, bridge: true, lotus: 0.4 }], // 12-05 用户："池子里面你加一点莲花的叶子，不要是一个空池子" // 寺外放生池，池上万善桥（照 1925；桥做成石板桥 [简化]）
  wall: { s0: 0, s1: 200, u: 50, color: red, noBand: true }, // 12-05 用户："屋檐下白色的一条是什么，去掉"
  path: { s0: -48, s1: 196, w: 4 },
  yard: true, brickU: 22,
  censers: [[44, 0]],
  trees: [[-36, 14, 'big', 1.5], [-36, -14, 'big', 1.4], [12, 24, 'mid', 1.1], [12, -24, 'mid', 1.1], [86, 22, 'big', 1.3], [86, -22, 'broad', 1.3], [136, 30, 'tall', 1.2], [136, -30, 'mid', 1.2], [204, 30, 'big', 1.3], [206, -28, 'tall', 1.3], [-6, 44, 'broad', 1.2], [-6, -44, 'broad', 1.2]],
};

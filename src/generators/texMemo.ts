import * as THREE from 'three';

/**
 * 不带参数、画法固定（不用 Math.random）的贴图只画一次（2026-12-06 性能第 2 步，docs/performance/性能诊断和优化-2026-12-06.md）。
 * 原来每盖一栋房子就重画一张同样的格扇、窗、瓦（全场同一种画了 400 多张），合并网格时按贴图分组合不到一起，显存也重复占。
 * 每次返回底本的 clone()：和底本共用同一张画布（Source），three.js 在显卡上也只传一份；repeat、offset 等各自一份，调用方改了互不影响。
 * 底本本身不交出去。调用方不许改画布像素（会改到所有共用的）——要改的另画一张（baopu、wenlange 就是这么做的）。
 */
const cache = new Map<string, THREE.Texture>();
export function memoTex<T extends THREE.Texture>(key: string, make: () => T): T {
  let base = cache.get(key) as T | undefined;
  if (!base) { base = make(); cache.set(key, base); }
  return base.clone() as T;
}

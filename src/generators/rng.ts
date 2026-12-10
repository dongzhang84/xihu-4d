/** 可复现的随机数（线性同余）。从 tree.ts 挪出来（12-09），后台线程画做旧墙也要用，不引 three */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

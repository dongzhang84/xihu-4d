/**
 * 分段生成（2026-12-08 性能 Part XI 第 1 项“切开大停顿”）：景点生成函数写成生成器，段和段之间 yield。
 * runSteps 一口气跑完（设计页、?nostream 用）；runStepsSliced 每段之间调 slice 看一眼要不要让一帧（后台补景点时传 streamSlice）。
 * 段和段之间什么都不改，两种跑法结果逐位相同
 */
export function runSteps<T>(it: Generator<void, T, void>): T {
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}
export async function runStepsSliced<T>(it: Generator<void, T, void>, slice?: () => Promise<void>): Promise<T> {
  let r = it.next();
  while (!r.done) { if (slice) await slice(); r = it.next(); }
  return r.value;
}

import * as THREE from 'three';
import type { CSM } from 'three/addons/csm/CSM.js';
import { lakeReflLayers, reflections } from './water';

/**
 * 中档、低档减阴影和倒影（2026-12-08，docs/performance/普通电脑和手机优化-2026-12-07.md Part IX 计划、Part X 结果）。
 *
 * 普通电脑卡在 CPU 发画命令：断桥一帧 1.48 万次，阴影 8500、湖面倒影 4200、主画面 2000（Part VIII）。
 * 高档一样不动。中档、低档用下面五项（用户 12-08 晚定：中档 A+B+D+E，低档 A+C+D+E。低档按实量收到 C 只留 1 层、D=2、不隔帧）：
 * - A：远处两层阴影（第 3、4 层，约 1.5 公里以外）不画杭州城和小东西
 * - B：远处两层阴影隔几帧才更新，镜头一下挪远、转过一个角度时当帧更新
 * - C：只留前几层阴影，后面的清空不画（3 层约到 2.5 公里，2 层约到 1.5 公里）
 * - D：西湖倒影里不画杭州城，远处的小东西也不画（D=1）。D=2 更狠：倒影里画天、山、山上的树，加上镜头 400 米以内的东西（近处的塔、桥、堤上的柳照样映出来，远处的房子、亭子不画）
 * - E：所有水面倒影隔几帧更新一次
 *
 * 做法都不重编着色器（阴影层数是着色器里的常数，一改所有材质要重编，会卡好几秒），所以跑起来以后可以随时换档（自动降档）：
 * - A、D 用图层：除杭州城以外的东西多挂一个“远处阴影”图层、一个“湖面倒影”图层（原来的图层 0 照旧，主画面、射线不受影响），
 *   远处两层阴影的相机、西湖镜子的相机只看这两个图层。杭州城和小东西不挂，就不画。
 * - B、C 用 three.js 每盏灯自己的 shadow.autoUpdate / needsUpdate。C 清空的那几层：相机什么图层都不看，画一次空图，之后不再画。
 * - E 用倒影的总开关 reflections.paused（原来低频档就是这样停倒影的）。
 */
export type Quality = 'high' | 'mid' | 'low';
export type TierFx = { A: boolean; B: number; C: number; D: 0 | 1 | 2; E: number };
export const TIER_FX: Record<Quality, TierFx> = {
  high: { A: false, B: 1, C: 4, D: 0, E: 1 },
  mid: { A: true, B: 4, C: 4, D: 1, E: 2 },
  low: { A: true, B: 1, C: 1, D: 2, E: 1 }, // 12-08 实量：C 3 层 / 2 层、倒影隔帧都到不了 15 帧，1 层阴影 + 倒影只映天山树最稳（Part IX）
};
/** 远处阴影、湖面倒影用的图层（3 = 杭州城院落 HOUSE_LAYER，4–8 = 城里的河和各处水池的镜子，这里用 11、12） */
export const FAR_SHADOW_LAYER = 11, LAKE_REFL_LAYER = 12, LAKE_BASIC_LAYER = 13;
/** 这几个图层只给阴影、倒影挑东西用，合并网格分组时不看（mergeScene.ts），否则先挂了图层的和后补的景点合不到一起（12-08 指纹变过一次） */
export const PERF_LAYER_BITS = (1 << FAR_SHADOW_LAYER) | (1 << LAKE_REFL_LAYER) | (1 << LAKE_BASIC_LAYER);
/** 小东西：包围球半径小于这个（米）。远处阴影里一律不画，西湖倒影里离镜头远了不画 */
const SMALL_R = 8, SMALL_REFL_FAR = 800, NEAR_REFL = 400;
/** 远处阴影从第几层开始（0 起数） */
const FAR_FROM = 2;

export function createPerfTier(o: { csm: CSM; camera: THREE.Camera; query: URLSearchParams }) {
  const { csm, camera } = o;
  let fx: TierFx = { ...TIER_FX.high };
  const smallRefl: THREE.Object3D[] = [];
  /** D=2 用：每个网格的世界包围球（场景是静的，挂图层时算一次） */
  const nearList: { ob: THREE.Object3D; c: THREE.Vector3; r: number }[] = [];
  const tagged = new WeakSet<THREE.Object3D>();
  const sph = new THREE.Sphere(), wp = new THREE.Vector3();
  /** 杭州城：生成出来的“杭州城”组和合并出来的“合并网格（杭州城）”组 */
  const isCity = (top: THREE.Object3D) => top.name === '杭州城' || top.name.startsWith('合并网格（杭州城');
  /** 给新加进来的东西挂图层（各景点补完、杭州城生成完调一次）。杭州城下面的不挂 */
  const tag = (scene: THREE.Scene) => {
    scene.updateMatrixWorld(); // 新加进来的还没算过世界矩阵（包围球要用）
    for (let i = smallRefl.length - 1; i >= 0; i--) if (!smallRefl[i].parent) smallRefl.splice(i, 1); // 合并掉的
    for (let i = nearList.length - 1; i >= 0; i--) if (!nearList[i].ob.parent) nearList.splice(i, 1);
    for (const top of scene.children) if (!isCity(top)) top.traverse((ob) => {
      if (tagged.has(ob)) return;
      tagged.add(ob);
      const m = ob as THREE.Mesh;
      let small = false;
      if (m.isMesh && m.geometry && !(m as THREE.InstancedMesh).isInstancedMesh) {
        const g = m.geometry as THREE.BufferGeometry;
        if (!g.boundingSphere) g.computeBoundingSphere();
        if (g.boundingSphere) { sph.copy(g.boundingSphere).applyMatrix4(m.matrixWorld); small = sph.radius < SMALL_R; }
      }
      // 天、主地形、山上的树、积云在 main.ts 里先挂好了 D=2 的图层，一直画，不按远近
      if (m.isMesh && m.geometry && !(m as THREE.InstancedMesh).isInstancedMesh && !ob.layers.isEnabled(LAKE_BASIC_LAYER) && (m.geometry as THREE.BufferGeometry).boundingSphere) nearList.push({ ob, c: sph.center.clone(), r: sph.radius });
      if (!small) ob.layers.enable(FAR_SHADOW_LAYER);
      ob.layers.enable(LAKE_REFL_LAYER);
      if (small) smallRefl.push(ob);
    });
  };
  const lights = csm.lights as THREE.DirectionalLight[];
  const baseMask = lights.map((l) => l.shadow.camera.layers.mask);
  let cleared = new Set<number>();
  const apply = (next: TierFx) => {
    fx = { ...next };
    lights.forEach((l, i) => {
      if (i >= fx.C) { // C：这一层清空。画一次空图（相机什么都不看），之后不画
        if (!cleared.has(i)) { l.shadow.camera.layers.mask = 0; l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; cleared.add(i); }
        return;
      }
      cleared.delete(i);
      l.shadow.camera.layers.mask = i >= FAR_FROM && fx.A ? 1 << FAR_SHADOW_LAYER : baseMask[i];
      l.shadow.autoUpdate = !(i >= FAR_FROM && fx.B > 1);
      l.shadow.needsUpdate = true;
    });
    lakeReflLayers.mask = fx.D === 2 ? 1 << LAKE_BASIC_LAYER : fx.D === 1 ? 1 << LAKE_REFL_LAYER : null;
  };
  let frame = 0;
  const lastPos = new THREE.Vector3(1e9, 0, 0), lastDir = new THREE.Vector3(), dir = new THREE.Vector3();
  /** 每帧在 render 之前调（full = 这一帧要画阴影、倒影） */
  const beforeRender = (full: boolean): boolean => {
    frame++;
    if (!full) return false;
    if (fx.B > 1) { // B：远处层隔 B 帧，镜头挪了 30 米以上或转了 2° 以上当帧画
      camera.getWorldDirection(dir);
      const moved = camera.position.distanceTo(lastPos) > 30 || dir.dot(lastDir) < Math.cos(THREE.MathUtils.degToRad(2));
      if (moved || frame % fx.B === 0) {
        lights.forEach((l, i) => { if (i >= FAR_FROM && i < fx.C) l.shadow.needsUpdate = true; });
        lastPos.copy(camera.position); lastDir.copy(dir);
      }
    }
    if (fx.D === 1) { // D：小东西离镜头远了不进西湖倒影
      for (const ob of smallRefl) {
        ob.getWorldPosition(wp);
        if (wp.distanceTo(camera.position) < SMALL_REFL_FAR) ob.layers.enable(LAKE_REFL_LAYER); else ob.layers.disable(LAKE_REFL_LAYER);
      }
    }
    if (fx.D === 2) { // D=2：镜头 400 米以内的东西进西湖倒影
      for (const n of nearList) {
        if (n.c.distanceTo(camera.position) - n.r < NEAR_REFL) n.ob.layers.enable(LAKE_BASIC_LAYER); else n.ob.layers.disable(LAKE_BASIC_LAYER);
      }
    }
    // E：倒影隔 E 帧更新（返回 true = 这一帧不更新倒影）
    return fx.E > 1 && frame % fx.E !== 0;
  };
  return { tag, apply, beforeRender, get fx() { return fx; }, reflections };
}

/** 查询参数覆盖（量的时候用）：?fxA=0|1 ?fxB=帧数 ?fxC=层数 ?fxD=0|1 ?fxE=帧数 */
export function fxWithQuery(base: TierFx, q: URLSearchParams): TierFx {
  const r = { ...base };
  if (q.has('fxA')) r.A = q.get('fxA') !== '0';
  if (q.has('fxB')) r.B = Math.max(1, Number(q.get('fxB')) || 1);
  if (q.has('fxC')) r.C = Math.min(4, Math.max(1, Number(q.get('fxC')) || 4));
  if (q.has('fxD')) r.D = (Math.min(2, Math.max(0, Number(q.get('fxD')) || 0)) as 0 | 1 | 2);
  if (q.has('fxE')) r.E = Math.max(1, Number(q.get('fxE')) || 1);
  return r;
}

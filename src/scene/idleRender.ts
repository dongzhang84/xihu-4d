import * as THREE from 'three';

/**
 * 按需渲染（2026-12-04，docs/proposal-gpu.md）：镜头不动、没人操作时少画或不画，GPU 不再一直满载。
 *
 * 三档：
 * - 'full' 活动：有操作、镜头在动，以及停下后 lowAfter 毫秒以内。全套（水、云、阴影、倒影、主画面），帧率上限 maxFps。
 * - 'low' 低频：停下 lowAfter 到 stopAfter 毫秒。每秒 lowFps 帧，只画主画面（调用方负责停云、停阴影、停倒影）。
 * - 'stop' 定格：停下 stopAfter 毫秒以后。不画，画面停在最后一帧。
 *
 * 循环本身照常每帧跑（tick 很便宜），只是按档跳过绘制。唤醒：
 * - 每帧比较相机的位置、朝向、视角、宽高比，变了就算有动静（兜住惯性、飞行、地面修正、调试接口改镜头）
 * - 输入事件（指针、滚轮、键盘、触屏）、窗口大小变化、切回标签页
 * - 贴图等资源晚到（THREE.DefaultLoadingManager 有进度）
 * - 调用方手动 invalidate()（改了画面但镜头没动的地方都要调）。
 */
export type IdleMode = 'full' | 'low' | 'stop';
export interface IdleOptions {
  /** 停下多久进低频（毫秒） */
  lowAfter: number;
  /** 停下多久定格（毫秒） */
  stopAfter: number;
  /** 低频档每秒几帧 */
  lowFps: number;
  /** 活动档帧率上限，0 = 不限（跟屏幕刷新率） */
  maxFps: number;
}

export function createIdleRender(camera: THREE.PerspectiveCamera, opts: IdleOptions) {
  let lastActive = performance.now(), lastFrame = -Infinity;
  const invalidate = () => { lastActive = performance.now(); };
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'touchstart', 'resize'] as const) addEventListener(ev, invalidate, { passive: true });
  document.addEventListener('visibilitychange', invalidate);
  // 资源晚到（贴图、模型异步加载完）：画面要更新
  const lm = THREE.DefaultLoadingManager, p0 = lm.onProgress, l0 = lm.onLoad;
  lm.onProgress = (...a) => { invalidate(); p0?.(...a); };
  lm.onLoad = () => { invalidate(); l0?.(); };

  // 相机状态：位置 3 + 四元数 4 + 视角 + 宽高比 + 缩放
  const prev = new Float64Array(10), cur = new Float64Array(10);
  const camChanged = () => {
    const p = camera.position, q = camera.quaternion;
    cur.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w, camera.fov, camera.aspect, camera.zoom]);
    let moved = false;
    for (let i = 0; i < 10; i++) if (Math.abs(cur[i] - prev[i]) > (i < 3 ? 1e-4 : 1e-7)) { moved = true; break; }
    prev.set(cur);
    return moved;
  };

  return {
    invalidate,
    /** 现在处在哪一档（不考虑帧率上限），调试用 */
    mode(now = performance.now()): IdleMode {
      const idle = now - lastActive;
      return idle < opts.lowAfter ? 'full' : idle < opts.stopAfter ? 'low' : 'stop';
    },
    /**
     * 每帧调一次（在镜头更新之后）。返回这一帧画哪一档，null = 这一帧不画。
     * forceFull：加载中、演示等一律全速的情况（不受帧率上限，同原来的行为）。
     */
    tick(forceFull: boolean, now = performance.now()): IdleMode | null {
      if (camChanged()) invalidate();
      if (forceFull) { lastActive = lastFrame = now; return 'full'; } // 一律全速期间都算有动静：加载完、截图冻结解除以后先全速 1 秒，再降
      const m = this.mode(now);
      if (m === 'stop') return null;
      const fps = m === 'full' ? opts.maxFps : opts.lowFps;
      if (fps > 0 && now - lastFrame < 1000 / fps - 2) return null; // 留 2 毫秒余量：60 Hz 屏上不要隔帧跳
      lastFrame = now;
      return m;
    },
  };
}

import * as THREE from 'three';

/**
 * 按需渲染（2026-12-04，docs/proposals/proposal-gpu-2026-12-04.md）：镜头不动、没人操作时少画或不画，GPU 不再一直满载。
 *
 * 三档：
 * - 'full' 活动：有操作、镜头在动，以及停下后 lowAfter 毫秒以内。全套（水、云、阴影、倒影、主画面），帧率上限 maxFps。
 * - 'low' 低频：停下 lowAfter 到 stopAfter 毫秒。每秒 lowFps 帧，只画主画面（调用方负责停云、停阴影、停倒影）。
 * - 'stop' 定格：停下 stopAfter 毫秒以后。不画，画面停在最后一帧。
 *
 * 循环本身照常每帧跑（tick 很便宜），只是按档跳过绘制。唤醒：
 * - 每帧算镜头在屏幕上动了几个像素（转动按视角、平移按到注视点的距离折算），超过 1 像素算有动静（兜住飞行、地面修正、调试接口改镜头）。
 *   12-04 第三方复测：原来按位置 0.1 毫米、朝向 1e-7 判断，松手后 OrbitControls 的阻尼惯性越滑越慢、永远过门槛，要 8 秒才降档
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

export function createIdleRender(camera: THREE.PerspectiveCamera, opts: IdleOptions, target?: THREE.Vector3, viewHeight: () => number = () => innerHeight) {
  let lastActive = performance.now(), lastFrame = -Infinity, kicks = 0;
  const invalidate = () => { lastActive = performance.now(); };
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'touchstart', 'resize'] as const) addEventListener(ev, invalidate, { passive: true });
  document.addEventListener('visibilitychange', invalidate);
  // 资源晚到（贴图、模型异步加载完）：画面要更新
  const lm = THREE.DefaultLoadingManager, p0 = lm.onProgress, l0 = lm.onLoad;
  // 12-09 第 2 步：贴图到了只要重画两帧（kick），不再当成“有动静”。原来每到一张就全速 1 秒、低频 9 秒，后台补景点时一路陆续到，人不动也一直在画
  lm.onProgress = (...a) => { kicks = Math.max(kicks, 2); p0?.(...a); };
  lm.onLoad = () => { kicks = Math.max(kicks, 2); l0?.(); };

  // 镜头这一帧在屏幕上动了几个像素：转动角度 ÷ 每像素的角度，平移 ÷ 到注视点的距离 ÷ 每像素的角度。视角、宽高比、缩放一变就算动
  const pPos = new THREE.Vector3().copy(camera.position), pQ = new THREE.Quaternion().copy(camera.quaternion);
  let pFov = camera.fov, pAsp = camera.aspect, pZoom = camera.zoom;
  const MOVE_PX = 1; // 每帧不到 1 像素算停下：惯性最后那段（一秒二十来像素、越来越慢）交给低频档画，跳不到 3 像素
  const camChanged = () => {
    const radPerPx = THREE.MathUtils.degToRad(camera.fov / camera.zoom) / Math.max(1, viewHeight());
    const rot = 2 * Math.acos(Math.min(1, Math.abs(pQ.dot(camera.quaternion))));
    const dist = Math.max(1, target ? camera.position.distanceTo(target) : 100);
    const px = (rot + pPos.distanceTo(camera.position) / dist) / radPerPx;
    const lens = camera.fov !== pFov || camera.aspect !== pAsp || camera.zoom !== pZoom;
    pPos.copy(camera.position); pQ.copy(camera.quaternion); pFov = camera.fov; pAsp = camera.aspect; pZoom = camera.zoom;
    return lens || px > MOVE_PX;
  };

  return {
    invalidate,
    /** 只要求画 n 帧全套（不算“有动静”，画完照旧按停了多久走）。后台补上一个景点时用：人没在动，就画两帧让它带着阴影、倒影出来，不用连着全速画（2026-12-09 第 2 步） */
    kick(n = 2) { kicks = Math.max(kicks, n); },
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
      if (forceFull) { lastActive = lastFrame = now; return 'full'; }
      if (kicks > 0) { kicks--; lastFrame = now; return 'full'; } // 一律全速期间都算有动静：加载完、截图冻结解除以后先全速 1 秒，再降
      const m = this.mode(now);
      if (m === 'stop') return null;
      const fps = m === 'full' ? opts.maxFps : opts.lowFps;
      if (fps > 0 && now - lastFrame < 1000 / fps - 2) return null; // 留 2 毫秒余量：60 Hz 屏上不要隔帧跳
      lastFrame = now;
      return m;
    },
  };
}

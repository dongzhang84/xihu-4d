import * as THREE from 'three';

/**
 * 开场镜头自己绕断桥转（2026-12-11，12-10 文档 Part VII）：用户什么都不动的时候画面也在转，一看就知道是 3D。
 *
 * 两段：
 * - 摆一次（swing）：开场照片淡出、3D 露出来以后，镜头连同注视点绕桥心的竖轴转过去 swingDeg 度，再转回开场机位。
 *   前后 swingSec 秒，按 (1 - cos) / 2 走，起步、掉头、停下都是慢的。转回来正好停在开场视角。
 * - 一直摆（orbit）：全部出齐以后用户还没碰过，就接着绕桥心在 0 和 orbitDeg 度之间来回慢慢摆，orbitSec 秒一个来回，两头慢慢掉头。
 *   不转整圈：截图看过一圈（12-11），镜头 4 米高绕整圈会上岸（前景一片草地）、贴着树、白堤横进前景。
 *   往负的方向（从开场往湖心那边）0 到 -90 度都在水面上，断桥、保俶塔、北山一直在画面里。摆一次也往这边摆。
 *
 * 用户一碰（按下、滚轮、按键、触屏）就永久停下，不拉回去，这一次打开不再自己转。
 * 不算碰的（12-12 用户在 S20 上发现点了竖屏提醒的“确定”、横过来以后画面就不动了）：classify 返回 'ignore' 的按下（“确定”“退出”按钮）不管。
 * 返回 'tap' 的（手机横着打开、第一次点画面只用来进全屏）先不停，手指挪出 8 像素（其实是在拖）才停。
 * hold 返回 true 的时候（竖屏提醒盖着画面）先不开始转，正在转的也停在原处等着，提醒拿掉再接着走。
 * 转的时候每秒最多画 capFps 帧（调用方用 shouldSkipFrame 跳帧）：镜头很慢，30 帧和 60 帧看不出差别，加载时开销少一半。
 */
export interface AttractOptions {
  pivot: THREE.Vector3;
  home: { position: THREE.Vector3; target: THREE.Vector3 };
  swingDeg?: number;
  swingSec?: number;
  orbitDeg?: number;
  orbitSec?: number;
  capFps?: number;
  /** 这一下按下怎么算：'ignore' 不算碰，'tap' 只是点一下就不算、拖起来才算，不返回就算碰 */
  classify?: (e: Event) => 'ignore' | 'tap' | undefined;
  /** 返回 true 时先不转（画面被盖着） */
  hold?: () => boolean;
}

export function createAttract(camera: THREE.PerspectiveCamera, target: THREE.Vector3, o: AttractOptions) {
  const swingRad = THREE.MathUtils.degToRad(o.swingDeg ?? 0) /* 12-15 用户：加载中转那一下一卡一卡（转的时候后台正一处处出景点），默认不摆，出齐以后直接慢慢来回摆；?attract=-35 还能看原来的 */, swingMs = (o.swingSec ?? 8) * 1000;
  const orbitRad = THREE.MathUtils.degToRad(o.orbitDeg ?? -90), orbitMs = (o.orbitSec ?? 80) * 1000, capMs = 1000 / (o.capFps ?? 30);
  type St = 'wait' | 'swing' | 'rest' | 'orbit' | 'off';
  let st: St = 'wait', t0 = 0, angle = 0, orbitWanted = false, lastDraw = -Infinity, ready = false, held = false, lastNow = 0;
  let pend: { x: number; y: number } | null = null; // 'tap' 那一下按下的位置
  const rel = new THREE.Vector3(), relT = new THREE.Vector3();
  rel.copy(o.home.position).sub(o.pivot); relT.copy(o.home.target).sub(o.pivot);
  const tmp = new THREE.Vector3();
  const place = (a: number) => {
    angle = a;
    tmp.copy(rel).applyAxisAngle(THREE.Object3D.DEFAULT_UP, a); camera.position.set(o.pivot.x + tmp.x, o.home.position.y, o.pivot.z + tmp.z);
    tmp.copy(relT).applyAxisAngle(THREE.Object3D.DEFAULT_UP, a); target.set(o.pivot.x + tmp.x, o.home.target.y, o.pivot.z + tmp.z);
  };
  const stop = () => { st = 'off'; pend = null; };
  const onDown = (e: Event) => {
    if (st === 'off') return;
    const c = o.classify?.(e);
    if (c === 'ignore') return;
    if (c === 'tap') { if (e.type === 'pointerdown') pend = { x: (e as PointerEvent).clientX, y: (e as PointerEvent).clientY }; return; }
    stop();
  };
  for (const ev of ['pointerdown', 'touchstart'] as const) addEventListener(ev, onDown, { capture: true, passive: true });
  for (const ev of ['wheel', 'keydown'] as const) addEventListener(ev, stop, { capture: true, passive: true });
  addEventListener('pointermove', (e: PointerEvent) => { if (pend && Math.hypot(e.clientX - pend.x, e.clientY - pend.y) > 8) stop(); }, { capture: true, passive: true });
  for (const ev of ['pointerup', 'pointercancel'] as const) addEventListener(ev, () => { pend = null; }, { capture: true, passive: true });
  const startOrbit = (now: number) => { st = 'orbit'; t0 = now; };
  return {
    /** 开场照片淡出完了：开始摆一次 */
    start() { ready = true; }, // 真正开始在 update 里：画面没被盖着才开始
    /** 全部出齐了：摆完以后接着一直转 */
    allDone(now = performance.now()) { if (st === 'off') return; orbitWanted = true; if (st === 'rest') startOrbit(now); },
    stop,
    /** 每帧在镜头更新之前调：要转就改镜头位置和注视点 */
    update(now = performance.now()) {
      const dt = now - lastNow; lastNow = now;
      held = !!o.hold?.();
      if (held) { if (st === 'swing' || st === 'orbit') t0 += dt; return; } // 盖着的时候停在原处，拿掉以后接着走
      if (st === 'wait' && ready) { if (swingRad === 0) { st = 'rest'; if (orbitWanted) startOrbit(now); } else { st = 'swing'; t0 = now; } }
      if (st === 'swing') {
        const u = Math.min(1, (now - t0) / swingMs);
        place(swingRad * (1 - Math.cos(2 * Math.PI * u)) / 2);
        if (u >= 1) { place(0); st = 'rest'; if (orbitWanted) startOrbit(now); }
      } else if (st === 'orbit') {
        place(orbitRad * (1 - Math.cos((2 * Math.PI * (now - t0)) / orbitMs)) / 2); // 从开场机位慢慢起步，到 orbitDeg 慢慢掉头，回来再接着摆
      }
    },
    /** 镜头正在自己转 */
    moving() { return !held && (st === 'swing' || st === 'orbit'); },
    /** 自己转的时候每秒最多画 capFps 帧：这一帧该跳过就返回 true */
    shouldSkipFrame(now = performance.now()) {
      if (!this.moving()) return false;
      if (now - lastDraw < capMs - 2) return true;
      lastDraw = now; return false;
    },
    state: () => st,
    /** 调试：停下，把镜头放到绕桥心 deg 度的位置（找路线用） */
    peek(deg: number) { st = 'off'; place(THREE.MathUtils.degToRad(deg)); },
    angleDeg: () => THREE.MathUtils.radToDeg(angle),
  };
}

// 开场循环视频（12-15 试验，opening-camera 分支；用户、Codex 一起定的方向）：
// 加载期间不在主线程上转 3D（后台补景点时一转就一卡一卡），改放一段预先录好的循环视频（tools/opening-video.mjs）：
// 开场机位绕断桥转 swing 度再转回来，首尾同一个画面。视频由浏览器另外一条线解码、上屏，后台再忙也顺。
// 第一帧画出来时开始放（在开场照片下面，照片淡出就露出来），出齐以后等视频转回原位那一帧停住，
// 云的时间对上视频，淡出露出底下停在开场机位的实时 3D，接上原来的慢摆。中途用户一碰：3D 放到视频当时的角度，视频马上拿掉。
export interface OpeningVideoMeta { swing: number; sec: number; t0: number; frames: number }

export function createOpeningVideo(src: string, meta: OpeningVideoMeta, hooks: {
  /** 把云和水的时间对到 t 秒（视频里那一帧用的时间） */
  syncTime: (t: number) => void;
  /** 用户接管：3D 镜头放到绕桥心 deg 度 */
  placeDeg: (deg: number) => void;
}) {
  const v = document.createElement('video');
  v.id = 'opening-video';
  v.muted = true; v.playsInline = true; v.loop = true; v.preload = 'auto';
  v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.disablePictureInPicture = true;
  v.src = src;
  document.body.prepend(v); // 放在最前面：画布没定位，视频盖得住它；后面的按钮、出处小字、加载提示都压在视频上面
  let shown = false, ending = false, gone = false;
  const degAt = (t: number) => meta.swing * (1 - Math.cos((2 * Math.PI * (t % meta.sec)) / meta.sec)) / 2;
  const remove = () => { gone = true; v.pause(); v.removeAttribute('src'); v.load(); v.remove(); };
  v.addEventListener('playing', () => { if (!gone && !shown) { shown = true; v.classList.add('on'); } }, { once: true });
  return {
    /** 第一帧画出来：开始放（放得起来才盖上去；放不起来，比如省电模式不让自动放，就一直是 3D，和原来一样） */
    begin() { if (!gone) v.play().catch(() => {}); },
    /** 视频正盖着 3D */
    showing: () => shown && !gone,
    /** 全部出齐：等视频转回原位那一帧（循环接头）停住，对上云，淡出，然后 cb（接慢摆）。没盖上过就直接 cb */
    finish(cb: () => void) {
      if (gone || ending) return;
      if (!shown) { remove(); cb(); return; }
      ending = true;
      let last = -1;
      const onFrame = (_n: number, m: { mediaTime: number }) => {
        if (gone) return;
        if (last >= 0 && m.mediaTime < last) { // 回到开头了：这一帧就是开场机位
          v.pause();
          hooks.syncTime(meta.t0 + meta.frames / 30 + m.mediaTime);
          v.classList.remove('on');
          setTimeout(() => { remove(); }, 700);
          cb();
          return;
        }
        last = m.mediaTime;
        v.requestVideoFrameCallback(onFrame);
      };
      v.requestVideoFrameCallback(onFrame);
    },
    /** 用户一碰：3D 放到视频当时的角度，视频马上拿掉 */
    takeover() {
      if (gone) return;
      const t = v.currentTime;
      hooks.placeDeg(degAt(t));
      hooks.syncTime(meta.t0 + t);
      remove();
    },
  };
}

// 开场视频（12-15/16 试验，opening-camera 分支，只在电脑上）：照片淡出以后原来 3D 实时转的那一下，后台正在补景点，一转就卡。
// 换成预先录好的一段高清视频（tools/opening-video.mjs）：12 秒，转出去 12 度、停 2 秒、转回来，最后一帧回到开场机位。
// 视频由浏览器另外一条线解码、上屏，后台再忙也顺。其余照原样：放完换回 3D 停在开场机位，出齐以后缓缓慢转。
// 第一帧画出来时把视频第一帧（就是开场机位）垫在照片下面，照片淡出完开始放。放完那一帧把云和水的时间对上，淡出露出 3D。
// 中途用户一碰：3D 放到视频当时的角度，视频马上拿掉。照片淡出完视频还放不了（没下完、浏览器不让自动放）：不用视频，照原来 3D 转。
export interface OpeningVideoMeta { deg: number; outSec: number; hold: number; t0: number }

export function createOpeningVideo(src: string, meta: OpeningVideoMeta, hooks: {
  /** 把云和水的时间对到 t 秒（视频里那一帧用的时间） */
  syncTime: (t: number) => void;
  /** 3D 镜头放到绕桥心 deg 度（用户中途接管） */
  placeDeg: (deg: number) => void;
  /** 放完了：3D 停在开场机位，接着照原样（出齐以后慢转） */
  done: () => void;
}) {
  const v = document.createElement('video');
  v.id = 'opening-video';
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.disablePictureInPicture = true;
  v.src = src;
  document.body.prepend(v); // 放在最前面：画布没定位，视频盖得住它；后面的按钮、出处小字、加载提示都压在视频上面
  let gone = false, started = false;
  const ease = (u: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2;
  const degAt = (t: number) => { const { deg, outSec: o, hold: h } = meta; return t <= o ? deg * ease(t / o) : t <= o + h ? deg : deg * (1 - ease((t - o - h) / o)); };
  const remove = () => { gone = true; v.pause(); v.removeAttribute('src'); v.load(); v.remove(); };
  const show = () => { if (!gone) v.classList.add('on'); };
  v.addEventListener('ended', () => {
    if (gone) return;
    hooks.syncTime(meta.t0 + v.duration);
    hooks.done();
    v.classList.remove('on'); gone = true;
    setTimeout(remove, 700);
  });
  return {
    /** 第一帧画出来：视频第一帧已经有了就垫在照片下面（照片淡出直接露出它） */
    prepare() { if (v.readyState >= 2) show(); },
    /** 照片淡出完：放得了就放；1.5 秒内还放不了就不用视频，fallback()（照原来 3D 转） */
    go(fallback: () => void) {
      if (gone) return;
      const play = () => { if (gone || started) return; started = true; show(); v.play().catch(() => { remove(); fallback(); }); };
      if (v.readyState >= 3) { play(); return; }
      v.addEventListener('canplay', play, { once: true });
      setTimeout(() => { if (!started && !gone) { remove(); fallback(); } }, 1500);
    },
    /** 视频正盖着 3D */
    showing: () => started && !gone,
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

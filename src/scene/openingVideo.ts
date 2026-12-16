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
  /** 视频不在了：放完，或者用户中途一碰拿掉（还没出齐就出“加载中”） */
  over: () => void;
}) {
  // index.html 网页一打开就放好、开始下载了（12-16，高配电脑上 3D 画好之前就到位）。没有的话（直接调用）在这里补
  const v = (document.getElementById('opening-video') as HTMLVideoElement | null) ?? (() => {
    const e = document.createElement('video');
    e.id = 'opening-video';
    e.muted = true; e.playsInline = true; e.preload = 'auto';
    e.setAttribute('muted', ''); e.setAttribute('playsinline', ''); e.disablePictureInPicture = true;
    e.src = src;
    document.body.prepend(e);
    return e;
  })();
  let gone = false, started = false;
  const ease = (u: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2;
  const degAt = (t: number) => { const { deg, outSec: o, hold: h } = meta; return t <= o ? deg * ease(t / o) : t <= o + h ? deg : deg * (1 - ease((t - o - h) / o)); };
  const remove = () => { gone = true; v.pause(); v.removeAttribute('src'); v.load(); v.remove(); };
  const show = () => { if (!gone) v.classList.add('on'); };
  v.addEventListener('ended', () => {
    if (gone) return;
    hooks.syncTime(meta.t0 + v.duration);
    hooks.done();
    hooks.over();
    v.classList.remove('on'); gone = true;
    setTimeout(remove, 700);
  });
  return {
    /** 第一帧画出来：视频第一帧已经有了就垫在照片下面（照片淡出直接露出它） */
    /**
     * 第一帧画出来（照片还盖着）：视频第一帧已经到了，就垫在照片下面，大小和照片这时一样，接着照片没做完的往后拉（同样的动画、同一时刻，浏览器自己做，后台忙也不卡）。
     * 返回 true：照片直接淡出，不用先半秒缩回去（12-16 用户：高配电脑开头"啪"一下，就是 3D 画好得早、照片剩下的 5% 挤在半秒里缩完）
     */
    prepare(): boolean {
      if (gone || v.readyState < 2) return false;
      const img = document.querySelector('#loading img') as HTMLElement | null;
      const a = img?.getAnimations?.()[0];
      if (a && a.currentTime !== null) {
        const pull = v.animate([{ transform: 'scale(1.06)' }, { transform: 'none' }], { duration: 10000, easing: 'cubic-bezier(.3, .1, .3, 1)', fill: 'both' });
        pull.currentTime = Number(a.currentTime);
      }
      v.style.transition = 'none'; show(); void v.offsetWidth; v.style.transition = ''; // 一下子就不透明：照片淡出时底下直接是视频，不露 3D
      return true;
    },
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
      hooks.over();
    },
  };
}

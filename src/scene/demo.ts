import * as THREE from 'three';

/**
 * 演示片的镜头路线（2026-12-01）：一串关键帧（时刻、镜头位置、目标点），位置和目标各用一条 Catmull-Rom 曲线穿过，
 * 按时刻在相邻关键帧之间插值——镜头连续滑过，不在关键帧上停顿。
 * 地名字幕：到景点时左下角淡入。开头、结尾淡入淡出。
 */
export interface DemoKey {
  t: number;
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

export interface DemoCaption {
  text: string;
  t0: number;
  t1: number;
}

export interface Demo {
  duration: number;
  /** 第 t 秒的镜头 */
  pose(t: number): { pos: THREE.Vector3; target: THREE.Vector3 };
  /** 第 t 秒的字幕和淡入淡出 */
  overlay(t: number): void;
}

/** fadeIn：开头黑屏淡入的秒数（默认 0.8；十景一集开头 0.9 秒俯冲，用 0.25，不然俯冲被黑屏吃掉） */
/** fadeOut：结尾淡出的秒数（默认 1.2；杭州城结尾吴山推向西湖边推边隐去，用 2.5） */
export function createDemo(keys: DemoKey[], captions: DemoCaption[], fadeIn = 0.8, fadeOut = 1.2): Demo {
  const P = new THREE.CatmullRomCurve3(keys.map((k) => k.pos), false, 'centripetal');
  const T = new THREE.CatmullRomCurve3(keys.map((k) => k.target), false, 'centripetal');
  const n = keys.length, duration = keys[n - 1].t;

  const cap = document.createElement('div');
  // 地名：画面最右边，竖排从上往下，大字；白字、笔画外描一圈黑边，没有框和底板
  // （用户 2026-12-01：原来左下角的小字没人看得到；"黑框白底"指白字黑描边，不是方框）
  cap.style.cssText = 'position:fixed;right:5vw;top:50%;transform:translateY(-50%);writing-mode:vertical-rl;text-orientation:upright;' +
    // 12-06 用户："白色还是看不清楚"：字改暖金黄（白墙多的城里白字和墙分不开），黑描边、柔光不变
    'color:#f2c14e;font:700 10vh/1 "Songti SC","STSong","Noto Serif CJK SC",serif;letter-spacing:.3em;' +
    // 12-06 第三集杭州城（用户："字还是写得太小了……白房子比较多，看不太清"，选 A）：7vh → 10vh，描边 0.55 → 1.1，外面一圈半透明黑柔光
    'white-space:nowrap;-webkit-text-stroke:1.1vh #000;paint-order:stroke fill;text-shadow:0 0 1.5vh rgba(0,0,0,.6),0 0 0.6vh rgba(0,0,0,.5);opacity:0;pointer-events:none;z-index:9';
  const fade = document.createElement('div');
  fade.style.cssText = 'position:fixed;inset:0;background:#000;opacity:1;pointer-events:none;z-index:10';
  document.body.append(cap, fade);
  const smooth = (x: number) => x * x * (3 - 2 * x);

  return {
    duration,
    pose(t) {
      t = THREE.MathUtils.clamp(t, 0, duration);
      let i = 0;
      while (i < n - 2 && t > keys[i + 1].t) i++;
      const f = (t - keys[i].t) / (keys[i + 1].t - keys[i].t);
      const u = (i + THREE.MathUtils.clamp(f, 0, 1)) / (n - 1);
      return { pos: P.getPoint(u), target: T.getPoint(u) };
    },
    overlay(t) {
      fade.style.opacity = String(Math.max(1 - t / fadeIn, 0, (t - (duration - fadeOut)) / fadeOut));
      const c = captions.find((x) => t >= x.t0 && t <= x.t1);
      if (c) {
        cap.textContent = c.text;
        cap.style.opacity = String(smooth(Math.min(1, (t - c.t0) / 0.6, (c.t1 - t) / 0.6)));
      } else cap.style.opacity = '0';
    },
  };
}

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

export function createDemo(keys: DemoKey[], captions: DemoCaption[]): Demo {
  const P = new THREE.CatmullRomCurve3(keys.map((k) => k.pos), false, 'centripetal');
  const T = new THREE.CatmullRomCurve3(keys.map((k) => k.target), false, 'centripetal');
  const n = keys.length, duration = keys[n - 1].t;

  const cap = document.createElement('div');
  cap.style.cssText = 'position:fixed;left:48px;bottom:56px;color:#fbf8f0;font:600 34px/1.2 "Songti SC","STSong",serif;letter-spacing:.25em;text-shadow:0 1px 6px rgba(0,0,0,.45);opacity:0;pointer-events:none;z-index:9';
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
      fade.style.opacity = String(Math.max(1 - t / 0.8, 0, (t - (duration - 1.2)) / 1.2));
      const c = captions.find((x) => t >= x.t0 && t <= x.t1);
      if (c) {
        cap.textContent = c.text;
        cap.style.opacity = String(smooth(Math.min(1, (t - c.t0) / 0.6, (c.t1 - t) / 0.6)));
      } else cap.style.opacity = '0';
    },
  };
}

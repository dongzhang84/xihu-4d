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
  /** 'title'：宣传片用的横排楷体，画面正中偏下、压在黑场上面也看得见（12-17 trailer：“字要稍微带点历史感”） */
  style?: 'title';
  /** 竖排地名字号（画面高度的百分比，默认 10）；宣传片用 7，比横排广告语小（12-17 用户：“竖着的字打这么大是否合理”） */
  size?: number;
  /** 标在景物旁边（12-17 宣传片，用户：“宝石流霞就写在宝石塔边上”）：世界坐标，字竖排小字，顶端对着这一点、在它右边，跟着景物在画面里走；出了画面就不显示 */
  at?: THREE.Vector3;
  /** 景物半径（米）：标注放在景物外侧，离开它在画面上的轮廓（12-17 用户：“写在边上……不要碰到整个建筑”） */
  r?: number;
  /** 字体（默认宋体）；宣传片用楷体，和广告语一致 */
  font?: string;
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
/** tail：画面隐去以后再留几秒黑场（宣传片结尾在黑底上出广告语和网址） */
/** project：世界坐标 → 屏幕像素（在画面后面返回 null），给 at 标注用 */
export function createDemo(keys: DemoKey[], captions: DemoCaption[], fadeIn = 0.8, fadeOut = 1.2, tail = 0, project?: (p: THREE.Vector3) => { x: number; y: number } | null): Demo {
  const P = new THREE.CatmullRomCurve3(keys.map((k) => k.pos), false, 'centripetal');
  const T = new THREE.CatmullRomCurve3(keys.map((k) => k.target), false, 'centripetal');
  const n = keys.length, lastKey = keys[n - 1].t, duration = lastKey + tail;
  const uAt = (t: number) => { t = THREE.MathUtils.clamp(t, 0, lastKey); let i = 0; while (i < n - 2 && t > keys[i + 1].t) i++; const f = (t - keys[i].t) / (keys[i + 1].t - keys[i].t); return (i + THREE.MathUtils.clamp(f, 0, 1)) / (n - 1); };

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
  // 宣传片字：横排楷体、暖白、细柔光，z-index 高过黑场（开场黑屏渐入时字已经在上面）
  const ttl = document.createElement('div');
  ttl.style.cssText = 'position:fixed;left:0;right:0;top:62%;text-align:center;color:#f3ead8;font:500 7.6vh/1.2 "Kaiti SC","STKaiti","KaiTi",serif;' +
    'letter-spacing:.35em;-webkit-text-stroke:.45vh rgba(20,14,8,.85);paint-order:stroke fill;' +
    // 12-17 用户：“字……有时候轮廓不太对……是不是要渲染一下边缘轮廓”：加深色描边，外面一层柔光，压在亮水面、天空上也分得开
    'text-shadow:0 0 1.6vh rgba(0,0,0,.6),0 0 .5vh rgba(0,0,0,.7);opacity:0;pointer-events:none;z-index:11;white-space:nowrap';
  document.body.append(cap, fade, ttl);
  // 景物旁的竖排小标注：每条一个元素
  const tags = captions.filter((c) => c.at).map((c) => {
    const el = document.createElement('div');
    el.textContent = c.text;
    el.style.cssText = 'position:fixed;left:0;top:0;writing-mode:vertical-rl;text-orientation:upright;color:#f2c14e;font:700 4.2vh/1 "Kaiti SC","STKaiti",serif;letter-spacing:.15em;' +
      // 用户：“得让大家看清楚是什么字”“稍微渲染一点”：描边加粗，外面两层深色柔光
      '-webkit-text-stroke:.8vh #000;paint-order:stroke fill;text-shadow:0 0 1vh rgba(0,0,0,.85),0 0 2.2vh rgba(0,0,0,.5);opacity:0;pointer-events:none;z-index:9;white-space:nowrap';
    if (c.size) el.style.fontSize = c.size + 'vh'; // 标注字号（默认 4.2vh；武林门大一点）
    document.body.append(el);
    // 字钉在世界里的一个固定点上：景物中心往右挪 r 米（“右”按这条字出现中途那一刻镜头的朝向定），之后跟着这个点走，不再按远近重算间距
    // （12-17 用户：“老是飘啊飘的……能固定尽量固定，跟景点在一起”）
    const u = uAt((c.t0 + c.t1) / 2), cp = P.getPoint(u), ct = T.getPoint(u);
    const fwd = ct.clone().sub(cp).setY(0).normalize(), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const pin = c.at!.clone().add(right.multiplyScalar(c.r ?? 8));
    return { c, el, pin };
  });
  const smooth = (x: number) => x * x * (3 - 2 * x);

  return {
    duration,
    pose(t) {
      t = THREE.MathUtils.clamp(t, 0, lastKey);
      let i = 0;
      while (i < n - 2 && t > keys[i + 1].t) i++;
      const f = (t - keys[i].t) / (keys[i + 1].t - keys[i].t);
      const u = (i + THREE.MathUtils.clamp(f, 0, 1)) / (n - 1);
      return { pos: P.getPoint(u), target: T.getPoint(u) };
    },
    overlay(t) {
      fade.style.opacity = String(Math.max(1 - t / fadeIn, 0, (t - (lastKey - fadeOut)) / fadeOut));
      const tc = captions.find((x) => x.style === 'title' && t >= x.t0 && t <= x.t1);
      if (tc) { if (ttl.dataset.t !== tc.text) { ttl.dataset.t = tc.text; const [a, b] = tc.text.split('\n'); ttl.textContent = a; if (b) { const sm = document.createElement('div'); sm.textContent = b; sm.style.cssText = 'font-size:.5em;letter-spacing:.18em;margin-top:1.2vh;-webkit-text-stroke:0'; ttl.append(sm); } // 黑场后的结尾字放画面正中（12-17 用户：“打开黑了以后那个广告要居中……太偏下了”），画面上的广告语仍在 62%
        const blk = tc.t0 >= lastKey - 0.5; ttl.style.top = blk ? '50%' : '62%'; ttl.style.transform = blk ? 'translateY(-50%)' : ''; } ttl.style.opacity = String(smooth(Math.min(1, (t - tc.t0) / 1.2, (tc.t1 - t) / 1.2))); } else ttl.style.opacity = '0';
      for (const { c: g, el, pin } of tags) {
        const on = t >= g.t0 && t <= g.t1, q = on && project ? project(pin) : null;
        if (!q || q.x < 0 || q.x > innerWidth * 0.95 || q.y < innerHeight * 0.03 || q.y > innerHeight * 0.9) { el.style.opacity = '0'; continue; }
        const h = el.offsetHeight, lx = q.x + innerHeight * 0.006;
        el.style.transform = `translate(${lx.toFixed(1)}px, ${(q.y - h / 2).toFixed(1)}px)`;
        el.style.opacity = String(smooth(Math.min(1, (t - g.t0) / 0.5, (g.t1 - t) / 0.5)));
      }
      const c = captions.find((x) => x.style !== 'title' && !x.at && t >= x.t0 && t <= x.t1);
      if (c) {
        cap.textContent = c.text; cap.style.fontFamily = c.font ?? '"Songti SC","STSong","Noto Serif CJK SC",serif'; const sz = c.size ?? 10; cap.style.fontSize = sz + 'vh'; cap.style.webkitTextStroke = (1.1 * sz / 10).toFixed(2) + 'vh #000';
        cap.style.opacity = String(smooth(Math.min(1, (t - c.t0) / 0.6, (c.t1 - t) / 0.6)));
      } else cap.style.opacity = '0';
    },
  };
}

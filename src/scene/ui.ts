import * as THREE from 'three';

/**
 * 页面上的两样东西：景点标签栏（上方）和指北针（右上角）。2026-12-01。
 *
 * 标签栏：两级。第一行是分组（scene/tabGroups.ts），点开第二行是组里的景点（2026-12-04 改；原来一排平铺）。
 */
export interface TabEntry {
  name: string;
  go(): void;
}

const CSS = `
#tabs { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 210px);
  display: flex; flex-direction: column; align-items: center; gap: .43em; font: 14px/1 system-ui, sans-serif; font-size: clamp(12px, 1.1vw, 18px); z-index: 5; }
/* 12-17 用户：笔记本上按钮太小、平板上太大（景点那排折成三行）。字号跟窗口宽走（约 1.1%，12–18px），内边距、间距用 em 跟着缩。手机（body.phone）在 phoneUi.ts 里另有一套，不受影响 */
#tabs .row { display: flex; flex-wrap: wrap; justify-content: center; gap: .43em; overflow-x: auto; max-width: 100%; padding: 2px; scrollbar-width: none; }
#tabs .row::-webkit-scrollbar { display: none; }
#tabs button { flex: none; border: 0; border-radius: 1.1em; padding: .5em .93em; background: rgba(250,248,242,.72); color: #2b3338;
  font: inherit; letter-spacing: .06em; cursor: pointer; box-shadow: 0 1px 3px rgba(0,0,0,.12); transition: background .2s, color .2s; }
#tabs button:hover { background: rgba(255,255,255,.92); }
#tabs button.on { background: rgba(40,46,50,.82); color: #f6f2e8; }
#tabs .sub button { padding: .46em .92em; font-size: .93em; background: rgba(250,248,242,.6); }
#tabs .sub button.on { background: rgba(40,46,50,.82); color: #f6f2e8; }
#tabs .sub:empty { display: none; }
#tabs .row.grp button.open:not(.on) { background: rgba(255,255,255,.95); box-shadow: inset 0 0 0 1.5px rgba(40,46,50,.55); }
@media (max-width: 760px) { #tabs { left: 8px; right: 92px; transform: none; width: auto; max-width: none; align-items: flex-start; } #tabs .row { flex-wrap: nowrap; justify-content: flex-start; } }
#compass { position: fixed; top: 10px; right: 12px; width: 76px; text-align: center; cursor: pointer; z-index: 5;
  font: 12px/1.3 system-ui, sans-serif; color: #2b3338; user-select: none; }
#compass svg { width: 64px; height: 64px; display: block; margin: 0 auto 2px; filter: drop-shadow(0 1px 2px rgba(0,0,0,.2)); }
#compass .lbl { opacity: .8; }
`;

export function createTabBar(entries: TabEntry[]): { setActive(name: string | null): void } {
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  const root = document.createElement('div');
  root.id = 'tabs';
  const row = document.createElement('div');
  row.className = 'row';
  root.appendChild(row);
  document.body.appendChild(root);
  const btns = new Map<string, HTMLButtonElement>();
  for (const e of entries) {
    const b = document.createElement('button');
    b.textContent = e.name;
    b.addEventListener('click', e.go);
    btns.set(e.name, b);
    row.appendChild(b);
  }
  return {
    setActive(name) {
      btns.forEach((b, k) => b.classList.toggle('on', k === name));
    },
  };
}

/** 两级景点栏：groups 第一行，点组展开第二行；items 的 key 是到达后报回来的名字（景点名或单独机位的 label） */
export interface GroupedTab { name: string; noFly?: boolean; items: { label: string; key: string }[] }
const PHONE = () => document.body.classList.contains('phone');
/** off：这一处在这台设备上看不了（手机精简版不生成的，12-10 S20 试用：点了才知道“请用电脑看”）。标签变灰、后面加一个小电脑，点了照样交给 on 处理（提示原因） */
const PC_ICON = '<svg class="pc" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1.5" y="2.5" width="13" height="8.5" rx="1"/><path d="M5.5 14h5M8 11v3"/></svg>';
const OFF_CSS = '#tabs button.off { opacity: .55; } #tabs button .pc { width: 12px; height: 12px; margin-left: 3px; vertical-align: -1px; }';
export function createGroupedTabBar(groups: GroupedTab[], on: { group(g: GroupedTab): void; item(g: GroupedTab, key: string, label: string): void; off?: (key: string, label: string) => boolean }): { setActive(key: string | null): void } {
  const st = document.createElement('style');
  st.textContent = CSS + OFF_CSS;
  document.head.appendChild(st);
  const root = document.createElement('div');
  root.id = 'tabs';
  const row = document.createElement('div'), sub = document.createElement('div');
  row.className = 'row grp'; sub.className = 'row sub';
  root.append(row, sub);
  document.body.appendChild(root);
  let open: GroupedTab | null = null, active: string | null = null;
  const gb = new Map<GroupedTab, HTMLButtonElement>();
  const paint = () => {
    gb.forEach((b, g) => { b.classList.toggle('open', g === open); b.classList.toggle('on', g.items.length === 0 ? g.name === active : g === open && g.items.some((i) => i.key === active)); });
    sub.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b as HTMLButtonElement).dataset.key === active));
  };
  const show = (g: GroupedTab | null) => {
    open = g; sub.replaceChildren();
    if (g) for (const it of g.items) { const b = document.createElement('button'); b.textContent = it.label; b.dataset.key = it.key; if (on.off?.(it.key, it.label)) { b.classList.add('off'); b.insertAdjacentHTML('beforeend', PC_ICON); } b.addEventListener('click', () => { active = it.key; paint(); on.item(g, it.key, it.label); if (PHONE() && !b.classList.contains('off')) setTimeout(() => show(null), 250); }); /* 手机横屏：点了景点就把第二行收起来，不挡画面（12-10 Part VI 第 5 步） */ /* 一点就变黑，不等飞到（12-04 用户） */ sub.appendChild(b); }
    paint();
  };
  for (const g of groups) {
    const b = document.createElement('button');
    b.textContent = g.name;
    if (g.items.length ? g.items.every((i) => on.off?.(i.key, i.label)) : on.off?.(g.name, g.name)) { b.classList.add('off'); b.insertAdjacentHTML('beforeend', PC_ICON); } // 整组都看不了的（湖外、杭州城）组按钮也灰
    b.addEventListener('click', () => { if (!g.items.length) active = g.name; show(g.items.length ? g : null); on.group(g); });
    gb.set(g, b); row.appendChild(b);
  }
  return {
    setActive(key) {
      active = key;
      // 到了一个景点：当前展开的组里有它就留着，没有就展开第一个含它的地理组（主题组排在前面，所以从后往前找）
      if (PHONE()) { paint(); return; } // 手机：到了景点不自动展开第二行
      if (key && !(open && open.items.some((i) => i.key === key))) { const g = [...groups].reverse().find((x) => x.items.some((i) => i.key === key)); if (g) show(g); else paint(); }
      else paint();
    },
  };
}

const DIRS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];

/**
 * 指北针：表盘跟着相机的水平朝向转，红针永远指向真北（场景里 −z 是北）。
 * 点一下：绕当前看的那一点转到朝正北看，距离、高度不变。
 */
export function createCompass(
  camera: THREE.Camera, target: () => THREE.Vector3, fly: (p: THREE.Vector3, t: THREE.Vector3) => void,
): { update(): void } {
  const root = document.createElement('div');
  root.id = 'compass';
  root.title = '点一下：转到朝北看';
  root.innerHTML = `<svg viewBox="0 0 64 64">
    <circle cx="32" cy="32" r="30" fill="rgba(250,248,242,.78)" stroke="rgba(43,51,56,.35)" stroke-width="1"/>
    <g class="dial">
      <g stroke="rgba(43,51,56,.45)" stroke-width="1">
        ${[...Array(16)].map((_, i) => { const a = (i * Math.PI) / 8, r0 = i % 4 ? 26 : 23; return `<line x1="${32 + Math.sin(a) * r0}" y1="${32 - Math.cos(a) * r0}" x2="${32 + Math.sin(a) * 28}" y2="${32 - Math.cos(a) * 28}"/>`; }).join('')}
      </g>
      <polygon points="32,9 37,32 27,32" fill="#c0392b"/>
      <polygon points="32,55 37,32 27,32" fill="#8a9096"/>
      <circle cx="32" cy="32" r="2.5" fill="#2b3338"/>
      <g font-size="9" font-family="system-ui, sans-serif" text-anchor="middle" fill="#2b3338">
        <text x="32" y="8" fill="#c0392b" font-weight="bold">北</text>
        <text x="58" y="35">东</text><text x="32" y="62">南</text><text x="6" y="35">西</text>
      </g>
    </g>
  </svg><div class="lbl"></div>`;
  document.body.appendChild(root);
  const dial = root.querySelector('.dial') as SVGGElement;
  const lbl = root.querySelector('.lbl') as HTMLDivElement;
  const f = new THREE.Vector3();
  let last = NaN;

  root.addEventListener('click', () => {
    const t = target(), p = camera.position;
    const d = Math.hypot(p.x - t.x, p.z - t.z);
    fly(new THREE.Vector3(t.x, p.y, t.z + d), t.clone()); // 相机在目标正南，朝北看
  });

  return {
    update() {
      f.subVectors(target(), camera.position);
      if (Math.hypot(f.x, f.z) < 1e-6) return;
      const bearing = Math.atan2(f.x, -f.z); // 视线方向，从北顺时针
      if (Math.abs(bearing - last) < 1e-4) return;
      last = bearing;
      dial.setAttribute('transform', `rotate(${(-bearing * 180) / Math.PI} 32 32)`);
      const k = ((Math.round(bearing / (Math.PI / 4)) % 8) + 8) % 8;
      lbl.textContent = `朝${DIRS[k]}看`;
    },
  };
}

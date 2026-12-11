import * as THREE from 'three';

/**
 * 同一张照片只传一次显卡（2026-12-09 手机精简 3D 和加载 Part V 第 6 节 C 项）。
 * 石墙、小路、桥面这些照片贴图在十几处景点里各自 new TextureLoader().load(同一个文件)，每次一份图片、一份显卡贴图：
 * textures/stone/wall.jpg 建了 13 次，手机低档全部出齐时照片贴图 218 MB，大半是重复的。
 * 这里统一处理：同一个网址第一次加载到的图片数据（three.js 的 Source）记下来，以后再加载同一个网址，新贴图换成共用这一份。
 * 平铺次数、偏移、颜色空间、过滤这些设置还在各自的贴图上；three.js 按“图片数据 + 这些设置”认显卡贴图，设置一样的只传一份，不一样的照旧各传各的。
 * ?noshare 关掉（对照）
 */
const shared = new Map<string, THREE.Texture['source']>();
let on = true;
const noUrlKey = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nourlkey');
/**
 * 照片一加载完就传上显卡（12-10 加载停顿：后台补景点时，景点里的照片加载完以后要等下一帧画面一口气传，
 * 孤山公园、俞楼那一帧光传照片 0.2 秒多，手机速度）。加载回调本来就是各自一个任务，在这里传就分散开了，传的内容不变。
 * 只在后台补景点时由 main.ts 接上，第一帧以前不接（那时反正要等第一帧一起传）
 */
let uploadNow: ((t: THREE.Texture) => void) | null = null;
/** 还在加载的照片张数（12-10：远看版要等照片都到齐再取平均色，不然颜色跟着加载快慢变） */
let pending = 0;
export function pendingTextureLoads() { return pending; }
export function setTextureUploadOnLoad(f: ((t: THREE.Texture) => void) | null) { uploadNow = f; }
export function installSharedTextures(enabled = true) {
  on = enabled;
  const orig = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = function (this: THREE.TextureLoader, url: string, onLoad?: (t: THREE.Texture) => void, onProgress?: (e: ProgressEvent) => void, onError?: (e: unknown) => void) {
    const key = this.manager.resolveURL((this.path || '') + url);
    pending++;
    let settled = false; const settle = () => { if (!settled) { settled = true; pending--; } };
    const tex = orig.call(this, url, (t: THREE.Texture) => {
      settle();
      if (on) {
        const s = shared.get(key);
        if (s && s !== t.source) { t.source = s; t.needsUpdate = true; }
        else if (!s) shared.set(key, t.source);
      }
      onLoad?.(t);
      if (uploadNow) try { uploadNow(t); } catch { /* 传不上就等画面那一帧照旧传 */ }
    }, onProgress, (e: unknown) => { settle(); onError?.(e); });
    // 合并网格认贴图用的身份（12-10）：一调用就标上网址。原来按图片数据（source）认，source 要等加载完才换成共用的那份，
    // 合并时这张照片加载完没有，决定两块网格合不合得到一起，几何指纹偶尔会变（12-10 文档第 4 节第 3 条）。同一个网址内容相同，加载先后不再影响分组
    if (on && !noUrlKey) tex.userData.srcKey = 'url:' + key; // ?nourlkey：对照（回到按图片数据认）
    return tex;
  } as typeof THREE.TextureLoader.prototype.load;
}
/** 全部出齐以后不再加载新景点，放掉这张表（图片数据还在各自的贴图上） */
export function clearSharedTextures() { shared.clear(); }

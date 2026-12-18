import * as THREE from 'three';
import { pip } from './geo/pip';
import { createCityLite, paintCityGround, restoreCityGround, type CityGroundUndo } from './landmarks/cityLite';
import { coarsenGridPatch } from './scene/coarsenPatch';
import { createFarProxies } from './scene/farProxy';
import { createFarTrees } from './scene/farTrees';
import { setupPhoneUi, type PhoneUiApi } from './scene/phoneUi';
import { rememberStatic, showStatic } from './phoneStatic';
import { installSharedTextures, clearSharedTextures, setTextureUploadOnLoad, pendingTextureLoads } from './scene/sharedTextures';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from './scene/sun';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSM } from 'three/addons/csm/CSM.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from './scene/atmosphere';
import { createCanalWater, createWater, setReflectionSky, reflections, setReflectScale, renderWithMirrors } from './scene/water';
import { compressMesh } from './scene/compressGeometry';
import { clearAgedCache, prewarmAgedWalls } from './generators/gardenWall';
import { createIdleRender } from './scene/idleRender';
import { loadTerrain, createOuterGround, fetchTerrainData, setTerrainOverlay } from './scene/terrain';
import { createCauseway, type CausewayHead } from './scene/causeway';
import { createVegetation, createLeafMaterial, barkMaterial } from './scene/vegetation';
import { paintFarHills } from './scene/farHills';
import { hillColorMapAsync, createHillDetail, hillOwns, beishanOpts, createXizhaoTrees, createNanpingTrees, createLingyinTrees, lingyinMask, tianzhuMask, type HillDetailOpts } from './scene/hillDetail';
import { nanpingExclude } from './scene/hillColorCore';
import { createWeeds } from './scene/weeds';
import { buildTree, SHAPES } from './generators/tree';
import { leafMaterial } from './scene/vegetation';
import { loadTiled, setMaxAnisotropy } from './scene/textures';
import { Navigator, type Landmark } from './scene/navigation';
import { createGroupedTabBar, type GroupedTab, createCompass } from './scene/ui';
import { TAB_GROUPS } from './scene/tabGroups';
import { createDemo, type DemoKey } from './scene/demo';
import { createArchBridge, headingToRotationY, type ArchBridgeParams } from './generators/archBridge';
import { createStelePavilion, type PavilionParams } from './generators/pavilion';
import { createScreenWall } from './generators/screenWall';
import { createBaochuPagoda, createLeifengRuin, type BaochuParams, type LeifengParams } from './generators/brickPagoda';
import leifengta from '../data/features/leifengta.json';
import jingcisi from '../data/features/jingcisi.json';
import quyuanData from '../data/features/quyuan.json';
import baiyunanData from '../data/features/baiyunan.json';
import { createBaiyunan, type BaiyunanData } from './landmarks/baiyunan';
import { createQuyuan, type QuyuanData } from './landmarks/quyuan';
import { placeGuozhuangSliced } from './landmarks/guozhuangPlace';
import { placeLingyin } from './landmarks/lingyinPlace';
import { placeLiuzhuang } from './landmarks/liuzhuangPlace';
import type { LiuData } from './landmarks/liuzhuang';
import liuzhuangData from '../data/features/liuzhuang.json';
import { lingyinFrame, type LingyinData } from './landmarks/lingyin';
import lingyinData from '../data/features/lingyin.json';
import { coplanarCheck } from './design/coplanarCheck';
import { placeYuewangSliced } from './landmarks/yuewangPlace';
import { placeYulouSliced } from './landmarks/yulouPlace';
import { placeFangheSliced } from './landmarks/fanghePlace';
import { placeJianpao } from './landmarks/jianpaoPlace';
import { placeBaoqingSliced } from './landmarks/baoqingPlace';
import { placeZhanggongciGround } from './landmarks/zhanggongciPlace';
import { PlanTape, type TapeFile } from './landmarks/cityTape';
import { prewarmCalcWorker, runCalc } from './scene/calcWorker';
import type { IslandFieldGrid } from './landmarks/santanField';
import { ZG_TAIHU } from './landmarks/zhanggongci';
import { placeGuyunSliced } from './landmarks/guyunPlace';
import { placeBaopuSliced } from './landmarks/baopuPlace';
import { placeTianzhu, placeTianzhuRoad } from './landmarks/tianzhuPlace';
import { TZ_XIA, TZ_ZHONG, TZ_SHANG } from './landmarks/tianzhu';
import { BAOPU_ROCKS } from './landmarks/baopu';
import { placeGushanParkSliced, type ParkNeighbor } from './landmarks/gushanParkPlace';
import { createWenlange, wenlangeRocks, type WenlanData } from './landmarks/wenlange';
import wenlanData from '../data/features/wenlange.json';
import zjlibData from '../data/features/zjlib.json';
import { createZjlib, type ZjlibData } from './landmarks/zjlib';
import { placeGushanRoad } from './landmarks/gushanRoadPlace';
import { createFengxiaoqing, fxqGround, FXQ } from './landmarks/fengxiaoqing';
import gushanParkData from '../data/features/gushanpark.json';
import type { GushanParkData } from './landmarks/gushanPark';
import { placeBaochuSurround, type BaochuSite } from './landmarks/baochuPlace';
import { placeXiling } from './landmarks/xilingPlace';
import { placeYuqian } from './landmarks/yuqianPlace';
import { placeTaoguang } from './landmarks/taoguangPlace';
import { placeBeigaofeng } from './landmarks/beigaofengPlace';
import { placeSanshengshi } from './landmarks/sanshengshiPlace';
import { placeXizhaosi } from './landmarks/xizhaosiPlace';
import { createXizhaosiSurround } from './landmarks/xizhaosiSurround';
import { placeXiaoyoutian, prefetchXiaoyoutianGround } from './landmarks/xiaoyoutianPlace';
import { placeJiaoshi } from './landmarks/jiaoshiPlace';
import { createWulinmen } from './landmarks/wulinmen';
import { createWulinmenOutside } from './landmarks/wulinmenOutside';
import { placeZhijiang } from './landmarks/zhijiangPlace';
import { placeHubinParkSliced, inHubinPark, hubinReserve } from './landmarks/hubinPlace';
import { placeWushan, wushanReserve } from './landmarks/wushanPlace';
import { createHuxueyan, huxueyanReserve, hxyInside, huxueyanRocks } from './landmarks/huxueyan';
import { createGulou, gulouReserve } from './landmarks/gulou';
import { placeHuqingyu, huqingyuReserve, inHuqingyu } from './landmarks/huqingyuPlace';
import { placeChengzhan, chengzhanReserve, inChengzhan } from './landmarks/chengzhanPlace';
import { placeRailway, railwayReserve, railwayWallBreaks, inRailway } from './landmarks/railwayPlace';
/** 城里留地（cityHouses 的 reserve）合并：湖滨公园、吴山 */
type Reserve = { box: [number, number, number, number]; at: (x: number, z: number) => boolean };
function joinReserve(...rs: (Reserve | undefined)[]): Reserve | undefined {
  const l = rs.filter((r): r is Reserve => !!r); if (l.length < 2) return l[0];
  return { box: [Math.min(...l.map((r) => r.box[0])), Math.max(...l.map((r) => r.box[1])), Math.min(...l.map((r) => r.box[2])), Math.max(...l.map((r) => r.box[3]))],
    at: (x, z) => l.some((r) => x >= r.box[0] && x <= r.box[1] && z >= r.box[2] && z <= r.box[3] && r.at(x, z)) };
}
import { placeLongjing } from './landmarks/longjingPlace';
import { ZQ } from './landmarks/zhaoqing';
import { LJ_ROCKS } from './landmarks/longjing';
import { placeLyTgPath } from './landmarks/lyTgPath';
import baochuSurround from '../data/features/baochu-surround.json';
import yulouData from '../data/features/yulou.json';
import { yulouRocks, type YulouData } from './landmarks/yulou';
import yuewangData from '../data/features/yuewang.json';
import guozhuangData from '../data/features/guozhuang.json';
import type { YueData } from './landmarks/yuewang';
import { guozhuangRocks, type GuoData } from './landmarks/guozhuang';
import { createJingciTemple, carveTerrainForTemple, nearTemple, pathTexture as jcPathTexture, shareMaterials, type JingciDesign } from './landmarks/jingciTemple';
import { createJingciSurround, distToPolyline, type JingciSurround } from './landmarks/jingciSurround';
import { slabTexture } from './generators/courtyard';
import baochuta from '../data/features/baochuta.json';
import duanqiao from '../data/features/duanqiao.json';
import jindaiqiao from '../data/features/jindaiqiao.json';
import xilingqiao from '../data/features/xilingqiao.json';
import sudiData from '../data/features/sudi.json';
import { createSmallHall } from './generators/smallHall';
import { createHall, type HallParams } from './generators/hall';
import suxiaoxiaomu from '../data/features/suxiaoxiaomu.json';
import pinghu from '../data/features/pinghuqiuyue.json';
import { createPinghuQiuyue, type PinghuParams } from './generators/pinghuQiuyue';
import santan from '../data/features/santanyinyue.json';
import vegTerrainBefore from '../data/geo/veg-terrain-before.json';
import { createStonePagoda } from './generators/stonePagoda';
import { createFlatBridge, attachToSeat, attachToRect, seatRotation, inSeat, type PavilionSeat, type BridgeEndInfo } from './generators/flatBridge';
import { createTaihuStone, prebuildTaihu, clearTaihuCache } from './generators/taihuStone';
import { recomputeTerrainNormals, untrackTerrainNormals } from './scene/terrainNormals';
import { createCorridor } from './generators/corridor';
import { createStonePath } from './generators/stonePath';
import { gravelTexture as zgGravelTexture } from './landmarks/zhanggongci';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildIslandLand } from './landmarks/santanLand';
import padsGeo from '../data/geo/pads.json';
import huagangData from '../data/features/huagang.json';
import yudaiData from '../data/features/yudaiqiao.json';
import { createHuagang, createYudai, type HuagangData, type YudaiData } from './landmarks/huagang';
import { createJiangzhuang, jiangSplat, type JiangData } from './landmarks/jiangzhuang';
import jiangData from '../data/features/jiangzhuang.json';
import { createCity, type CityData } from './landmarks/city';
import { createLiulang, regroundLiulang, type LiulangData } from './landmarks/liulang';
import liulangData from '../data/features/liulangwenying.json';
import qianwangciData from '../data/features/qianwangci.json';
import { createQianwangci, type QianwangciData } from './landmarks/qianwangci';
import qiantangData from '../data/features/qiantang.json';
import { createQiantang, type QiantangData } from './landmarks/qiantang';
import { createLiuhePagoda } from './generators/liuhePagoda';
import { createHuxinting, createRuangongdun, type HuxinData } from './landmarks/huxin';
import huxinData from '../data/features/huxinting.json';
import { createNanshanRoad, createYongjinSluice, type NanshanData } from './landmarks/nanshan';
import { createSmoothShore } from './landmarks/shore';
import nanshanData from '../data/features/nanshanlu.json';
import { HOUSE_LAYER } from './landmarks/cityHouses';
import { createPerfTier, TIER_FX, fxWithQuery, LAKE_BASIC_LAYER } from './scene/perfTier';
import cityData from '../data/geo/city-1915.json';
import { mergeScene } from './scene/mergeScene';
import { createAttract } from './scene/attract';
import { createOpeningVideo } from './scene/openingVideo';
import { stat } from './stats';

const BASE = import.meta.env.BASE_URL;

const WATER = new THREE.Color('#3b4a42');
const FOG_DENSITY = 0.00012; // 晴天：0.00024 → 0.00012，远山不再被雾吞成白色

interface Geo {
  lake: { outer: [number, number][][]; inner: [number, number][][] };
  baidi: [number, number][];
  bridges: Record<string, { x: number; z: number; length: number; heading: number }>;
  baochuta: { x: number; z: number };
  sudi: [number, number][];
  sudiBridges: { name: string; x: number; z: number; heading: number }[];
}

// 对数深度缓冲：近 0.5 米、远 60 公里，普通深度缓冲在 5 公里外分不清 3 米以内的前后，拉远时山、堤、建筑来回闪（用户 2026-12-01）
// 要高性能显卡（2026-12-08，docs/performance/普通电脑和手机优化-2026-12-07.md Part VI）：双显卡的电脑（Intel 集成 + AMD/NVIDIA 独立，比如 2019 款 16 寸 MacBook Pro）
// 不要求的话 Chrome 默认用省电的集成显卡画 3D
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
// 像素倍数（2026-12-07 省内存第 3 项，docs/performance/普通电脑和手机优化-2026-12-07.md）：电脑最高 2 倍不变。手机、平板（手指操作）最高 1.5 倍，
// 2 倍比 1 倍多占显卡内存约 0.5–0.65 GB（画面缓冲、倒影）。?dpr=1.5 之类可以手动指定（测试用）
// 画质分档（2026-12-07 省内存第 5 项）：?quality=high|mid|low 指定。不加就自动判断（2026-12-08 用户同意改成默认自动，Part VI）。
// 中档：1 倍像素、倒影画布减半。低档：再加阴影图 2048 → 1024、程序画的贴图传上显卡前尺寸减半
type Quality = 'high' | 'mid' | 'low';
// 手机或平板（boot.ts 定，12-16 平板也走精简版）：低档、开场实时转 35 度 4 秒、太卡和掉线两次退回静帧
const MOBILE = !!((window as unknown as { __phone?: boolean; __tablet?: boolean }).__phone || (window as unknown as { __tablet?: boolean }).__tablet);
const DEV_NAME = (window as unknown as { __phone?: boolean }).__phone ? '手机' : '平板';
function detectQuality(): Quality {
  const touch = window.matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width, screen.height) < 600;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory, cores = navigator.hardwareConcurrency || 8;
  let gpu = '';
  try { const c = document.createElement('canvas').getContext('webgl'); const e = c?.getExtension('WEBGL_debug_renderer_info'); if (c && e) gpu = String(c.getParameter(e.UNMASKED_RENDERER_WEBGL)); } catch { /* 拿不到就按别的判断 */ }
  if ((touch && small) || MOBILE) return 'low'; // 手机、平板（含 ?phone、?tablet，boot.ts 定）
  if ((mem !== undefined && mem <= 4) || /SwiftShader|llvmpipe|Mali|Adreno|PowerVR/i.test(gpu)) return 'low'; // 小内存、手机类显卡、软件渲染
  // 内存不进中档的判断：Chrome 报的内存只有 0.25、0.5、1、2、4、8 几档，16、32 GB 的电脑也报 8（2026-12-08 第三方指出），按“≤ 8”判会让用 Chrome 的电脑全落中档。
  // 代价：Chrome 分不清 8 GB 和 16 GB，8 GB 的电脑只能靠下面显卡、核数两条区分。判断用的这块小画布没要求高性能显卡，双显卡电脑读到的是集成显卡（偏保守）
  if (cores <= 4 || /Intel/i.test(gpu) || touch) return 'mid'; // 普通笔记本、集成显卡、平板
  return 'high';
}
const QUALITY_Q = new URLSearchParams(location.search).get('quality');
const QUALITY: Quality = QUALITY_Q === 'high' || QUALITY_Q === 'mid' || QUALITY_Q === 'low' ? QUALITY_Q : detectQuality();
(window as unknown as { __quality: Quality }).__quality = QUALITY;
setReflectScale(QUALITY === 'high' ? 1 : 0.5);
const DPR_Q = Number(new URLSearchParams(location.search).get('dpr'));
renderer.setPixelRatio(DPR_Q > 0 ? DPR_Q : QUALITY !== 'high' ? 1 : Math.min(window.devicePixelRatio, window.matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
// 数据压缩（省内存第 4 项）：?compress 打开（用户 review 以前先不改默认）
const TABLET = !!(window as unknown as { __tablet?: boolean }).__tablet;
// 省显存那几项（几何压缩、程序贴图减到四分之一、照片贴图和阴影图减半）：平板（12-16 iPad 加载途中反复刷新）和 iPhone（同样是 Safari，模拟量出全部出齐显存 576 MB，和 iPad 崩之前一样）。安卓手机不动（S20 测过没问题）
const SAVE_GPU = TABLET || /iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); // 最后一条：iPhone、iPad 点了“请求桌面网站”自称 Mac（Codex 12-16 复查查出），判法同 boot.ts
// 12-16 平板（iPad Safari 内存额度小，精简版加载到孤山路一带就超）：默认打开压缩，程序画的贴图边长减到四分之一（下面 preUpload）。?nocompress 对照
const COMPRESS = new URLSearchParams(location.search).has('compress') || (SAVE_GPU && !new URLSearchParams(location.search).has('nocompress'));
// 几何数据传上显卡时做个标记（省内存第 2 项）：全部出齐以后，已经传上去的在 JS 里那份可以放掉
// 2026-12-10：同时记下传上去的是第几版。改过还没传的（version 比传上去的新）不能当场放，否则下一帧要传时长度对不上，每帧报错、画面停住
(THREE.BufferAttribute.prototype as unknown as { onUploadCallback: () => void }).onUploadCallback = function (this: { __up?: boolean; __upV?: number; version: number }) { this.__up = true; this.__upV = this.version; };
const upToDate = (a: THREE.BufferAttribute) => { const u = a as unknown as { __up?: boolean; __upV?: number }; return !!u.__up && u.__upV === a.version; };
// 显卡掉线（2026-12-07 第二方测出）：手机切后台、内存紧时浏览器会清掉显卡里的东西，再让网页重传。全部出齐以后 JS 那份已经放掉（releaseCpuCopies），
// 传不回去，画面会坏（天空黑、湖没了、建筑不见）。这时提示一句、自动刷新页面。一分钟内已经自动刷新过一次的不再自动刷（免得内存特别紧的手机一直刷），改成点一下刷新
let cpuReleased = false;
const query0 = new URLSearchParams(location.search);
// 手机兜底（12-10 Part VI 第 4 步，phoneStatic.ts）：停掉 3D、放掉显卡，换成静帧加一行字，记住这台手机，下次直接看静帧
let phoneFell = false;
const phoneFallback = (reason: string) => {
  if (phoneFell) return; phoneFell = true;
  rememberStatic(true);
  renderer.setAnimationLoop(null);
  for (const id of ['tabs', 'compass', 'hud']) document.getElementById(id)?.remove();
  renderer.domElement.style.display = 'none';
  try { renderer.dispose(); renderer.forceContextLoss(); } catch { /* 放不掉也换成静帧 */ }
  showStatic(reason);
  console.log('[手机兜底]', reason);
};
(window as unknown as { __phoneFallback: (r: string) => void }).__phoneFallback = phoneFallback; // 测试用
// 退回静帧以后生成也停下（GPT 12-13 反馈 P0：原来只停了画面、放了显卡，后台还在接着生成景点，最吃力的手机白白耗电发热）。
// 生成流程每走一步前（loadingPaint、streamSlice、runOne）看一眼，退回了就等这个永远不完的 Promise，停在原处，不再往下走
const HALT = new Promise<never>(() => { /* 永远不完 */ });
renderer.domElement.addEventListener('webglcontextlost', () => {
  if (phoneFell) return;
  // 12-11 第三方查出：加载途中掉线原来交给 three.js 自己恢复，可那时已经有东西放掉、缩过（照片、画布、几何），恢复出来树没叶子、地面发暗。
  // 掉两次或浏览器不给恢复，一直白屏。改成和出齐以后一样：提示、自动刷新，手机一分钟里掉两次退回静帧。?ctxrestore 回到原来（对照）
  if (!cpuReleased && query0.has('ctxrestore')) return;
  let last = 0;
  try { last = Number(sessionStorage.getItem('xihuCtxReload') || 0); } catch { /* 存不了就当没刷过 */ }
  const auto = Date.now() - last > 60000;
  if (!auto && MOBILE) { phoneFallback(`这台${DEV_NAME}显卡内存不够，3D 停下了，先看静帧。`); return; } // 手机、平板一分钟里掉线两次：退回静帧
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: '60', color: '#f2efe6', font: '20px/1.5 system-ui, sans-serif', letterSpacing: '.08em', textAlign: 'center', textShadow: '0 1px 2px rgba(0,0,0,.6), 0 0 14px rgba(0,0,0,.45)', cursor: 'pointer' });
  el.textContent = auto ? '画面需要重新加载……' : '画面需要重新加载，点这里刷新';
  el.addEventListener('click', () => location.reload());
  document.body.appendChild(el);
  if (auto) { try { sessionStorage.setItem('xihuCtxReload', String(Date.now())); } catch { /* 同上 */ } setTimeout(() => location.reload(), 800); }
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = Number(new URLSearchParams(location.search).get('exposure') ?? 0.42);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // 原来写 PCFSoftShadowMap：three r187 已去掉，第一次画阴影时自己改成 PCFShadowMap（控制台有警告）。直接写 PCF，画面一样；提前编着色器要按画的时候的类型编（2026-12-08 Part XI 第 2 项）
document.body.appendChild(renderer.domElement);

// 太阳：按日期时刻算（默认 1915 年春天上午 10 点）。?t=1915-04-15T10:00（东八区）改时刻
// 调试用：?sun=高度角,方位角,云量（直接指定，优先于 ?t）  ?sky=浑浊度,瑞利,米氏
const query = new URLSearchParams(location.search);
installSharedTextures(!query.has('noshare')); // 同一张照片只传一次显卡（12-09 手机第 2 步 C）
const atmoOpts = { ...DEFAULT_ATMOSPHERE };
const timeStr = query.get('t') ?? DEFAULT_TIME;
const sunAt = sunPosition(parseLocalTime(timeStr) ?? parseLocalTime(DEFAULT_TIME)!);
atmoOpts.elevation = sunAt.elevation;
atmoOpts.azimuth = sunAt.azimuth;
{
  const [d, hm] = (parseLocalTime(timeStr) ? timeStr : DEFAULT_TIME).split('T');
  const [y, mo, dd] = d.split('-').map(Number);
  const el = document.getElementById('hud-time');
  if (el) el.textContent = `${y} 年 ${mo} 月 ${dd} 日 ${hm}（太阳高 ${sunAt.elevation.toFixed(0)}°，方位 ${sunAt.azimuth.toFixed(0)}°）`;
}
const sunArg = query.get('sun')?.split(',').map(Number);
if (sunArg && sunArg.every(Number.isFinite)) {
  [atmoOpts.elevation, atmoOpts.azimuth] = sunArg;
  const el = document.getElementById('hud-time');
  if (el) el.textContent = `太阳高 ${sunArg[0]}°，方位 ${sunArg[1]}°（调试）`;
  if (sunArg.length > 2) atmoOpts.clouds = sunArg[2];
}

const skyArg = query.get('sky')?.split(',').map(Number);
if (skyArg && skyArg.length === 3 && skyArg.every(Number.isFinite)) {
  [atmoOpts.turbidity, atmoOpts.rayleigh, atmoOpts.mie] = skyArg;
}
if (query.get('clouds')) atmoOpts.clouds = Number(query.get('clouds'));
if (query.get('skygain')) atmoOpts.skyGain = Number(query.get('skygain'));

// 天空（2026-12-05 晚，用户："白云保持不变，天空颜色改回第一版本，然后水倒映颜色也改成第一版……把你现在天空一片蓝水面也是一片蓝的称为第三版，我们回到第一版"）：
// 默认 = 第一版的物理天空（天色、雾、环境光都是原来的）+ 现在的照片积云（物理天空自己那几缕着色器云去掉）；水照第一版原样映出来。
// ?sky=painted 看第三版画的蓝天（git tag water-v3 是第三版连同蓝水的整套）；?sky=old 完全原来的第一版（不加照片云）
if (query.get('sky') === 'painted') atmoOpts.style = 'painted';
else if (query.get('sky') !== 'old') atmoOpts.photoClouds = true;
const scene = new THREE.Scene();
/**
 * 传上显卡之前的处理（2026-12-07 省内存第 4、5 项）：新加进场景、还没传上显卡的——
 * - ?compress：几何体压缩（scene/compressGeometry.ts）。顶点坐标只压合并出来的网格，半边长 ≤ 100 米。
 * - 低档：程序画的贴图（画布）尺寸减半（≥ 256 像素的），同一张画布只缩一次。
 * 只在场景有新东西时走一遍（场景加了东西、合并完、补完一处都会标记），每次画主画面之前做。传上显卡以后不再动。
 */
let preUploadDirty = true;
const preUploadDone = new WeakSet<object>();
const preUploadKeep = new WeakSet<THREE.Object3D>(); // 主地形、镜头限高要读的局部地面等，不压
const preUploadStat = { 压缩个数: 0, 压缩MB: 0, 缩小画布: 0, 缩小MB: 0 };
(window as unknown as { __preUpload: unknown }).__preUpload = preUploadStat;
scene.addEventListener('childadded', () => { preUploadDirty = true; });
const halfCanvas = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/** 这个物件已经合并处理过了吗（顶层物件在合并记录里）。后台补景点时新景点在合并之前就会被画，先压了就和别的合不到一起，所以等合并完再压（build 里接上） */
let preUploadSettled: (o: THREE.Object3D) => boolean = () => true;
/** 现在是不是低档（12-11 第 11 节第 6 条）：开场判成高档、加载途中自动降到低档的电脑，后面补的景点也按低档缩画布。原来只看开场的档位，普通电脑模拟要多占约 0.9 GB */
let lowNow = QUALITY === 'low';
function preUpload() {
  if (!preUploadDirty || (!COMPRESS && !lowNow)) return;
  preUploadDirty = false;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (o as THREE.InstancedMesh).isInstancedMesh || preUploadKeep.has(o)) return;
    const g = m.geometry as THREE.BufferGeometry;
    if (COMPRESS && g && !preUploadDone.has(g) && preUploadSettled(o)) {
      preUploadDone.add(g);
      const p = g.getAttribute('position') as (THREE.BufferAttribute & { __up?: boolean }) | undefined;
      if (p && !p.__up) { const b = compressMesh(m, { maxHalf: 100, positions: m.name.startsWith('合并（') }); if (b) { preUploadStat.压缩个数++; preUploadStat.压缩MB += b / 1048576; } }
    }
    if (lowNow) for (const mat of ([] as THREE.Material[]).concat(m.material ?? [])) {
      if (!mat) continue;
      for (const k in mat) {
        const t = (mat as unknown as Record<string, unknown>)[k] as THREE.Texture | undefined;
        if (!t?.isTexture || preUploadDone.has(t.source)) continue;
        // 平板（12-16）：照片贴图（1024 见方的地面、墙面照片，约 15 张 80 MB 显存）也画到一半大的画布上再传
        if (SAVE_GPU && (t.image instanceof HTMLImageElement || (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap)) && t.image.width >= 1024 && (renderer.properties.get(t) as { __version?: number }).__version === undefined) {
          preUploadDone.add(t.source);
          const im = t.image as HTMLImageElement | ImageBitmap, h = document.createElement('canvas'); h.width = im.width >> 1; h.height = im.height >> 1;
          h.getContext('2d')!.drawImage(im, 0, 0, h.width, h.height); t.image = h; t.needsUpdate = true; preUploadStat.缩小画布++;
          continue;
        }
        if (!(t.image instanceof HTMLCanvasElement)) continue;
        preUploadDone.add(t.source);
        const cv = t.image as HTMLCanvasElement;
        if ((renderer.properties.get(t) as { __version?: number }).__version !== undefined || cv.width < 256 || cv.height < 256) continue;
        let h = halfCanvas.get(cv);
        if (!h) { h = document.createElement('canvas'); const sh = SAVE_GPU ? 2 : 1; h.width = Math.max(64, cv.width >> sh); h.height = Math.max(64, cv.height >> sh); // 平板减到四分之一（12-16）
          h.getContext('2d')!.drawImage(cv, 0, 0, h.width, h.height); halfCanvas.set(cv, h); preUploadStat.缩小画布++; preUploadStat.缩小MB += (cv.width * cv.height * 3) / 4 / 1048576; }
        t.image = h; t.needsUpdate = true;
      }
    }
  });
}
// ?aniso=4（2026-12-10 手机第 2 步，Part V 7.6 第 2 条，先截图对比、用户看过再定要不要给手机用）：所有贴图的各向异性统一成这个值。
// 同一张照片各处设的不一样（16、8、4、1），three.js 只有设置一样才共用一份显卡贴图；统一以后同一张照片只传一份。
// 在贴图类上把这一项定死（各处代码怎么设都读到这个值），建出来就是它，不用事后改、不重传。默认不加，画面不变
// 12-10 用户看过对比图：手机精简版（?lite）默认用 4（省 32 MB，原来设成 1 的几处反而更清楚）。?aniso=0 关掉，电脑版照旧不加
{ const sp = new URLSearchParams(location.search), A = +(sp.get('aniso') ?? ((sp.has('lite') || !!(window as unknown as { __xihuLite?: boolean }).__xihuLite) && !sp.has('nostream') ? 4 : 0)); if (A > 0) Object.defineProperty(THREE.Texture.prototype, 'anisotropy', { get: () => A, set: () => {}, configurable: true }); }
{ const r0 = renderer.render.bind(renderer); renderer.render = (sc, cam) => { if (sc === scene) preUpload(); r0(sc, cam); }; }
const atmo = createAtmosphere(renderer, scene, atmoOpts);
// 调试：?linear&exp=0.1 换成线性色调映射，按线性值测亮度；?env=天光强度 ?sunI=直射光强度；?shadowtest 在 ?cam 目标处放红方块和白板看影子
if (query.has('linear')) { renderer.toneMapping = THREE.LinearToneMapping; renderer.toneMappingExposure = Number(query.get('exp') ?? 0.1); }
if (query.get('env')) scene.environmentIntensity = Number(query.get('env'));
scene.fog = new THREE.FogExp2(atmo.fogColor, query.get('fog') ? Number(query.get('fog')) : FOG_DENSITY);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 60000);
const controls = new OrbitControls(camera, renderer.domElement);

// 级联阴影：近处的桥和塔要清楚的阴影，远处的山也要有影子
const csm = new CSM({
  camera,
  parent: scene,
  cascades: 4,
  maxFar: 6000,
  shadowMapSize: SAVE_GPU ? 512 : QUALITY === 'low' ? 1024 : 2048, // 低档阴影图减半（省内存第 5 项）。平板、iPhone 再减半（12-16，SAVE_GPU）
  lightDirection: atmo.sunDir.clone().negate(),
  // 直射光和天光按薄雾晴天配：水平面上影子里约为阳光下的 1/3（2026-12-01 实测：直射 13 → 0.30，天光 0.11 → 0.18）
  lightIntensity: query.get('sunI') ? Number(query.get('sunI')) : 10.5, // 2026-12-01 13 → 10.5 → 7.5 → 10.5：7.5 加天空侧补光把地面、泥土路冲白（用户：整个屏幕好亮），回到 10.5
  lightMargin: 600,
  lightFar: 8000,
  shadowBias: -0.0002,
});
csm.fade = true;
// 地面反光：阳光照亮的地面和水面往上反的光。只从下半球来（天空那一半由环境贴图负责），
// 让背光的墙面、桥洞、檐下不至于死黑。强度按地面反照率约 0.2 估 [推测]（2026-12-01）
const bounce = new THREE.HemisphereLight(new THREE.Color(0xb4bcc4).multiplyScalar(query.get('skyfill') ? Number(query.get('skyfill')) : 0), 0x9a967f, query.get('bounce') ? Number(query.get('bounce')) : 14); // 晴天天光加强后地面反光 40 → 14（否则背光面比向阳面还亮） // 只留地面反光一侧（照竖直面和朝下的面）；天空侧补光会照亮所有朝上的面、把地面冲白，去掉（2026-12-01）。实测：泥土路 178（同调光前）、桥背光墙 107 // 2026-12-01 从 6 逐步提到 24：背光的竖直墙面主要靠它（用户多次说背光面太黑）
scene.add(bounce);
for (const l of csm.lights) l.color.set(0xfff1dc);
// 杭州城院落的墙和屋面在 HOUSE_LAYER：主相机看得见；只有最近一层级联阴影画它们的影子（12-03 实测：两层 37 帧、一层 59 帧）（远处一两公里外的房子影子看不清，两万个院落全画影子帧率掉一半）
camera.layers.enable(HOUSE_LAYER);
csm.lights.forEach((l, i) => { if (i < (query.get('houseShadowCascades') ? Number(query.get('houseShadowCascades')) : 1)) l.shadow.camera.layers.enable(HOUSE_LAYER); });
// 中档、低档减阴影和倒影（2026-12-08 Part IX，scene/perfTier.ts）：A 远处阴影不画城和小东西，B 远处阴影隔帧，C 少几层阴影，D 湖面倒影不画城，E 倒影隔帧。高档不动
const perf = createPerfTier({ csm, camera, query });
perf.apply(fxWithQuery(TIER_FX[QUALITY], query));
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.minDistance = 5;
controls.maxDistance = 8000;

// 加载分段计时（2026-12-03 讨论加载慢）：从页面开始导航算起（performance.now），每段结束时记一笔，第一帧画完打印并挂到 window.__timing
const timing: [string, number][] = [['脚本开始执行', Math.round(performance.now())]];
/** 城里的河那面镜子只画这个图层（城里的东西 + 天空） */
const CITY_REFLECT = 4;
/** 万工池倒影图层：池子比湖面高约 5 米，借西湖倒影图会在岸边取错，单独一面镜子只画这个图层（2026-12-03） */
const JC_REFLECT = 5;
/** 冷泉溪倒影图层：溪水面在 49.6 米，单独一面镜子只画这个图层（2026-12-04 灵隐寺地基） */
const LY_REFLECT = 6;
const LZ_REFLECT = 7; /* 刘庄月华池（比湖面高 1.2 米）单独一面镜子的图层 */
const TZ_REFLECT = 8; /* 三天竺门前溪、池单独一面镜子的图层（2026-12-05） */
const LY_GRASS = 40000; /* 灵隐寺周边草丛株数（设计页同密度；?lygrass=N 调试对照） */
/** 城里能站人的面（路面、河水面）有多高：相机限高用，杭州城建好以后换成 city.userData.surfaceAt */
let citySurfaceAt: (x: number, z: number) => number = () => -Infinity;
let afterMark = () => {}; // 记一笔以后要做的（后台补完一个景点：画两帧让它出来，见 idle.kick）
const tmark = (label: string) => { timing.push([label, Math.round(performance.now())]); afterMark(); };
/** 加载提示（index.html 的 #loading-msg：标题、进度条、当前步骤）：给文字就换步骤那一行，frac（0–1）给了就推进度条，null 就淡出 */
function loadingMsg(text: string | null, frac?: number) {
  const el = document.getElementById('loading-msg');
  if (!el) return;
  if (text === null) { loadingFrac(1); el.classList.add('gone'); setTimeout(() => el.remove(), 700); document.body.classList.remove('loading'); (window as unknown as { __hudTipShow?: () => void }).__hudTipShow?.(); return; } // 手机上加载时藏起来的操作提示，加载完再出来 12 秒
  const st = el.querySelector('.s');
  if (st) st.textContent = text; else el.textContent = '西湖 4D · ' + text;
  if (frac !== undefined) loadingFrac(frac);
}
/** 换一行加载提示并让浏览器画出来再往下算（12-10 S20 试用：开头一口气算十几秒，字和进度条一直不动，像卡住了）。只在第一帧以前用，多花一帧（十几毫秒） */
// 最多等 0.1 秒：标签页在后台时浏览器不画（requestAnimationFrame 不来），不能一直停在这里
const loadingPaint = (text: string, frac?: number): Promise<void> => { if (phoneFell) return HALT; loadingMsg(text, frac); return new Promise<void>((r) => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(go, 0)); setTimeout(go, 100); }); };
/** 只推进度条（只往前走，不往回退） */
let loadingAt = 0;
function loadingFrac(frac: number) {
  if (frac <= loadingAt) return;
  loadingAt = frac;
  const bar = document.querySelector('#loading-msg .bar i') as HTMLElement | null;
  if (bar) bar.style.width = `${Math.round(Math.min(1, frac) * 100)}%`;
}
/** 开场照片淡出完、拿掉以后调（开场镜头绕断桥摆一次从这里开始，12-11） */
let onLoadingGone: (() => void) | null = null;
/** 西湖第一帧画出来后，静帧淡出 */
function loadingDone(straight = false) {
  const el = document.getElementById('loading');
  if (!el) return;
  // straight：开场视频已经垫在下面、接着照片的往后拉（12-16 试验），照片直接淡出
  if (straight) { el.classList.add('gone'); setTimeout(() => { el.remove(); onLoadingGone?.(); }, 900); return; }
  // 静帧还没拉远到原样（3D 比 10 秒早好，电脑上常见）：停在当前大小，半秒退完再淡出，不在半路切（切过去画面会跳）（12-11）
  const img = el.querySelector('img');
  const m = img ? getComputedStyle(img).transform : 'none';
  const sc = m.startsWith('matrix(') ? parseFloat(m.slice(7)) : 1;
  if (img && sc > 1.001) {
    img.style.transform = m; img.style.animation = 'none';
    void img.offsetWidth; // 先定住当前大小，下面的过渡才从这里开始
    img.style.transition = 'transform .5s ease-out'; img.style.transform = 'none';
    setTimeout(() => { el.classList.add('gone'); setTimeout(() => { el.remove(); onLoadingGone?.(); }, 900); }, 500);
    return;
  }
  el.classList.add('gone');
  setTimeout(() => { el.remove(); onLoadingGone?.(); }, 900);
}
async function build() {
  (window as unknown as { __xihuReady: boolean }).__xihuReady = false; // 全部生成完（含后加载的杭州城）才置 true；自查、截图脚本等它
  // 太湖石交给后台线程先算（12-03 加载优化：主线程现场算 6 块要 2 秒），和下面的下载、生成同时进行。
  // 12-04 加载第二轮：清单按生成顺序排，每个景点生成前只等自己的那几块（await prebuildTaihu(自己的清单)），后台边算、主线程边生成别的。
  // 新景点用到 createTaihuStone 的（高度、种子）必须加进这里，开发模式没算好直接报错（踩坑 P05）
  const santanRocks: [number, number][] = [[santan.rock.height, 11]];
  let taihuList: [number, number][] = [];
  const rockWalk = (o: unknown): void => {
    if (Array.isArray(o)) { o.forEach(rockWalk); return; }
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      const r = v as { height?: unknown; seed?: unknown };
      if (k === 'rock' && r && typeof r.height === 'number' && typeof r.seed === 'number') taihuList.push([r.height, r.seed]);
      if (k === 'rocks' && Array.isArray(v)) for (const q of v as { height?: unknown; seed?: unknown }[]) if (typeof q.height === 'number' && typeof q.seed === 'number') taihuList.push([q.height, q.seed]);
      rockWalk(v);
    }
  };
  rockWalk(huagangData); const huagangRocks = taihuList; taihuList = [];
  rockWalk(liulangData); const liulangRocks = taihuList; // 柳浪闻莺御碑亭边的湖石（12-03）
  const jiangRocks = (jiangData as unknown as JiangData).rocks.map(([, , h, s]) => [h, s] as [number, number]);
  const guoRocks = guozhuangRocks(guozhuangData as unknown as GuoData & { pools: { name: string; rect: number[] }[] }).map((r) => [r.h, r.seed] as [number, number]);
  const yuRocks = yulouRocks(yulouData);
  const wlRocks = wenlangeRocks(wenlanData as unknown as WenlanData);
  { // ?stream 时张公祠在核心里（断桥碑亭），它的太湖石排到三潭后面先算，不然核心要干等后台把前面八处的石头算完（2026-12-07 实测多等 1.4 秒）。石头形状只由 (高, 种子) 定，先后不影响结果
    const zgR = ZG_TAIHU.map(([, , h, sd]) => [h, sd] as [number, number]);
    const streamOrder = !query.has('nostream') && !query.has('demo') && !query.has('nostage');
    prebuildTaihu(streamOrder
      ? [...santanRocks, ...zgR, ...huagangRocks, ...jiangRocks, ...liulangRocks, ...guoRocks, ...yuRocks, ...wlRocks, ...BAOPU_ROCKS, ...LJ_ROCKS, ...huxueyanRocks()]
      : [...santanRocks, ...huagangRocks, ...jiangRocks, ...liulangRocks, ...guoRocks, ...yuRocks, ...wlRocks, ...BAOPU_ROCKS, ...LJ_ROCKS, ...zgR, ...huxueyanRocks()]);
  }
  setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());
  // 后面要用的贴图、数据一开始就同时发出请求（12-03 加载优化：原来一批下完再下一批，石径贴图还在生成断桥以后才开始下），下面照原来的顺序 await
  const preStone = Promise.all([
    loadTiled('textures/stone/wall.jpg', 3),
    loadTiled('textures/stone/wall_nor.jpg', 3, false),
    loadTiled('textures/stone/deck.jpg', 2.5),
    loadTiled('textures/stone/deck_nor.jpg', 2.5, false),
  ]);
  const preTerrain = fetchTerrainData(BASE);
  prewarmCalcWorker(); // 北山颜色图、三潭岛面距离场的 Worker 趁等下载先起好（主线程忙起来以后起要白等，12-08）
  const preGeo: Promise<Geo> = fetch(`${BASE}data/geo.json?v=${__DATA_VERSION__}`).then((r) => r.json());
  // 杭州城布局记录（2026-12-08 Part VI 第 9 节，landmarks/cityTape.ts）：几十 KB，先发请求，到杭州城时再看能不能用。开发服务器上（程序随时在改）不用，除非 ?cityplan=replay
  const preCityPlan: Promise<TapeFile | null> = query.get('cityplan') === 'off' || query.get('cityplan') === 'record' || (import.meta.env.DEV && query.get('cityplan') !== 'replay') ? Promise.resolve(null) : fetch(`${BASE}data/city-plan.json?v=${__DATA_VERSION__}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // 做旧墙清单也录在布局记录里：一拿到就让后台线程照单先画（12-09 第 2 步 A，?noagedw 关掉对照）
  if (!query.has('noagedw')) preCityPlan.then((p) => { if (p?.aged) prewarmAgedWalls(p.aged); });
  const preNormals = new THREE.TextureLoader().loadAsync(`${BASE}textures/waternormals.jpg`);
  const prePath = Promise.all([loadTiled('textures/ground/path.jpg', 1), loadTiled('textures/ground/path_nor.jpg', 1, false), loadTiled('textures/ground/path_worn.jpg', 1)]);
  const [grass, forest, rock, mud, revetment, revetmentNormal] = await Promise.all([
    loadTiled('textures/ground/grass.jpg', 1),
    loadTiled('textures/ground/forest.jpg', 1),
    loadTiled('textures/ground/rock.jpg', 1),
    loadTiled('textures/ground/mud.jpg', 1),
    loadTiled('textures/ground/revetment.jpg', 2.5),
    loadTiled('textures/ground/revetment_nor.jpg', 2.5, false),
  ]);
  const [wallTex, wallNor, deckTex, deckNor] = await preStone;
  const stoneStd = { roughness: 0.92, metalness: 0 };
  // 贴图反照率偏低（2026-12-01 实测：stone/wall.jpg 平均线性反照率只有 0.09，deck.jpg 0.23）。
  // 真实石头 0.2–0.35，背光面会塌成黑色，所以材质颜色按线性值乘回来：颜色 = 目标反照率 / 贴图反照率
  const lin = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
  const WALL_ALBEDO = 0.092, DECK_ALBEDO = 0.231;
  const bridgeMats = {
    // 侧墙：条石，风化发暗，带点青苔色
    // 断桥、锦带桥、苏堤六桥：风化发暗的条石。2026-12-01 用户：白堤两座桥太白，按老照片调暗
    // （老照片里条石中灰偏暗，和树干差不多）——墙 0.2 → 0.12、拱石 0.24 → 0.14、桥面 0.25 → 0.15
    // 第二次（用户：向阳面还是很白）：实测锦带桥向阳侧墙 168、阳光下草地 179，几乎一样亮；老照片里向阳条石明显比周围暗。
    // 再降到墙 0.075、拱石 0.085、桥面 0.095；第三次（背光太黑）整体反差降一档后回提到墙 0.09、拱石 0.1、桥面 0.11
    wall: new THREE.MeshStandardMaterial({ ...stoneStd, map: wallTex, normalMap: wallNor, color: lin(0.09 / WALL_ALBEDO, 0.09 / WALL_ALBEDO, 0.084 / WALL_ALBEDO) }),
    deck: new THREE.MeshStandardMaterial({ ...stoneStd, map: deckTex, normalMap: deckNor, color: lin(0.11 / DECK_ALBEDO, 0.108 / DECK_ALBEDO, 0.102 / DECK_ALBEDO) }),
    ring: new THREE.MeshStandardMaterial({ ...stoneStd, map: wallTex, normalMap: wallNor, color: lin(0.1 / WALL_ALBEDO, 0.098 / WALL_ALBEDO, 0.093 / WALL_ALBEDO) }),
    vine: createLeafMaterial('#7f8d5c'), // 2026-12-01 调浅：背光面上一颗颗黑点
  };
  const [geo, terrain]: [Geo, Awaited<ReturnType<typeof loadTerrain>>] = await Promise.all([
    preGeo,
    loadTerrain(BASE, { grass, forest, rock, mud }, preTerrain),
  ]);
  scene.add(terrain.mesh); preUploadKeep.add(terrain.mesh); // 主地形以后各景点还要改它的顶点、法线，不压
  // 远山粗画（12-04）：近山范围（同 vegetation.ts 近山的框）以外的山只着色，不种逐棵的树和灌木
  { const t0 = performance.now(), n = paintFarHills(terrain.mesh, terrain.meta, { x0: -2800, x1: 2000, z0: -2000, z1: 2800 }); console.log('[远山粗画] 顶点', n, Math.round(performance.now() - t0), 'ms'); }
  scene.add(createOuterGround(terrain.meta, new THREE.Color('#7d8669')));
  terrain.mesh.receiveShadow = true;
  terrain.mesh.castShadow = true;

  // 湖面只铺在湖的外接矩形里，岸上被地形盖住
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const ring of geo.lake.outer) for (const [x, z] of ring) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  const normals = await preNormals;
  const water = createWater({
    width: maxX - minX + 400, depth: maxZ - minZ + 400,
    normals, sunDir: atmo.sunDir, waterColor: WATER,
  });
  water.mesh.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  scene.add(water.mesh);
  setReflectionSky(atmo.sky.material as THREE.ShaderMaterial); // 倒影里不画太阳圆盘（12-03，水面硬边白点）

  tmark('贴图、地形、湖面下载完');
  await loadingPaint('正在生成 断桥、白堤、苏堤……', 0.08);
  // 断桥（参数取自 data/features/duanqiao.json，全部 [推测]）
  const st = duanqiao.states[0].params;
  const params: ArchBridgeParams = {
    span: st.span, crownHeight: st.crownHeight, length: st.length, deckWidth: st.deckWidth,
    steps: st.eastSteps, gateRemnants: st.gateRemnants, vines: 1,
  };
  const bridge = createArchBridge(params, bridgeMats, 3);
  bridge.position.set(duanqiao.placement.x, 0, duanqiao.placement.z);
  bridge.rotation.y = headingToRotationY(duanqiao.placement.heading);
  scene.add(bridge);
  const bt = duanqiao.children[0];
  /** 以 (x, z) 为中心、半径 r 的一圈地面高度范围 */
  const groundRange = (x: number, z: number, r: number) => {
    let min = Infinity, max = -Infinity;
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      for (const f of [0, 0.5, 1]) {
        const h = terrain.heightAt(x + Math.cos(a) * r * f, z + Math.sin(a) * r * f);
        min = Math.min(min, h);
        max = Math.max(max, h);
      }
    }
    return { min, max };
  };
  const pavPos = new THREE.Vector3();
  let pav: THREE.Object3D | null = null;
  {
    // 碑亭：位置取数据（按用户提供的老照片，东桥脚旁的岸边，[推测]）
    const px = bt.placement.x, pz = bt.placement.z;
    const ground = Math.max(groundRange(px, pz, 4).max, 0.3);
    // 台基、石柱、碑用条石贴图（方块每个面的 UV 是 0–1，贴图按 1.5 米一块缩放）
    const pStone = wallTex.clone(); pStone.repeat.set(1.5, 1.5);
    pav = createStelePavilion(bt.states[0].params as PavilionParams, -1.5, ground, { stone: pStone });
    pav.position.set(px, 0, pz);
    pav.rotation.y = bridge.rotation.y;
    scene.add(pav);
    pavPos.set(px, ground, pz);
  }

  // 锦带桥：同一个拱桥生成器，参数取自 data/features/jindaiqiao.json（全部 [推测]）；位置取 OSM
  const jd = geo.bridges.jindaiqiao;
  const jp = jindaiqiao.states[0].params;
  const jdb = createArchBridge({
    span: jp.span, crownHeight: jp.crownHeight, length: jp.length, deckWidth: jp.deckWidth,
    steps: jp.steps, riser: jp.riser, tread: jp.tread, curb: jp.curb, vines: 0.4,
  }, bridgeMats, 5);
  jdb.position.set(jd.x, 0, jd.z);
  jdb.rotation.y = headingToRotationY(jd.heading);
  scene.add(jdb);

  // 西泠桥：孤山西头到北山路，平滑弧形桥面 + 栏板望柱 + “西泠橋”石匾（data/features/xilingqiao.json，尺寸 [推测]）
  const xp = xilingqiao.states[0].params;
  // 老照片里西泠桥的石头是浅灰色，比断桥亮；材质单独一套
  const xlMats = {
    ...bridgeMats,
    wall: bridgeMats.wall.clone(),
    deck: bridgeMats.deck.clone(),
    ring: bridgeMats.ring.clone(),
  };
  // 浅灰花岗石：墙 0.32、拱石 0.35、桥面 0.3
  xlMats.wall.color.copy(lin(0.32 / WALL_ALBEDO, 0.32 / WALL_ALBEDO, 0.30 / WALL_ALBEDO));
  xlMats.ring.color.copy(lin(0.35 / WALL_ALBEDO, 0.345 / WALL_ALBEDO, 0.33 / WALL_ALBEDO));
  xlMats.deck.color.copy(lin(0.3 / DECK_ALBEDO, 0.295 / DECK_ALBEDO, 0.285 / DECK_ALBEDO));
  const xlb = createArchBridge({ ...xp, profile: 'arc' as const }, xlMats, 9);
  xlb.position.set(xilingqiao.placement.x, 0, xilingqiao.placement.z);
  xlb.rotation.y = headingToRotationY(xilingqiao.placement.heading);
  scene.add(xlb);
  {
    // 西泠桥两头的石板路：从桥面末端顺着地形铺 6 米落地（2026-12-01，用户：桥不要突兀地结束）
    const hx = THREE.MathUtils.degToRad(xilingqiao.placement.heading);
    const ax = new THREE.Vector2(Math.sin(hx), -Math.cos(hx)), side = new THREE.Vector2(Math.cos(hx), Math.sin(hx));
    const half = xp.length / 2, W = xp.deckWidth;
    const pos: number[] = [], uv: number[] = [];
    for (const sgn of [-1, 1]) {
      const N = 8, M = 4; // 沿桥轴 N 段、横向 M 段：横向也要贴地，中间的地面常常鼓起
      const P = (k: number, m: number) => {
        const s = sgn * (half - 0.3 + (k * 6.3) / N), l = -W / 2 + (m * W) / M;
        const x = xilingqiao.placement.x + ax.x * s + side.x * l, z = xilingqiao.placement.z + ax.y * s + side.y * l;
        const ground = Math.max(terrain.heightAt(x, z) + 0.15, 0.9);
        return [x, k === 0 ? Math.max(xp.footHeight + 0.02, ground) : ground, z, l, s];
      };
      for (let k = 0; k < N; k++) {
        for (let m = 0; m < M; m++) {
          const q = [P(k, m), P(k, m + 1), P(k + 1, m + 1), P(k + 1, m)];
          const order = sgn > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; // 法线朝上
          for (const t of order) { pos.push(q[t][0], q[t][1], q[t][2]); uv.push(q[t][3] / 2.5, q[t][4] / 2.5); }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const apron = new THREE.Mesh(g, xlMats.deck);
    apron.receiveShadow = true;
    scene.add(apron);
  }

  // 苏小小墓（慕才亭）：西泠桥西北桥头，六角亭罩着圆墓（data/features/suxiaoxiaomu.json，尺寸 [推测]）
  const sx = suxiaoxiaomu.placement;
  // 台基：台面取亭子一圈地面的最高处，台基底取最低处再往下，斜坡上不陷进地里、也不悬空
  const sxR = groundRange(sx.x, sx.z, 4);
  const sxGround = Math.max(sxR.max, 0.5);
  const tomb = createStelePavilion(suxiaoxiaomu.states[0].params as PavilionParams, Math.min(sxR.min, 0) - 0.8, sxGround, { stone: wallTex });
  tomb.position.set(sx.x, 0, sx.z);
  tomb.rotation.y = xlb.rotation.y;
  scene.add(tomb);
  {
    // 墓旁的大柳树（三张老照片里都有），放在墓的湖边一侧 [推测]
    const { trunk, leaves } = buildTree({ ...SHAPES.big, height: 13, crownRadius: 5 }, 77);
    const tree = new THREE.Group();
    if (trunk) tree.add(new THREE.Mesh(trunk, barkMaterial()));
    const lm = new THREE.Mesh(leaves, leafMaterial());
    tree.add(lm);
    tree.position.set(sx.x - 7, sxGround - 0.2, sx.z + 4);
    tree.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(tree);
  }

  // 白堤：1915 年的窄堤，桥的位置留空
  const along = (pt: { x: number; z: number }) => {
    let s = 0, best = Infinity, at = 0;
    for (let i = 0; i < geo.baidi.length - 1; i++) {
      const [ax, az] = geo.baidi[i], [bx, bz] = geo.baidi[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const t = THREE.MathUtils.clamp(((pt.x - ax) * (bx - ax) + (pt.z - az) * (bz - az)) / (len * len), 0, 1);
      const d = Math.hypot(ax + t * (bx - ax) - pt.x, az + t * (bz - az) - pt.z);
      if (d < best) { best = d; at = s + t * len; }
      s += len;
    }
    return at;
  };
  const sDq = along(duanqiao.placement), sJd = along(jd);
  const gapHalf = (b: { span: number; length: number }) => Math.max(b.span / 2 + 0.3, b.length * 0.28);
  // 石径用桥面的条石贴图，按原尺度铺（一块约 0.6 米），接缝看得见；白堤、苏堤共用
  const cwTex = {
    grass,
    dirt: (await prePath)[0],
    dirtNormal: (await prePath)[1],
    worn: (await prePath)[2],
    revetment, revetmentNormal, slab: deckTex,
  };
  scene.add(createCauseway({
    tex: cwTex,
    // 西端多铺 8 米伸进孤山陆地，堤面和孤山地面接上不留缝
    line: (() => {
      const b = geo.baidi, n = b.length;
      const [ax, az] = b[n - 2], [ex, ez] = b[n - 1];
      const L = Math.hypot(ex - ax, ez - az);
      return [...b, [ex + ((ex - ax) / L) * 8, ez + ((ez - az) / L) * 8]] as [number, number][];
    })(),
    topWidth: 8, bottomWidth: 12, height: 0.8,
    // 堤身一直伸到拱洞边，桥的坡道压在堤面上；只在拱洞处断开
    // 堤身在引坡底下就断开，桥的大半截立在水里（2026-12-01 用户：陆地延伸到桥孔边上，要退后，像西泠桥那样）。
    // 断口半宽 = max(拱跨一半 + 0.3, 桥长 × 0.28)
    gaps: [[sDq - gapHalf(st), sDq + gapHalf(st)], [sJd - gapHalf(jp), sJd + gapHalf(jp)]],
    bridgeHalfWidth: 3.8, // 两座桥都和白堤一样宽（8 米）；进拱洞前护坡收到桥墙里面
    taper: 12,
  }));


  // 白堤外侧草地上的杂草（桥上不长）
  scene.add(createWeeds({
    line: geo.baidi, height: 0.8, halfWidth: 4,
    gaps: [[sDq - st.length / 2, sDq + st.length / 2], [sJd - jp.length / 2, sJd + jp.length / 2]],
  }));

  // ---- 苏堤（1915）：窄土堤 + 六座单孔高拱桥 + “苏堤春晓”碑亭（data/features/sudi.json，考据 docs/research/苏堤.md）
  const sdp = sudiData.states[0].params;
  const sudiLine = geo.sudi;
  const sudiAt = (pt: { x: number; z: number }) => {
    let acc = 0, best = Infinity, at = 0;
    for (let i = 0; i < sudiLine.length - 1; i++) {
      const [ax, az] = sudiLine[i], [bx, bz] = sudiLine[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const t = THREE.MathUtils.clamp(((pt.x - ax) * (bx - ax) + (pt.z - az) * (bz - az)) / (len * len), 0, 1);
      const d = Math.hypot(ax + t * (bx - ax) - pt.x, az + t * (bz - az) - pt.z);
      if (d < best) { best = d; at = acc + t * len; }
      acc += len;
    }
    return at;
  };
  const sudiPoint = (s0: number) => {
    let acc = 0;
    for (let i = 0; i < sudiLine.length - 1; i++) {
      const [ax, az] = sudiLine[i], [bx, bz] = sudiLine[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (acc + len >= s0 || i === sudiLine.length - 2) {
        const t = (s0 - acc) / len, dx = (bx - ax) / len, dz = (bz - az) / len;
        return { x: ax + t * (bx - ax), z: az + t * (bz - az), sx: -dz, sz: dx };
      }
      acc += len;
    }
    return { x: sudiLine[0][0], z: sudiLine[0][1], sx: 1, sz: 0 };
  };
  const bp = sdp.bridge as ArchBridgeParams;
  const sudiBridges = new THREE.Group();
  const sudiS0 = geo.sudiBridges.map((b) => sudiAt(b)); // OSM 原来的桥位：随机植被按它算（改了会让全场随机树错位，T03）
  // 个别桥沿堤挪位（sudi.json 的 bridgeShift，米；苏堤中线从南往北排，正数往北）：东浦桥往北 14 米，下桥先走一段苏堤路再拐进金沙堤（2026-12-02 用户）
  const shiftOf = (name: string) => ((sudiData as unknown as { bridgeShift?: Record<string, number> }).bridgeShift?.[name] ?? 0); // 在 sudi.json 最外层（第一次写成读 states[0].params，读到 0，桥一直没动）
  const sudiS = sudiS0.map((s, i) => s + shiftOf(geo.sudiBridges[i].name));
  geo.sudiBridges.forEach((b, i) => { const d = shiftOf(b.name); if (d) { const q = sudiPoint(sudiS[i]); b.x = q.x; b.z = q.z; } });
  /** 挪过位的桥：新桥身范围（自查、清树用） */
  const movedBridges = geo.sudiBridges.filter((b) => shiftOf(b.name)).map((b) => ({ x: b.x, z: b.z, r: bp.length / 2 + 2 }));
  geo.sudiBridges.forEach((b, i) => {
    const br = createArchBridge({ ...bp, profile: 'arc' as const }, bridgeMats, 20 + i);
    br.position.set(b.x, 0, b.z);
    br.rotation.y = headingToRotationY(b.heading);
    br.name = b.name;
    sudiBridges.add(br);
  });
  scene.add(sudiBridges);
  scene.add(createCauseway({
    tex: cwTex,
    // 两头各多铺 8 米伸进岸上
    line: (() => {
      const n = sudiLine.length;
      const ext = (a: number[], b: number[]) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [b[0] + ((b[0] - a[0]) / L) * 8, b[1] + ((b[1] - a[1]) / L) * 8] as [number, number]; };
      return [ext(sudiLine[1], sudiLine[0]), ...sudiLine, ext(sudiLine[n - 2], sudiLine[n - 1])];
    })(),
    topWidth: sdp.causeway.topWidth, bottomWidth: sdp.causeway.bottomWidth, height: sdp.causeway.height,
    gaps: sudiS.map((s) => [s + 8 - gapHalf(bp), s + 8 + gapHalf(bp)] as [number, number]), // 同白堤：引坡下就断开
    bridgeHalfWidth: bp.deckWidth / 2 - 0.2,
    taper: 12,
  }));
  scene.add(createWeeds({
    line: sudiLine, height: sdp.causeway.height, halfWidth: sdp.causeway.topWidth / 2,
    gaps: sudiS.map((s) => [s - bp.length / 2, s + bp.length / 2] as [number, number]),
  }));
  // “苏堤春晓”御碑亭：压堤桥南、堤西侧（西里湖一侧），正面朝水（三张老照片，见 sudi.json）。
  // 2026-12-01 按 1911 二我轩同角度那张重做：构件库"杭州厅堂"单层三开间、单檐歇山有飞檐；房前一条窄陆地、低矮块石驳岸、两棵大树
  const yadiI = geo.sudiBridges.findIndex((b) => b.name === '压堤桥');
  const hp = sdp.stelePavilion;
  const hallAt = sudiPoint(sudiS[yadiI] + hp.alongOffset);
  const hsg = Math.sign(hp.lateral); // 朝外的方向（负 = 西）
  const h0 = sdp.causeway.height;
  const hall = createHall({ width: hp.width, depth: hp.depth, ...(hp.hall as Omit<HallParams, 'width' | 'depth'>) });
  hall.position.set(hallAt.x + hallAt.sx * hp.lateral, h0 + 0.35, hallAt.z + hallAt.sz * hp.lateral);
  hall.rotation.y = Math.atan2(hallAt.sx * hsg, hallAt.sz * hsg); // 正面朝水
  scene.add(hall);
  {
    // 本地坐标：-z 朝外（水）、x 沿堤（往北为正）
    const g = new THREE.Group();
    const half = sdp.causeway.topWidth / 2;
    // 从堤顶平面的边缘接出去，不伸进堤面（伸进去时和堤面只差 3 厘米，叠在一起闪，用户 2026-12-02）
    const inner = half - 0.35, outer = Math.abs(hp.lateral) + hp.depth / 2 + hp.land.front;
    const [a0, a1] = hp.land.along;
    // 陆地：草地顶面 + 四周低矮块石驳岸（侧面到水下）
    const revet = new THREE.MeshStandardMaterial({ map: revetment, normalMap: revetmentNormal, roughness: 0.95, color: new THREE.Color().setRGB(1.75, 1.72, 1.62, THREE.LinearSRGBColorSpace) });
    const side = new THREE.Mesh(new THREE.BoxGeometry(a1 - a0, h0 + 1.15, outer - inner), revet);
    side.position.set((a0 + a1) / 2, (h0 - 0.05 - 1.2) / 2, -(inner + outer) / 2); // 块石顶比草面低 5 厘米，两层不打架
    g.add(side);
    const grassTop = new THREE.Mesh(new THREE.PlaneGeometry(a1 - a0 - 0.6, outer - inner - 0.2),
      new THREE.MeshStandardMaterial({ map: grass, roughness: 1, color: new THREE.Color().setRGB(1.0, 1.4, 0.85, THREE.LinearSRGBColorSpace) }));
    grassTop.rotation.x = -Math.PI / 2;
    grassTop.position.set((a0 + a1) / 2, h0, -(inner + outer) / 2 + 0.1);
    g.add(grassTop);
    // 台明（房子底下的石台基）和门前两级石阶
    const lz = -Math.abs(hp.lateral);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(hp.width + 0.8, 0.35, hp.depth + 0.8), bridgeMats.deck);
    plinth.position.set(0, h0 + 0.175, lz);
    g.add(plinth);
    // 门前两级石阶：台明前沿往外，上一级顶面高 0.23、下一级 0.12（台明顶 0.35）
    const edge = lz - (hp.depth + 0.8) / 2;
    for (const [top, dz] of [[0.23, 0.2], [0.12, 0.6]] as const) {
      const stp = new THREE.Mesh(new THREE.BoxGeometry(2.6, top, 0.4), bridgeMats.deck);
      stp.position.set(0, h0 + top / 2, edge - dz);
      g.add(stp);
    }
    g.position.set(hallAt.x, 0, hallAt.z);
    g.rotation.y = Math.atan2(-hallAt.sx * hsg, -hallAt.sz * hsg);
    g.userData.kind = '临水平台';
    g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
  }
  // 大柳树：每座桥两头各一棵（交替两侧），碑亭旁三棵
  const sudiBig: { x: number; z: number }[] = [];
  sudiS.forEach((s, i) => {
    for (const [k, sg] of [[-1, i % 2 ? 1 : -1], [1, i % 2 ? -1 : 1]] as const) {
      const q = sudiPoint(s + k * (bp.length / 2 + 4));
      sudiBig.push({ x: q.x + q.sx * 3.8 * sg, z: q.z + q.sz * 3.8 * sg });
    }
  });
  // 碑亭房前陆地上的两棵大树（1911 二我轩：一棵在房子左边靠桥一侧，一棵在房子右后），单独放、个头大
  const sudiHallTrees = hp.trees.map((t) => {
    const q = sudiPoint(sudiS[yadiI] + hp.alongOffset + t.k);
    return { x: q.x + q.sx * t.l, z: q.z + q.sz * t.l, scale: t.scale };
  });
  sudiHallTrees.forEach((t, i) => {
    const { trunk, leaves } = buildTree(SHAPES.willow, 140 + i);
    const tree = new THREE.Group();
    if (trunk) tree.add(new THREE.Mesh(trunk, barkMaterial()));
    tree.add(new THREE.Mesh(leaves, leafMaterial()));
    tree.position.set(t.x, h0 - 0.05, t.z);
    tree.scale.setScalar(t.scale);
    tree.rotation.y = i * 2.1;
    tree.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(tree);
  });

  tmark('断桥、白堤、苏堤、桥');
  await loadingPaint('正在生成 湖边的树……', 0.1);
  // 植被
  const gaps: [number, number][] = [[sDq - st.length / 2 + 1, sDq + st.length / 2 - 1], [sJd - jp.length / 2 + 1, sJd + jp.length / 2 - 1]];
  // 随机树按地形高度取舍，改一块地形会让整个随机序列错位、别处的树全换位置（2026-12-02 三潭印月岛中补地时踩到）。
  // 给随机植被用"改地形以前"的高度：data/geo/veg-terrain-before.json 记着改过的格子原来的高度
  const vegHeightAt = (() => {
    const { x0, z0, cell, nx } = terrain.meta;
    const old = new Map<number, number>(vegTerrainBefore.cells.map(([i, j, raw]) => [j * nx + i, Math.fround(raw * terrain.meta.unit)]));
    // 改过的格点先记在一张按格子的表里，四角都没改过（绝大多数）就不用查 Map（12-08 Part VI 第 9 节：原来每次查四遍 Map，占撒树三成，结果不变）
    let kMax = 0; for (const k of old.keys()) kMax = Math.max(kMax, k);
    const has = new Uint8Array(kMax + 2 + nx); for (const k of old.keys()) has[k] = 1;
    const hasK = (k: number) => k >= 0 && k < has.length && has[k] === 1;
    const node = (i: number, j: number) => old.get(j * nx + i) ?? terrain.heightAt(x0 + i * cell, z0 + j * cell);
    return (x: number, z: number) => {
      const fx = (x - x0) / cell, fz = (z - z0) / cell, i = Math.floor(fx), j = Math.floor(fz), k = j * nx + i;
      if (!(hasK(k) || hasK(k + 1) || hasK(k + nx) || hasK(k + nx + 1))) return terrain.heightAt(x, z);
      const u = fx - i, v = fz - j;
      return node(i, j) * (1 - u) * (1 - v) + node(i + 1, j) * u * (1 - v) + node(i, j + 1) * (1 - u) * v + node(i + 1, j + 1) * u * v;
    };
  })();
  // 三潭印月岛面（R2-3）：岛底下地形压到水下，岛面按 OSM 外环、内湖岸线自己做，岸边平顺、驳岸贴边砌到水下（landmarks/santanLand.ts）
  // 岛面的距离场（3 万个格点逐点对岸线硬算，普通电脑模拟要 0.5 秒）交给 Web Worker，和下面撒树同时算，撒完树再接着做岛面（2026-12-08 Part VI 第 9 节）。
  // 材质还在原来这里建（材质先后影响同深度时谁先画），结果逐位相同
  const islandIn = (() => {
    const around = (r: number[][]) => { const xs = r.map((q) => q[0]), zs = r.map((q) => q[1]); return Math.min(...xs) < -630 && Math.max(...xs) > -630 && Math.min(...zs) < 2190 && Math.max(...zs) > 2190 && Math.max(...xs) - Math.min(...xs) < 500; };
    const outer = geo.lake.inner.find((r) => r.length > 20 && around(r))! as [number, number][];
    const pond = geo.lake.outer.find((r) => r.length > 20 && around(r))! as [number, number][];
    const holes = padsGeo.flats.filter((f) => ['三潭印月东西堤下', '三潭印月南北堤下', '三潭印月御碑亭小岛'].includes(f.name)).map((f) => f.ring as [number, number][]);
    const grassMat = new THREE.MeshStandardMaterial({ map: grass, roughness: 1, color: new THREE.Color().setRGB(0.95, 1.3, 0.8, THREE.LinearSRGBColorSpace) });
    // R3-1（照 1910s 九曲桥老照片）：岛面低（离水面 0.47 米），驳岸是浅灰条石（和桥面同一种石），矮，顶上压顶石和桥面一样高
    const wallMat = (bridgeMats.deck as THREE.MeshStandardMaterial).clone();
    wallMat.side = THREE.DoubleSide;
    const gridP = runCalc<IslandFieldGrid>('三潭岛面距离场', { type: 'island', outer, pond, holes, cell: 2 });
    return { o: { outer, pond, holes, top: 0.47, wallTop: 0.52, minArea: 60, grass: grassMat, wall: wallMat }, gridP };
  })();
  const vegGroup = createVegetation({
    heightAt: vegHeightAt, baidi: geo.baidi, gaps,
    duanqiaoWestFoot: sDq + st.length / 2, causewayHeight: 0.8,
    // 西泠桥北头到苏小小墓一带不种树（用户：只在墓边留一棵，那棵单独放）；西泠桥孤山端桥头留空
    clearings: [{ x: -1280, z: 746, r: 34 }, { x: -1236, z: 786, r: 10 }, { x: pinghu.placement.x, z: pinghu.placement.z, r: pinghu.clearing.r },
      // 苏堤春晓房子周围 8 米不种随机的树（桥头大柳、堤边的树伸进屋里，用户 2026-12-02：树叶穿墙）；房前两棵大树单独放
      { x: hall.position.x, z: hall.position.z, r: 8 }],
    sudi: { line: sudiLine, gaps: sudiS0.map((s) => [s - bp.length / 2, s + bp.length / 2] as [number, number]), big: sudiBig, height: sdp.causeway.height }, // 随机植被按原桥位（T03）
  });
  scene.add(vegGroup);
  const islandLand = buildIslandLand(islandIn.o, (await islandIn.gridP) ?? undefined); // Worker 没有或出错时这里现算
  /** 三潭印月一带的地面高：岛面上是岛面高，别处是地形 */
  const islandH = (x: number, z: number) => (islandLand.inside(x, z) ? islandLand.top : terrain.heightAt(x, z));
  tmark('随机植被');
  await loadingPaint('正在给北山上色……', 0.12);
  let hillOverlayP: Promise<void> = Promise.resolve();
  let hillDetGroup: THREE.Object3D | null = null; // 保俶塔周边要让开里面的立体树、岩石
  // 宝石山"着色为主"（2026-12-04 用户审过 design/baoshi.html："可以，就这么画"）：灌丛、草坡、裸岩画在地面颜色图上叠到地形；
  // 立体的只留山脚成团的树、山脊孤松、保俶塔边一丛树、山脊大岩石。原来这一片的随机树、灌木缩成 0（只缩不删，T03）
  {
    const bx = geo.baochuta.x, bz = geo.baochuta.z;
    const hd: HillDetailOpts = beishanOpts(terrain.heightAt, { x: bx, z: bz }); // 北山一整片：宝石山、葛岭、栖霞岭到岳王庙后山（12-04 往西扩）
    const t0 = performance.now();
    // 颜色图逐像素那一圈放到 Web Worker 里算（2026-12-08 第三方意见、Part VI 第 9 节）：粗网格在这里按当时的地形先算好（张公祠等后面还要改地形），
    // 像素在另一个核上和下面的景点同时算，第一帧之前等它（只改着色器的值，不重新编译）。结果逐位相同
    hillOverlayP = hillColorMapAsync(hd).then((tex) => { setTerrainOverlay(terrain.mesh, tex, [hd.box.x0, hd.box.z0, hd.box.x1, hd.box.z1]); tmark('北山颜色图（Worker）算完'); });
    const t1 = performance.now();
    const det = createHillDetail(hd); scene.add(det.group); hillDetGroup = det.group;
    const t2 = performance.now();
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3();
    let hidden = 0;
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
        if (v.x < hd.box.x0 || v.x > hd.box.x1 || v.z < hd.box.z0 || v.z > hd.box.z1) continue;
        if (hillOwns(hd, v.x, v.z)) { o.setMatrixAt(i, zero); ch = true; hidden++; }
      }
      if (ch) o.instanceMatrix.needsUpdate = true;
    });
    console.log('[宝石山] 着色为主', JSON.stringify(det.counts), '清掉原来的随机植被', hidden, '颜色图', Math.round(t1 - t0), 'ms，立体', Math.round(t2 - t1), 'ms，清树', Math.round(performance.now() - t2), 'ms');
  }
  tmark('北山着色');
  // 柳浪闻莺：钱王祠门前到湖岸、祠院里的随机树缩成 0（树按景点数据单独放，12-03）。
  // 不能加进 clearings：clearings 是先从列表里删掉再按序号分变体、取颜色，删一棵会让全场后面的树全换形状和颜色（12-03 踩到，P04）
  {
    const zones = [{ x: 545, z: 1735, r: 95 }];
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let hit = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m); p.setFromMatrixPosition(m);
        if (zones.some((zn) => Math.hypot(p.x - zn.x, p.z - zn.z) < zn.r)) { o.setMatrixAt(i, zero); hit = true; }
      }
      if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
  }
  {
    // 三潭印月：岛上房子、亭子、卍字亭周围的随机树缩成 0。不用 clearings：从列表里删树，后面所有树分到的变体都会错位，别处的树全换样子（踩坑清单 T03）
    const hideAt = [...santan.halls.list.map((h) => ({ x: h.x, z: h.z, r: Math.max(h.width, h.depth) / 2 + 8 })),
      ...santan.pavilions.list.map((p) => ({ x: p.x, z: p.z, r: p.span / 2 + 5 })), { x: santan.wanzi.x, z: santan.wanzi.z, r: 14 },
      // 花港观鱼小园、玉带桥两头（2026-12-02）：同样缩成 0，不删
      { x: -942, z: 2958, r: 42 }, { x: yudaiData.x, z: yudaiData.z, r: 24 }];
    // 点在苏堤中线哪一侧（最近一段的叉积符号）
    const sudiSide = (x: number, z: number) => {
      let best = Infinity, sg = 0;
      for (let i = 1; i < sudiLine.length; i++) {
        const [ax, az] = sudiLine[i - 1], [bx, bz] = sudiLine[i], len = Math.hypot(bx - ax, bz - az);
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
        const d = Math.hypot(ax + t * (bx - ax) - x, az + t * (bz - az) - z);
        if (d < best) { best = d; sg = Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax)); }
      }
      return sg;
    };
    const dxEnd = huagangData.dingxiang.path[0], dxSide = sudiSide(huagangData.dingxiang.path[1][0], huagangData.dingxiang.path[1][1]);
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3();
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4);
        v.setFromMatrixPosition(m4);
        if (hideAt.some((c) => Math.hypot(v.x - c.x, v.z - c.z) < c.r)) o.setMatrixAt(i, zero);
        // 挪过位的苏堤桥（东浦桥）：随机树按原桥位种，新桥身上的树缩成 0
        else if (movedBridges.some((c) => Math.hypot(v.x - c.x, v.z - c.z) < c.r)) o.setMatrixAt(i, zero);
        // 定香桥东头（H2-2）：苏堤上挡住桥口的树；只清桥这一侧（苏堤中线以西），东侧的树留着，树廊不断（H3-1）
        else if (Math.hypot(v.x - dxEnd[0], v.z - dxEnd[1]) < 14 && sudiSide(v.x, v.z) === dxSide) o.setMatrixAt(i, zero);
        // 三潭印月：原来长在格子锯齿地上、现在落在水里的随机树（R2-3）
        else if (v.x > -850 && v.x < -410 && v.z > 1970 && v.z < 2510 && !islandLand.inside(v.x, v.z)) o.setMatrixAt(i, zero);
        // 花港观鱼限高区（H2-4）：地面压低了，随机树（按改前高度种的）跟着落到新地面上，不缩不删
        else if (v.x > -1080 && v.x < -880 && v.z > 2920 && v.z < 3110) {
          const dy = Math.max(terrain.heightAt(v.x, v.z), 0) - Math.max(vegHeightAt(v.x, v.z), 0);
          if (Math.abs(dy) > 0.01) { m4.elements[13] += dy; o.setMatrixAt(i, m4); }
        }
      }
      o.instanceMatrix.needsUpdate = true;
    });
  }
  {
    // 西桥脚往西 6 米、堤北侧的大树。1911 年两张（冬天的）照片里是一棵枯树；场景是春天，改成长叶子的树（2026-12-01）
    const s0 = sDq + st.length / 2 + 6;
    let acc = 0;
    for (let i = 0; i < geo.baidi.length - 1; i++) {
      const [ax, az] = geo.baidi[i], [bx, bz] = geo.baidi[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (acc + len >= s0) {
        const t = (s0 - acc) / len, dx = (bx - ax) / len, dz = (bz - az) / len;
        let sx = -dz, sz = dx;
        if (sz > 0) { sx = -sx; sz = -sz; } // 取偏北的一侧
        const { trunk, leaves } = buildTree({ ...SHAPES.big, height: 11, crownRadius: 4.5 }, 31);
        const tree = new THREE.Group();
        if (trunk) tree.add(new THREE.Mesh(trunk, barkMaterial()));
        tree.add(new THREE.Mesh(leaves, leafMaterial()));
        tree.position.set(ax + t * (bx - ax) + sx * 3, 0.8, az + t * (bz - az) + sz * 3);
        scene.add(tree);
        break;
      }
      acc += len;
    }
  }

  tmark('随机植被清理、白堤大树');
  // ?stream（2026-12-06 性能 Part IV 小步 5，用户选做法 C）：第一帧之前只生成核心部分，其余景点（连同它们改地形、清树）第一帧以后在后台一个个补。用户看过再改成默认
  // 12-07 用户：“把 ?stream 并入到 main”——改成默认。?nostream 走原来的做法（西湖全部生成完才给看，杭州城后补）对照用；?nostage、?demo 一口气生成完
  const STREAM = !query.has('nostream') && !query.has('demo') && !query.has('nostage');
  // 手机精简版（2026-12-09 手机精简 3D 和加载 Part V 第 6 节 A 项）：?lite 只生成西湖和湖边，杭州城和山里、远处的景点不生成。
  // 这些景点的标签照样显示，点了提示“这一处请用电脑看”（第三方建议、用户同意：手机用户知道电脑上还有更多）
  const LITE = STREAM && (query.has('lite') || !!(window as unknown as { __xihuLite?: boolean }).__xihuLite); // 手机由 boot.ts 判，不写进网址
  // 电脑上杭州城等用户去了再生成（12-11 第 7 步，用户选办法 3）：先放一层简化的城（和手机同一层），点城里的标签或镜头进城才生成整座城。
  // ?cityall 回到原来的做法（出齐时城也补完）。录杭州城布局（?cityplan=record）要整座城，也按原来做
  const DEFER_CITY = STREAM && !LITE && !query.has('cityall') && !query.has('cityplan');
  let cityPending = DEFER_CITY; // 城还没生成：出齐时主地形、几个缓存先不放（城生成时要改地形、要用这些）
  // 12-10 S20 试用以后六和塔、钱塘江加回来（几何约 5 MB，塔单加回来旁边是没水的江床）。上山石阶路不加（贴图约 21 MB）
  const LITE_SKIP = new Set(['杭州城', '灵隐寺', '韬光寺', '北高峰', '灵隐到韬光接路', '下天竺', '中天竺', '上天竺', '三天竺', '龙井', '六和塔上山路', '之江大学', '三生石', '昭庆寺', '于谦墓',
    // 12-17 用户：手机上孤山路不画（环孤山石板路连局部地面，手机模拟要 9.7 秒，后台补景点里最慢的一处）。冯小青墓和它同一步，跟着只在电脑上
    '孤山路']);
  // 张公祠也进核心（2026-12-07 第二方测：它补上来时削低北岸、断桥碑亭在开场画面前面往下沉约一米。用户：“只修碑亭”）
  const STREAM_CORE = new Set(['平湖秋月', '等后台太湖石', '三潭印月', '湖心亭、阮公墩', '保俶塔', '保俶塔周边', '雷峰塔、南屏碑亭', '张公祠']);
  // 手机精简版先出湖（12-10 S20 试用，docs/performance/手机平板和加载-2026-12-10.md 第 4 节）：这几处挪到第一帧以后，排在后台补景点的最前面（按原来的先后）。
  // 张公祠（削岸、断桥碑亭落地，开场画面正对着）和等后台太湖石（张公祠要用）照旧在前面。点别的标签插队时，先把这几处补完（它们后面的景点可能读它们的结果）
  const LITE_LATE = new Set(LITE ? ['平湖秋月', '三潭印月', '湖心亭、阮公墩', '保俶塔', '保俶塔周边', '雷峰塔、南屏碑亭'] : []);
  for (const n of LITE_LATE) STREAM_CORE.delete(n);
  const later: { name: string; run: () => Promise<void> }[] = [];
  /** ?stream 后台补景点时，大景点内部分段让一帧（小步 7）。
   *  2026-12-08（Part VI）：让帧的次数跟着设备快慢走。调用方每算 40 毫秒来一次，这里再看一眼：离上次让完帧算的时间还不到上次等那一帧花的时间，就先不停。
   *  快电脑一帧十几毫秒，比 40 毫秒短，照旧每次都停。慢设备（显卡弱、软件画 3D）一帧要几百毫秒到几秒，原来“停的次数 × 每帧时间”被放大成几分钟到几十分钟（Part V 第 6.5 节），
   *  现在等帧的时间最多和算的时间一样长。只改什么时候停，不改算什么，几何指纹不变 */
  // 2026-12-08 Part XI：连续算的时间加上限 SLICE_CAP（?slicecap= 毫秒，平衡表测 0.5 秒、0.2 秒）。原来不封顶，刚放进景点那一帧要编着色器、传几何，
  // 一帧 1–2 秒，下一段就跟着一口气算 1–2 秒
  // 12-10 加载停顿：手机精简版各处切细以后，上限 150 毫秒比 500 好（手机速度模拟：最长停顿 0.6 → 0.5 秒，帧间隔中位 100 → 83 毫秒，总时长不变）
  const SLICE_CAP = query.has('slicecap') ? +query.get('slicecap')! : LITE ? 150 : 500;
  let sliceWait = 0, sliceEnd = 0;
  // 人没在动、这一阵不全速画的时候（12-09 第 2 步），让一下不用等一帧：交出去一个任务的空就够处理鼠标键盘、到点的低频帧，不然每 40 毫秒白等 16 毫秒
  let quietBg = () => false;
  const mc = new MessageChannel(), mcQ: (() => void)[] = [];
  mc.port1.onmessage = () => mcQ.shift()?.();
  const taskYield = () => new Promise<void>((r) => { mcQ.push(r); mc.port2.postMessage(0); });
  /** 只在后台补景点时让帧（12-10 加载停顿：写在 main.ts 里的大段景点加让帧点用，核心阶段照旧一口气做） */
  let bgPhase = false;
  const bgSlice = () => (bgPhase ? streamSlice() : Promise.resolve());
  const streamSlice = (): Promise<void> => {
    if (phoneFell) return HALT;
    const t0 = performance.now();
    if (t0 - sliceEnd < Math.min(sliceWait, SLICE_CAP)) return Promise.resolve();
    if (quietBg()) return taskYield().then(() => { sliceEnd = performance.now(); sliceWait = sliceEnd - t0; });
    return new Promise<void>((r) => requestAnimationFrame(() => setTimeout(() => { sliceEnd = performance.now(); sliceWait = sliceEnd - t0; r(); }, 0)));
  };
  /** 插队时要先做的（小步 6）：等后台太湖石、孤山路和灵隐到韬光接路要用郭庄那时存的 dem0、读俞楼孤山公园放鹤亭灵隐的局部地面 */
  const STREAM_DEPS: Record<string, string[]> = {
    '花港观鱼、玉带桥、金沙堤': ['等后台太湖石（花港）'], '郭庄': ['等后台太湖石（郭庄）'], '六和塔上山路': ['六和塔', '钱塘江'],
    '孤山路': ['郭庄', '俞楼', '孤山公园', '放鹤亭'], '灵隐到韬光接路': ['郭庄', '灵隐寺', '韬光寺'], '净慈寺外、清树': ['净慈寺'], '三天竺': ['下天竺', '中天竺', '上天竺'],
    '杭州城': ['柳浪闻莺'],
    '夕照山着色': ['白云庵', '净慈寺外、清树', '小有天园'],
    '灵隐山色': ['灵隐寺', '韬光寺', '北高峰', '灵隐到韬光接路'],
    '天竺山色': ['三天竺', '三生石'], // 12-14：颜色按改完的地形算（白云庵、净慈寺外都压过夕照山脚的地） // 杭州城最后要按岸带把柳浪闻莺的柳树、钱王祠甬道重新落地（liulangGrp），插队补城时柳浪闻莺得先有（12-07 先点鼓楼查出：不然整排柳树没了）
  };
  /** 标签名 → 生成它的那一段（同名的不用列） */
  const STREAM_TAB_TASK: Record<string, string> = {
    '蒋庄': '花港观鱼、玉带桥、金沙堤', '花港观鱼': '花港观鱼、玉带桥、金沙堤', '玉带桥': '花港观鱼、玉带桥、金沙堤', '钱王祠': '柳浪闻莺',
    '文澜阁': '孤山公园', '浙江图书馆': '孤山公园', '冯小青墓': '孤山路', '孤山': '孤山路', '净慈寺': '净慈寺外、清树', '张公祠': '张公祠·房子',
    '上天竺': '三天竺', '中天竺': '三天竺', '下天竺': '三天竺', '天竺香道': '三天竺', // 三座寺等香道一起放进场景，点哪座都补到香道
    '鼓楼': '杭州城', '胡雪岩宅': '杭州城', '吴山': '杭州城', '城站': '杭州城', '铁路': '杭州城', '艮山门站': '杭州城', '南星桥站': '杭州城', '胡庆余堂': '杭州城', '湖滨公园': '杭州城', '武林门': '杭州城', // 武林门 12-15 补（手机上漏了，点了只看到一段城墙）
  };
  if (LITE) delete STREAM_TAB_TASK['孤山']; // 手机不画孤山路（12-17）：点“孤山”直接飞过去，不当成“只在电脑上看”
  /** 点标签时调：?stream 下那个景点还没补就插到最前面先补（第一帧以后才接上） */
  let jumpTo: (name: string) => void = () => {};
  // 生成任务（2026-12-06 性能 Part IV 小步 2，docs/performance/性能诊断和优化-2026-12-06.md 第 20 节）：每个景点一段，现在仍按原顺序立刻做完，以后改成先出核心、后台补、插队
  const seg = async <T,>(name: string, run: () => Promise<T> | T, assign?: (r: T) => void): Promise<T> => {
    if (STREAM && !STREAM_CORE.has(name)) { later.push({ name, run: async () => { const r = await run(); assign?.(r); tmark(name); } }); return {} as T; } // ?stream：非核心的先排队，第一帧以后在后台补（小步 5）
    await loadingPaint(`正在生成 ${name}（${segNow + 1} / ${STREAM ? STREAM_CORE.size : 41}）`);
    const r = await run(); tmark(name);
    segNow++; loadingFrac(0.08 + (STREAM ? 0.12 * segNow / STREAM_CORE.size : 0.5 * segNow / 41)); // 第一帧之前：?stream 只做核心（到 20%），不加开关全做（到 58%）
    return r;
  };
  let segNow = 0;
  await seg('平湖秋月', async () => {
  // 平湖秋月（1915 年前后；data/features/pinghuqiuyue.json、docs/research/平湖秋月.md）
  {
    const pq = pinghu.placement, rotY = (pq.headingDeg * Math.PI) / 180;
    const cosR = Math.cos(rotY), sinR = Math.sin(rotY);
    const toWorld = (lx: number, lz: number) => ({ x: pq.x + lx * cosR + lz * sinR, z: pq.z - lx * sinR + lz * cosR });
    const grp = createPinghuQiuyue(pinghu as unknown as PinghuParams, { stoneWall: bridgeMats.wall, stoneDeck: bridgeMats.deck });
    grp.position.set(pq.x, 0, pq.z);
    grp.rotation.y = rotY;
    scene.add(grp);
    const top = pinghu.platform.top;
    // 御碑亭：白墙围院里的小方亭（宝顶）
    const sp = pinghu.stelePavilion;
    {
      // 碑亭的条石台：从碑亭往北接到白堤边（白堤在本地 z≈−31 经过、堤面半宽 4 米）
      const half = sp.base / 2, zN = -27.5, zS = sp.z + half, x0 = sp.x - half, x1 = sp.x + half;
      const body = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, top + 1.6, zS - zN), bridgeMats.wall);
      body.position.set((x0 + x1) / 2, (top - 1.6) / 2, (zN + zS) / 2);
      const dk = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.4, zS - zN - 0.4), bridgeMats.deck);
      dk.rotation.x = -Math.PI / 2;
      dk.position.set((x0 + x1) / 2, top + 0.03, (zN + zS) / 2);
      for (const o of [body, dk]) { o.castShadow = true; o.receiveShadow = true; grp.add(o); }
    }
    const pav = createStelePavilion({ sides: 4, span: sp.span, columnHeight: 2.8, overhang: 1.0, roofHeight: 2.0, baseHeight: 0.35, steps: false, content: 'stele' }, top, top, { stone: wallTex });
    pav.position.set(sp.x, 0, sp.z);
    grp.add(pav);
    // 楼后长屋（落在孤山地面上）
    const bh = pinghu.backHouse;
    // 门厅：白堤在建筑群背后登上孤山，游人从这面进来——正面转向白堤，中间一间开门（[推测]：这一面没有照片）
    const back = createSmallHall({ width: bh.width, depth: bh.depth, wallHeight: bh.wallHeight, roofHeight: bh.roofHeight, door: true, baseMaterial: bridgeMats.deck, aged: 0.3 }); // 轻度做旧（2026-12-02）
    const backY = top; // 坐在门前平台上
    back.position.set(0, backY, bh.z);
    back.rotation.y = Math.PI;
    grp.add(back);
    // 平台尖上的柳树和大树
    pinghu.trees.forEach((t, i) => {
      const { trunk, leaves } = buildTree(SHAPES[t.shape], 70 + i);
      const tree = new THREE.Group();
      if (trunk) tree.add(new THREE.Mesh(trunk, barkMaterial()));
      const lm = leafMaterial();
      tree.add(new THREE.Mesh(leaves, lm));
      const w = toWorld(t.x, t.z);
      tree.position.set(t.x, Math.max(top, terrain.heightAt(w.x, w.z)) - 0.1, t.z);
      tree.scale.setScalar(t.scale);
      tree.rotation.y = i * 1.7;
      tree.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
      grp.add(tree);
    });
  }

  });
  await seg('等后台太湖石', async () => {
  await prebuildTaihu(santanRocks);
  });
  let { bridgeJoints, headCheck, railJoints, santanGrp, yudaiCheck } = await seg('三潭印月', async () => {
  // 三潭印月（小瀛洲）：三座石塔、曲桥平桥、亭、厅堂、九狮石、岛上的树（data/features/santanyinyue.json、docs/research/三潭印月.md）
  // 自查用：每座桥两头接没接上（[桥名, 哪头, 离接点 / 陆地的距离（米）]），check.mjs 读，> 0.1 米报错（踩坑清单 B01）
  const bridgeJoints: [string, string, number][] = [];
  const railJoints: [string, string, number][] = [];
  let headCheck: () => [string, string, number, number][] = () => [];
  let yudaiCheck: () => string[] = () => [];
  /** 三潭印月十字堤：这一点在堤面上就返回堤面高（两头平切） */
  let onDike: (x: number, z: number, margin?: number) => number | null = () => null;
  /** 十字堤堤头收口（R4-1）接的桥：'桥名:start|end' → 桥端点（在桥轴上、堤头里 0.5 米） */
  const headTips = new Map<string, [number, number]>();
  /** 这一点是不是陆地（地形、堤身构件都算），三潭印月的堤身在 R1-2 里登记进来 */
  const landExtra: ((x: number, z: number) => boolean)[] = [];
  const isLand = (x: number, z: number) => islandH(x, z) > 0.3 || landExtra.some((f) => f(x, z));
  const santanGrp = new THREE.Group();
  santanGrp.name = '三潭印月';
  {
    const sp = santan.pagodas;
    for (const q of sp.list) {
      const pg = createStonePagoda({ height: sp.height, sphere: sp.sphere, waterline: sp.waterline, turn: q.turn }, wallTex);
      pg.position.set(q.x, 0, q.z);
      santanGrp.add(pg);
    }
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    // 十字堤（R1-2）：堤身构件（苏堤、白堤、金沙堤同款）——堤面、条石小径、草坡；两边直的灰色块石驳岸；两边一排树（在后面种）
    {
      const dd = santan.dikes;
      const gray = (bridgeMats.deck as THREE.MeshStandardMaterial).clone(); // R3-1：浅灰条石，和桥面同一种
      gray.side = THREE.DoubleSide;
      const tops: ((x: number, z: number, margin?: number) => boolean)[] = [];
      for (const k of dd.list) {
        const line = k.line as [number, number][];
        // 堤头八字收口（R4-1，用户选方案 A）：有桥落岸的堤头（桥的落岸端离堤头 8 米内），最后 8 米两边驳岸按余弦收到桥宽 + 两边各 0.3 米，
        // 中线弯到桥轴上、末端和桥轴平行，石径一直铺到桥面。堤头埋在岛里的不做
        const heads: { start?: CausewayHead; end?: CausewayHead } = {};
        for (const which of ['start', 'end'] as const) {
          const E = which === 'start' ? line[0] : line[line.length - 1];
          if (islandH(E[0], E[1]) > 0.3) continue;
          for (const b of santan.bridges.list as { name: string; path: number[][]; width: number; startAt?: string; endAt?: string }[]) {
            for (const w of ['start', 'end'] as const) {
              if (w === 'start' ? b.startAt : b.endAt) continue;
              const n = b.path.length, P = w === 'start' ? b.path[0] : b.path[n - 1], Q = w === 'start' ? b.path[1] : b.path[n - 2];
              if (Math.hypot(P[0] - E[0], P[1] - E[1]) > 8) continue;
              const L = Math.hypot(P[0] - Q[0], P[1] - Q[1]), ux = (P[0] - Q[0]) / L, uz = (P[1] - Q[1]) / L; // 水 → 岸
              const t = (E[0] - Q[0]) * ux + (E[1] - Q[1]) * uz;
              heads[which] = { tip: [Q[0] + ux * t, Q[1] + uz * t], dir: [-ux, -uz], halfWidth: b.width / 2 + 0.3, length: 8 };
              headTips.set(b.name + ':' + w, [Q[0] + ux * (t + 0.5), Q[1] + uz * (t + 0.5)]); // 桥端放到堤头里 0.5 米，落岸从这里找岸线
            }
          }
        }
        // 两边竖直块石驳岸 + 压顶（构件的 walls，在草坡外沿之外，水下 1.2 米砌到堤面上 3 厘米）；两头端墙砌到湖底（R2-2）
        const cw = createCauseway({ tex: cwTex, line, topWidth: dd.topWidth, bottomWidth: dd.bottomWidth, height: k.height, gaps: [], caps: true, capMaterial: gray, walls: gray, heads });
        cw.name = k.name;
        santanGrp.add(cw);
        tops.push(cw.userData.onTop);
      }
      // 桥端落岸、自查用：堤面也算陆地（两头平切；收口段按收窄后的半宽）
      onDike = (x, z, margin = 0) => {
        for (let i = 0; i < tops.length; i++) if (tops[i](x, z, margin)) return santan.dikes.list[i].height;
        return null;
      };
      landExtra.push((x, z) => onDike(x, z) !== null);
    }
    const deckY = santan.bridges.deckY;
    const pavs = santan.pavilions.list;
    type SBridge = { name: string; path: number[][]; width: number; rail?: string; startAt?: string; endAt?: string };
    const bridges = santan.bridges.list as SBridge[];
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    // 桥接亭（R1-3、R1-4）：先定每座亭子的位置和转角，再把桥端接到亭子基座的边中点上
    const farPoint = (b: SBridge, name: string) => {
      // 桥上离亭子够远、又最近的那个点：桥从这个方向来
      const pts = (b.endAt === name ? b.path.slice().reverse() : b.path) as [number, number][];
      const pv = pavs.find((q) => q.name === name)!;
      return pts.find((q) => Math.hypot(q[0] - pv.x, q[1] - pv.z) > pv.span / 2 + 3.5) ?? pts[pts.length - 1];
    };
    const seats = new Map<string, PavilionSeat>();
    /** 这一点在不在别的桥的桥面上（九曲桥东支从九曲桥上分出去） */
    const onBridge = (x: number, z: number, self: string) => bridges.some((b) => b.name !== self && b.path.some((_, i) => {
      if (i === 0) return false;
      const [ax, az] = b.path[i - 1], [bx, bz] = b.path[i], len = Math.hypot(bx - ax, bz - az);
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
      return Math.hypot(ax + t * (bx - ax) - x, az + t * (bz - az) - z) < b.width / 2 + 0.05;
    }));
    for (const pv of pavs) {
      const att = bridges.filter((b) => b.startAt === pv.name || b.endAt === pv.name);
      let x = pv.x, z = pv.z, axis: [number, number] = [1, 0];
      if (att.length >= 2) {
        // 两座桥对着接：亭子摆在两座桥的轴线上，边正对桥（亭亭亭、御碑亭）
        const A = farPoint(att[0], pv.name), B = farPoint(att[1], pv.name), L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        axis = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
        if ((pv as { onAxis?: boolean }).onAxis) { const t = (x - A[0]) * axis[0] + (z - A[1]) * axis[1]; x = A[0] + axis[0] * t; z = A[1] + axis[1] * t; }
      } else if (att.length === 1) {
        const A = farPoint(att[0], pv.name), L = Math.hypot(x - A[0], z - A[1]);
        axis = [(x - A[0]) / L, (z - A[1]) / L];
      } else {
        // 桥从亭子当中穿过（开网亭在九曲桥折点上）：边对着最近的那段桥
        let best = Infinity;
        for (const b of bridges) for (let i = 0; i < b.path.length - 1; i++) {
          const [ax, az] = b.path[i], [bx, bz] = b.path[i + 1], len = Math.hypot(bx - ax, bz - az);
          const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
          const dd = Math.hypot(ax + t * (bx - ax) - x, az + t * (bz - az) - z);
          if (dd < best) { best = dd; axis = [(bx - ax) / len, (bz - az) / len]; }
        }
      }
      seats.set(pv.name, { x, z, sides: pv.sides, apothem: pv.span / 2 + 0.9, rot: seatRotation(axis) });
    }
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    // 厅堂：有桥接上来的，正面转向桥（九曲桥东支到水榭）
    const hallRot = new Map<string, number>();
    for (const h of santan.halls.list) {
      const b = bridges.find((q) => q.endAt === h.name || q.startAt === h.name);
      const f = b ? (b.endAt === h.name ? b.path[0] : b.path[b.path.length - 1]) : h.facing;
      hallRot.set(h.name, Math.atan2(f[0] - h.x, f[1] - h.z));
    }
    // 带临水平台的厅（我心相印亭）：转到正对岸线，平台前沿顺着岸走（2026-12-02 用户：旋转一下，使得石台和岸边刚好吻合，而不是一个角在水里）。
    // 在平台两侧（±平台半宽 − 1 米）沿正面方向往湖里找上岸点，两点连线就是这一段岸线，正面转到它的法向（朝水）；迭代三次收敛
    for (const h of santan.halls.list) {
      const pf = (h as { platform?: { width: number } }).platform;
      if (!pf) continue;
      let rot = hallRot.get(h.name)!;
      for (let it = 0; it < 3; it++) {
        const nx = Math.sin(rot), nz = Math.cos(rot), sx = nz, sz = -nx, half = pf.width / 2 - 1;
        const shore = (k: number) => { let r = 0; while (r < 30 && islandLand.inside(h.x + sx * k * half + nx * r, h.z + sz * k * half + nz * r)) r += 0.05; return [h.x + sx * k * half + nx * r, h.z + sz * k * half + nz * r]; };
        const [ax, az] = shore(-1), [bx, bz] = shore(1);
        const tx = bx - ax, tz = bz - az, L = Math.hypot(tx, tz);
        let mx = -tz / L, mz = tx / L; // 岸线法向，取朝水那一边（和原来的正面同向）
        if (mx * nx + mz * nz < 0) { mx = -mx; mz = -mz; }
        rot = Math.atan2(mx, mz);
      }
      hallRot.set(h.name, rot);
    }
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    // 落岸用：堤面上返回堤面高，岸上返回地形高，水里返回 null
    const groundAt = (x: number, z: number): number | null => {
      const dk = onDike(x, z);
      if (dk !== null) return dk;
      const h = islandH(x, z);
      return h > 0.3 ? h : null;
    };
    const bridgeInfo = new Map<string, BridgeEndInfo[]>();
    for (const b of bridges) {
      let path = (b.path as [number, number][]).slice();
      for (const w of ['start', 'end'] as const) { const tp = headTips.get(b.name + ':' + w); if (tp) { if (w === 'start') path[0] = tp; else path[path.length - 1] = tp; } } // R4-1
      for (const [end, name] of [['start', b.startAt], ['end', b.endAt]] as const) {
        if (!name) continue;
        const st = seats.get(name);
        if (st) { path = attachToSeat(path, end, st); continue; }
        const h = santan.halls.list.find((q) => q.name === name);
        if (h) path = attachToRect(path, end, { x: h.x, z: h.z, hd: (h.depth + 1.2) / 2, rot: hallRot.get(h.name)! });
      }
      // 落岸的一头：桥端往前伸到岸上 1 米（OSM 桥线常停在水边前几米，R1-4 自查查出来的）；落在别的桥上的（九曲桥东支）不动
      for (const end of ['start', 'end'] as const) {
        if ((end === 'start' ? b.startAt : b.endAt) || onBridge(...(end === 'start' ? path[0] : path[path.length - 1]), b.name)) continue;
        const e = end === 'start' ? path[0] : path[path.length - 1], q = end === 'start' ? path[1] : path[path.length - 2];
        const L = Math.hypot(e[0] - q[0], e[1] - q[1]), dx = (e[0] - q[0]) / L, dz = (e[1] - q[1]) / L;
        let g = 0;
        while (g < 12 && !isLand(e[0] + dx * (g + 0.3), e[1] + dz * (g + 0.3))) g += 0.1;
        if (g < 12) { const ne: [number, number] = [e[0] + dx * (g + 1.0), e[1] + dz * (g + 1.0)]; if (end === 'start') path = [ne, ...path.slice(1)]; else path = [...path.slice(0, -1), ne]; }
      }
      b.path = path; // 自查、上岸接路用接好以后的桥线
      // 桥上的亭子：栏杆在亭子处断开
      const gaps: [number, number][] = [];
      let acc = 0;
      for (let i = 0; i < path.length - 1; i++) {
        const [ax, az] = path[i], [bx, bz] = path[i + 1], len = Math.hypot(bx - ax, bz - az);
        for (const pv of pavs) {
          if (pv.name === b.startAt || pv.name === b.endAt) continue; // 接在桥端的亭子：栏杆一直到基座边（R2-1）
          const st = seats.get(pv.name)!;
          const t = Math.max(0, Math.min(1, ((st.x - ax) * (bx - ax) + (st.z - az) * (bz - az)) / (len * len)));
          if (Math.hypot(ax + t * (bx - ax) - st.x, az + t * (bz - az) - st.z) < pv.span / 2 + 1.2) gaps.push([acc + t * len - pv.span / 2 - 1.2, acc + t * len + pv.span / 2 + 1.2]);
        }
        acc += len;
      }
      // 两头接什么（R2-1、R2-2）：接亭、接厅 = 'seat'；落在别的桥上 = 'bridge'；其余落岸 = 'land'（桥台、落地平台、石阶）
      const kindOf = (w: 'start' | 'end') => ((w === 'start' ? b.startAt : b.endAt) ? 'seat' : onBridge(...(w === 'start' ? path[0] : path[path.length - 1]), b.name) ? 'bridge' : 'land') as 'seat' | 'land' | 'bridge';
      // 栏杆按位置让开（R5，用户：栏杆不要进亭子；岔口的栏杆去掉一块，别把路挡住）：
      // ① 不进任何亭子的基座；② 别的桥从这座桥上岔出去的口子，这一侧的栏杆让开（岔桥桥面宽 + 两边各 5 厘米）；③ 岔桥自己的栏杆不伸到主桥桥面上
      const branches = bridges.filter((o) => o.name !== b.name).flatMap((o) => (['start', 'end'] as const).map((w) => {
        const n = o.path.length, S = w === 'start' ? o.path[0] : o.path[n - 1], N = w === 'start' ? o.path[1] : o.path[n - 2];
        if (!onBridge(S[0], S[1], o.name) || !path.some((_, i) => i > 0 && (() => { const [ax, az] = path[i - 1], [bx, bz] = path[i], L = Math.hypot(bx - ax, bz - az); const t = Math.max(0, Math.min(1, ((S[0] - ax) * (bx - ax) + (S[1] - az) * (bz - az)) / (L * L))); return Math.hypot(ax + t * (bx - ax) - S[0], az + t * (bz - az) - S[1]) < b.width / 2 + 0.05; })())) return null;
        const L = Math.hypot(N[0] - S[0], N[1] - S[1]);
        return { S, ux: (N[0] - S[0]) / L, uz: (N[1] - S[1]) / L, hw: o.width / 2 + 0.05 };
      })).filter((q) => q !== null);
      const railSkip = (x: number, z: number) =>
        [...seats.values()].some((st) => inSeat(st, x, z, 0.02)) ||
        branches.some((q) => { const dx = x - q.S[0], dz = z - q.S[1], t = dx * q.ux + dz * q.uz; return t > -0.05 && t < 3 && Math.abs(dx * q.uz - dz * q.ux) < q.hw; }) ||
        onBridge(x, z, b.name);
      const br = createFlatBridge({ path, width: b.width, deckY, railGaps: gaps, rail: b.rail as 'wood' | 'stone', ends: { start: kindOf('start'), end: kindOf('end') }, landAt: groundAt, railSkip },
        { deck: bridgeMats.deck, pier: bridgeMats.wall });
      bridgeInfo.set(b.name, br.userData.ends as BridgeEndInfo[]);
      santanGrp.add(br);
    }
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    // 桥端：接亭、接厅的，量到基座边的距离；落在岸上的，桥端往前 0.3 米还得是陆地，不是就往前找多远才上岸
    const checkJoints = () => {
      for (const b of bridges) {
        const path = b.path as [number, number][];
        for (const [end, name] of [['start', b.startAt], ['end', b.endAt]] as const) {
          const e = end === 'start' ? path[0] : path[path.length - 1], q = end === 'start' ? path[1] : path[path.length - 2];
          const L = Math.hypot(e[0] - q[0], e[1] - q[1]), dx = (e[0] - q[0]) / L, dz = (e[1] - q[1]) / L;
          const st = name ? seats.get(name) : undefined;
          if (st) { bridgeJoints.push([b.name, end, Math.max(0, Math.hypot(e[0] - st.x, e[1] - st.z) - st.apothem)]); continue; }
          if (name) { bridgeJoints.push([b.name, end, 0]); continue; } // 接厅的台明：attachToRect 算好的
          if (onBridge(e[0], e[1], b.name)) { bridgeJoints.push([b.name, end, 0]); continue; }
          if (bridgeInfo.get(b.name)?.some((q) => q.end === end && q.landing)) { bridgeJoints.push([b.name, end, 0]); continue; } // 桥面搭在岸边压顶上（R3-1）
          let gap = 0;
          while (gap < 15 && !isLand(e[0] + dx * (gap + 0.3), e[1] + dz * (gap + 0.3))) gap += 0.1;
          bridgeJoints.push([b.name, end, +gap.toFixed(2)]);
        }
      }
    };
    // 栏杆两头离桥面端（接亭、落岸的一头）多远，自查 > 0.3 米报错（R2-1）
    for (const b of bridges) for (const e of bridgeInfo.get(b.name) ?? []) if (e.kind === 'seat' || e.kind === 'land') railJoints.push([b.name, e.end, e.railGap]);
    queueMicrotask(checkJoints); // 等堤身登记完再量
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    for (const pv of pavs) {
      const st = seats.get(pv.name)!;
      const ground = pv.inWater ? deckY : islandH(st.x, st.z);
      const pav = createStelePavilion({ sides: pv.sides, span: pv.span, columnHeight: 2.9, overhang: 1.0, roofHeight: 2.1, baseHeight: pv.inWater ? 0.12 : 0.35, steps: false, content: pv.content as 'stele' | 'none' },
        pv.inWater ? -1.5 : ground - 0.6, ground, { stone: wallTex, stoneMat: bridgeMats.deck }); // 基座、石柱和桥面同一种条石灰
      pav.position.set(st.x, 0, st.z);
      pav.rotation.y = st.rot;
      santanGrp.add(pav);
    }
    for (const h of santan.halls.list) {
      const hall = createHall({ width: h.width, depth: h.depth, ...(h.hall as Omit<HallParams, 'width' | 'depth'>) });
      const g0 = islandH(h.x, h.z);
      const rot = hallRot.get(h.name)!; // 正面（+z）朝 facing 点（或接上来的桥）
      hall.position.set(h.x, g0 + 0.4, h.z);
      hall.rotation.y = rot;
      santanGrp.add(hall);
      // 台明：自带条石台基，往下伸到水下（临水的不靠地形托）
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(h.width + 1.2, g0 + 0.4 + 1.5, h.depth + 1.2), bridgeMats.deck);
      plinth.position.set(h.x, (g0 + 0.4 - 1.5) / 2, h.z);
      plinth.rotation.y = rot;
      plinth.userData.stoneBase = true; // 台基从水下砌上来，自查算石头
      santanGrp.add(plinth);
      // 临水平台（R1-1）：正面往外伸，条石侧墙从水下 1.6 米起、石板台面；平台底下的地形低于台面，不用压
      const pf = (h as { platform?: { width: number; depth: number; drop: number } }).platform;
      if (pf) {
        const top = g0 + 0.4 - pf.drop, nx = Math.sin(rot), nz = Math.cos(rot), front = (h.depth + 1.2) / 2;
        // 平台伸到真正的水边（R2-3）：从台明前沿往外找岛面岸边，再伸出 0.5 米到水里
        let reach = 0;
        while (reach < 15 && islandLand.inside(h.x + nx * (front + reach), h.z + nz * (front + reach))) reach += 0.1;
        const pDepth = Math.max(pf.depth, reach + 0.5), off = front + pDepth / 2 - 0.05;
        const body = new THREE.Mesh(new THREE.BoxGeometry(pf.width, top + 1.6, pDepth), bridgeMats.wall);
        body.position.set(h.x + nx * off, (top - 1.6) / 2, h.z + nz * off);
        body.userData.revet = true; body.name = h.name + '临水平台';
        body.rotation.y = rot;
        const dk = new THREE.Mesh(new THREE.PlaneGeometry(pf.width - 0.4, pDepth - 0.4), bridgeMats.deck);
        dk.rotation.order = 'YXZ';
        dk.rotation.set(-Math.PI / 2, rot, 0);
        dk.position.set(h.x + nx * (off + 0.15), top + 0.03, h.z + nz * (off + 0.15));
        const pg = new THREE.Group();
        pg.add(body, dk);
        pg.userData.kind = '临水平台';
        santanGrp.add(pg);
      }
    }
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    // 条石小径（R1-5）：环岛主路按 OSM 步道；每座桥落岸处、先贤祠、闲放轩、我心相印亭门前各接一段到最近的路（十字堤上的小径堤身构件自带）
    {
      const segDist = (x: number, z: number, a: number[], b: number[]) => {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / (len * len)));
        return { d: Math.hypot(a[0] + t * (b[0] - a[0]) - x, a[1] + t * (b[1] - a[1]) - z), p: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] as [number, number] };
      };
      const dikeAt = (x: number, z: number, margin: number) => onDike(x, z, margin);
      // 房子台明、亭子基座里面不铺（藏在台基里，也省得叠面）
      const inBuilding = (x: number, z: number) => santan.halls.list.some((h) => {
        const r = hallRot.get(h.name)!, dx = x - h.x, dz = z - h.z;
        const lx = dx * Math.cos(r) - dz * Math.sin(r), lz = dx * Math.sin(r) + dz * Math.cos(r);
        return Math.abs(lx) < (h.width + 1.2) / 2 && Math.abs(lz) < (h.depth + 1.2) / 2;
      }) || [...seats.values()].some((st) => Math.hypot(x - st.x, z - st.z) < st.apothem);
      const mainGround = (x: number, z: number) => {
        if (inBuilding(x, z) || dikeAt(x, z, -1) !== null) return null;
        const h = islandH(x, z);
        return h > 0.3 ? h : null;
      };
      const linkGround = (x: number, z: number) => {
        if (inBuilding(x, z)) return null;
        const dk = dikeAt(x, z, 0.3);
        if (dk !== null) return dk;
        const h = islandH(x, z);
        return h > 0.3 ? h : null;
      };
      const mains = santan.paths.list.map((q) => q.path as [number, number][]);
      const targets = [...mains.map((l) => ({ l, dike: false })), ...santan.dikes.list.map((k) => ({ l: k.line as [number, number][], dike: true }))];
      const nearest = (x: number, z: number) => {
        let best = { d: Infinity, p: [x, z] as [number, number], dike: false };
        for (const t of targets) for (let i = 1; i < t.l.length; i++) { const r = segDist(x, z, t.l[i - 1], t.l[i]); if (r.d < best.d) best = { ...r, dike: t.dike }; }
        return best;
      };
      const links: [number, number][][] = [];
      const link = (x: number, z: number) => {
        const nb = nearest(x, z);
        if (nb.d < 0.5 || nb.d > 40) return;
        // 接到堤上时停在堤的石径边上（不叠到堤身构件自带的石径上）
        const stop = nb.dike ? Math.max(0, 1 - 0.6 / nb.d) : 1;
        links.push([[x, z], [x + (nb.p[0] - x) * stop, z + (nb.p[1] - z) * stop]]);
      };
      // 桥落岸处（R3-1）：从桥面端接一段和桥面同宽、同高、同材质的条石路到最近的路
      const headLinks: { path: [number, number][]; width: number; y: number }[] = [];
      for (const b of bridges) for (const e of bridgeInfo.get(b.name) ?? []) if (e.landing) {
        const n0 = links.length;
        link(e.landing[0], e.landing[2]);
        if (links.length > n0) headLinks.push({ path: links.pop()!, width: b.width, y: e.landing[1] });
      }
      for (const h of santan.halls.list) {
        const door = (h as { door?: string }).door;
        if (!door) continue;
        const r = hallRot.get(h.name)!, sg = door === 'front' ? 1 : -1, off = (h.depth + 1.2) / 2 + 0.7;
        link(h.x + Math.sin(r) * off * sg, h.z + Math.cos(r) * off * sg);
      }
      const W = santan.paths.width;
      const m1 = createStonePath(mains, W, mainGround, bridgeMats.deck), m2 = createStonePath(links, W, linkGround, bridgeMats.deck);
      for (const m of [m1, m2]) if (m) santanGrp.add(m);
      for (const hl of headLinks) {
        const m = createStonePath([hl.path], hl.width, (x, z) => (inBuilding(x, z) || linkGround(x, z) === null ? null : hl.y - 0.03), bridgeMats.deck);
        if (m) santanGrp.add(m);
      }
    }
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    // 卍字亭：当中一座方亭，四面各伸出一段曲尺形的廊，俯看成卍字（関野貞 1918《西湖卍亭》；1956 毁、2005 照原照片重建）
    {
      const w = santan.wanzi, c = new THREE.Vector2(w.x, w.z), g0 = islandH(w.x, w.z);
      const zg = new THREE.Group();
      const cp = createStelePavilion({ sides: 4, span: 3.0, columnHeight: 2.9, overhang: 0.9, roofHeight: 2.0, baseHeight: 0.3, steps: false, content: 'none' }, g0 - 0.6, g0, { stone: wallTex });
      zg.add(cp);
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + w.rot, d = new THREE.Vector2(Math.cos(a), Math.sin(a)), t = new THREE.Vector2(-d.y, d.x);
        const path: [number, number][] = [[d.x * 3.2, d.y * 3.2], [d.x * w.arm, d.y * w.arm], [d.x * w.arm + t.x * w.hook, d.y * w.arm + t.y * w.hook]];
        const cor = createCorridor({ path, width: 2.2, height: 2.6, roofHeight: 0.9 });
        cor.position.y = g0 + 0.3;
        zg.add(cor);
        // 廊下的条石台基（各段）
        for (let i = 0; i < 2; i++) {
          const [ax, az] = path[i], [bx, bz] = path[i + 1], L = Math.hypot(bx - ax, bz - az);
          const pl = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, L + 2.8 - (i === 0 ? 2.8 : 0)), bridgeMats.deck);
          pl.rotation.y = Math.atan2(bx - ax, bz - az);
          pl.position.set((ax + bx) / 2, g0 + 0.3 - 0.45 + (i ? -0.05 : 0), (az + bz) / 2);
          zg.add(pl);
        }
      }
      zg.position.set(c.x, 0, c.y);
      santanGrp.add(zg);
    }
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    // 岛面和岸边驳岸（R2-3）：见上面 islandLand；原来沿格子水边线砌的那圈（和 OSM 对不上、漂在水里的细条）撤掉
    santanGrp.add(islandLand.surface, islandLand.walls);
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    // 压顶石（R3-1）：岸边一圈浅灰条石，顶面和桥面一样高；桥面搭上来的地方不放（桥面就是那一段的压顶）
    {
      const heads = [...bridgeInfo.values()].flat().filter((e) => e.head).map((e) => e.head!);
      const skip = (x: number, z: number) => heads.some((h) => {
        const dx = x - h.x, dz = z - h.z, along = dx * h.dx + dz * h.dz, lat = Math.abs(-dx * h.dz + dz * h.dx);
        return along > -0.6 && along < 1.0 && lat < h.hw + 0.05;
      });
      santanGrp.add(islandLand.coping(islandLand.walls.material as THREE.Material, deckY, skip));
      // 自查（R3-1）：每个桥头两侧各 3 米，岸线外 0.6 米、水面下 0.4 米处朝岸上水平打一条线，0.9 米内必须打到驳岸石头（砌到水下、没有缝）
      headCheck = () => {
        // 桥头四周（离岸线 1–3.5 米一圈）找"刚出岸边"的水面点：自己是水、往某个方向 0.5 米内是陆地（岛面、堤面）；
        // 在水面下 0.4 米朝那个方向水平打线，0.8 米内必须打到石头（驳岸、端墙、台基），否则就是岸边下面有缝 / 没砌到水下
        const rc = new THREE.Raycaster(), out: [string, string, number, number][] = [];
        const stones: THREE.Object3D[] = [];
        santanGrp.traverse((o) => { if (o instanceof THREE.Mesh && (o.userData.revet || o.userData.stoneBase)) stones.push(o); });
        const dirs = Array.from({ length: 16 }, (_, k) => [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)]);
        for (const b of bridges) for (const e of bridgeInfo.get(b.name) ?? []) {
          if (!e.head) continue;
          const h = e.head;
          for (let r = 1; r <= 3.5; r += 0.5) for (let k = 0; k < 24; k++) {
            const a = (k / 24) * Math.PI * 2, px = h.x + Math.cos(a) * r, pz = h.z + Math.sin(a) * r;
            if (isLand(px, pz) || onDike(px, pz, -0.6) !== null || onBridge(px, pz, '')) continue; // 堤面外沿到驳岸墙之间那 0.55 米是草坡、压顶，不是水
            const d = dirs.find(([dx, dz]) => isLand(px + dx * 0.5, pz + dz * 0.5));
            if (!d) continue;
            rc.set(new THREE.Vector3(px, -0.4, pz), new THREE.Vector3(d[0], 0, d[1]));
            rc.far = 0.8;
            if (!rc.intersectObjects(stones, false).length) out.push([b.name, e.end, +px.toFixed(1), +pz.toFixed(1)]);
          }
        }
        return out;
      };
    }
    await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
    const rk = createTaihuStone(santan.rock.height, 11);
    rk.position.set(santan.rock.x, 0, santan.rock.z);
    santanGrp.add(rk);
  }
  scene.add(santanGrp);
  await bgSlice(); // 后台补时让一帧（12-10 加载停顿）
  // 岛上的树：外环堤水边一圈柳树（间距 9–13 米），内湖岸边大树、阔叶树混种；房子、亭子周围不种
  {
    // 岛 = 西湖内环里围住岛心的那一个；岛内的湖 = 外环里围住岛心、又整个在岛里的那一个
    const around = (r: [number, number][]) => { const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]); return Math.min(...xs) < -630 && Math.max(...xs) > -630 && Math.min(...zs) < 2190 && Math.max(...zs) > 2190 && Math.max(...xs) - Math.min(...xs) < 500; };
    const isl = geo.lake.inner.find((r) => r.length > 20 && around(r))!;
    const pond = geo.lake.outer.find((r) => r.length > 20 && around(r));
    const keepOut = [...santan.halls.list.map((h) => ({ x: h.x, z: h.z, r: Math.max(h.width, h.depth) / 2 + 7 })),
      ...santan.pavilions.list.map((p) => ({ x: p.x, z: p.z, r: p.span / 2 + 4 }))];
    const rr = (() => { let k = 7; return () => ((k = (k * 16807) % 2147483647) / 2147483647); })();
    // 几种树各做 4 个变体，几何共用
    const cache = new Map<string, { trunk: THREE.BufferGeometry | null; leaves: THREE.BufferGeometry }>();
    const bark = barkMaterial();
    const leafM = leafMaterial();
    const addTree = (shape: string, sc: number, x: number, z: number, y?: number) => {
      const key = shape + Math.floor(rr() * 4);
      if (!cache.has(key)) cache.set(key, buildTree(SHAPES[shape], 300 + key.length * 37 + Number(key.slice(-1)) * 101));
      const { trunk, leaves } = cache.get(key)!;
      const tree = new THREE.Group();
      if (trunk) tree.add(new THREE.Mesh(trunk, bark));
      tree.add(new THREE.Mesh(leaves, leafM));
      tree.position.set(x, y ?? islandH(x, z) - 0.1, z);
      tree.scale.setScalar(sc);
      tree.rotation.y = rr() * 6.28;
      scene.add(tree);
    };
    const plant = (ring: [number, number][], inward: number, step: number, pick: () => [string, number]) => {
      const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
      let carry = rr() * step;
      for (let i = 0; i < ring.length - 1; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[i + 1], len = Math.hypot(bx - ax, bz - az);
        for (let s = carry; s < len; s += step * (0.8 + rr() * 0.5)) {
          let x = ax + ((bx - ax) * s) / len, z = az + ((bz - az) * s) / len;
          const dx = cx - x, dz = cz - z, dl = Math.hypot(dx, dz);
          x += (dx / dl) * inward; z += (dz / dl) * inward;
          if (islandH(x, z) < 0.3 || keepOut.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;
          const [shape, sc] = pick();
          addTree(shape, sc, x, z);
        }
        carry = 0;
      }
    };
    if (isl) plant(isl as [number, number][], 3.5, 11, () => (rr() < 0.75 ? ['willow', 0.75 + rr() * 0.3] : ['big', 0.7 + rr() * 0.3]));
    // 十字堤两边各一排树（R1-2：用户"两边是一些树"），柳树为主；交叉口、桥头、亭子附近不种
    {
      const dd = santan.dikes;
      for (const k of dd.list) {
        const line = k.line as [number, number][];
        for (const sg of [-1, 1]) {
          for (let i = 0; i < line.length - 1; i++) {
            const [ax, az] = line[i], [bx, bz] = line[i + 1], L = Math.hypot(bx - ax, bz - az);
            const nx = -(bz - az) / L * sg, nz = (bx - ax) / L * sg;
            for (let t = 2 + rr() * 4; t < L; t += 7 + rr() * 4) {
              const x = ax + (bx - ax) * t / L + nx * (dd.topWidth / 2 - 1.1), z = az + (bz - az) * t / L + nz * (dd.topWidth / 2 - 1.1);
              if (Math.hypot(x + 601, z - 2201) < 9 || keepOut.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;
              if (santan.bridges.list.some((b) => [b.path[0], b.path[b.path.length - 1]].some((e) => Math.hypot(e[0] - x, e[1] - z) < 5))) continue;
              const u = rr(), v = rr(); // 先取随机数再跳过，别的树不变
              if (onDike(x, z, 0.8) === null) continue; // 堤头收口段（R4-1）收窄了，树不能落到驳岸外
              addTree(u < 0.6 ? 'willow' : 'big', u < 0.6 ? 0.7 + v * 0.25 : 0.6 + v * 0.25, x, z, k.height - 0.05);
            }
          }
        }
      }
    }
    // 岛面上成片的树（老照片里小瀛洲林木茂密）：在岛的范围里随机撒，离水 5 米以上、离房子亭子远
    {
      const inRing = (r: number[][], x: number, z: number) => pip(r)(x, z);
      for (let k = 0; k < 900; k++) {
        const x = -800 + rr() * 340, z = 2015 + rr() * 345;
        if (!isl || !inRing(isl, x, z) || (pond && inRing(pond, x, z))) continue;
        let dry = true;
        for (const [dx, dz] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) if (islandH(x + dx, z + dz) < 0.3) dry = false;
        if (!dry || keepOut.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 2) || Math.hypot(x - santan.wanzi.x, z - santan.wanzi.z) < 14) continue;
        if (rr() > 0.55) continue;
        const u = rr();
        addTree(u < 0.4 ? 'big' : u < 0.65 ? 'broad' : u < 0.85 ? 'mid' : 'tall', 0.75 + rr() * 0.35, x, z);
      }
    }
    if (pond) plant(pond as [number, number][], -4, 16, () => { const u = rr(); return u < 0.35 ? ['big', 0.75 + rr() * 0.3] : u < 0.6 ? ['broad', 0.8 + rr() * 0.3] : u < 0.8 ? ['willow', 0.8 + rr() * 0.3] : ['tall', 0.8 + rr() * 0.2]; });
  }

  return { bridgeJoints, headCheck, railJoints, santanGrp, yudaiCheck };
  }, (r) => ({ bridgeJoints, headCheck, railJoints, santanGrp, yudaiCheck } = r));
  await seg('等后台太湖石（花港）', async () => {
  // 花港观鱼（约 1915 年：康熙御碑亭一带的半荒小园；data/features/huagang.json、docs/research/花港观鱼.md）
  await prebuildTaihu(huagangRocks);
  });
  let { huagangGrp, yudaiGrp } = await seg('花港观鱼、玉带桥、金沙堤', async () => {
  const huagangGrp = createHuagang(huagangData as unknown as HuagangData, { heightAt: terrain.heightAt, stone: bridgeMats.deck, wallStone: bridgeMats.wall, grass,
    // 定香桥落岸（R2-2）：苏堤堤面上返回堤面高，岸上返回地形高，水里 null
    landAt: (x, z) => {
      for (let i = 1; i < sudiLine.length; i++) {
        const [ax, az] = sudiLine[i - 1], [bx, bz] = sudiLine[i], len = Math.hypot(bx - ax, bz - az);
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
        if (Math.hypot(ax + t * (bx - ax) - x, az + t * (bz - az) - z) < sdp.causeway.topWidth / 2) return sdp.causeway.height;
      }
      const h = islandH(x, z);
      return h > 0.3 ? h : null;
    } });
  scene.add(huagangGrp);
  {
    // 定香桥东头接苏堤石径（H2-2，用户："应该从苏堤岔出去一条小径，连上桥才对"，照金沙堤接苏堤的样子）：
    // 从桥面落在苏堤上的那一头，顺着桥轴一直铺到苏堤中线，和苏堤石径接上
    const dx = huagangGrp.getObjectByName('定香桥');
    const e = (dx?.userData.ends as BridgeEndInfo[] | undefined)?.find((q) => q.end === 'start' && q.landing);
    if (e?.landing) {
      const [lx, , lz] = e.landing, q = (huagangData as unknown as HuagangData).dingxiang.path;
      const ux = q[0][0] - q[1][0], uz = q[0][1] - q[1][1], L = Math.hypot(ux, uz);
      // 桥轴和苏堤中线的交点
      let best: [number, number] | null = null;
      for (let i = 1; i < sudiLine.length && !best; i++) {
        const [ax, az] = sudiLine[i - 1], [bx, bz] = sudiLine[i], ex = bx - ax, ez = bz - az;
        const den = (ux / L) * ez - (uz / L) * ex;
        if (Math.abs(den) < 1e-6) continue;
        const t = ((ax - lx) * ez - (az - lz) * ex) / den, s2 = ((ax - lx) * (uz / L) - (az - lz) * (ux / L)) / den;
        if (t > 0 && t < 12 && s2 >= 0 && s2 <= 1) best = [lx + (ux / L) * t, lz + (uz / L) * t];
      }
      if (best) {
        const m = createStonePath([[[lx, lz], best]], 1.0, () => sdp.causeway.height, bridgeMats.deck);
        if (m) { m.name = '定香桥接苏堤石径'; huagangGrp.add(m); }
      }
    }
    // 西头（H3-2）：从定香桥西头的桥面，铺条石小路到蒋庄园门（门外 0.6 米），顺着地面走
    const w = (dx?.userData.ends as BridgeEndInfo[] | undefined)?.find((q) => q.end === 'end' && q.landing);
    const jw = (huagangData as unknown as HuagangData).estates?.jiang.wall;
    if (w?.landing) console.log('[蒋庄] 定香桥西头落点', w.landing.map((v) => v.toFixed(1)).join(', '));
    if (w?.landing && jw && !(jw as unknown as { replaced?: string }).replaced && !(huagangData as unknown as HuagangData).estates?.jiang.replaced) {
      const [ga, gb] = jw.gate, gx = (ga[0] + gb[0]) / 2, gz = (ga[1] + gb[1]) / 2;
      const tx = w.landing[0] - gx, tz = w.landing[2] - gz, tl = Math.hypot(tx, tz);
      const m = createStonePath([[[w.landing[0], w.landing[2]], [gx + (tx / tl) * 0.6, gz + (tz / tl) * 0.6]]], 1.2, (x, z) => Math.max(terrain.heightAt(x, z), 0.3), bridgeMats.deck);
      if (m) { m.name = '定香桥到蒋庄石径'; huagangGrp.add(m); }
    }
  }
  // 蒋庄（1915 年叫小万柳堂）：12-04 设计稿定稿（design/jiangzhuang.html）。先只画地基给用户看；用户："可以在上面加建筑了" → 放完整模型（地基由模型自己的台基代替）。
  // 院子里的地形整平到 1.7 米（原来 1.3–2.0，边上 6 米渐变；水边 0.6 米以下的格点不动），这片随机树清掉
  {
    const JD = jiangData as unknown as JiangData;
    const tg = terrain.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, tm = terrain.meta;
    const R = { x0: -976, x1: -912, z0: 3001, z1: 3058 }, B = 6, flatY = 1.7;
    const wgt = (x: number, z: number) => { const dx = Math.max(R.x0 - x, 0, x - R.x1), dz = Math.max(R.z0 - z, 0, z - R.z1), dd = Math.hypot(dx, dz); if (dd >= B) return 0; const t = 1 - dd / B; return t * t * (3 - 2 * t); };
    let n = 0;
    for (let j = Math.floor((R.z0 - B - tm.z0) / tm.cell); j <= Math.ceil((R.z1 + B - tm.z0) / tm.cell); j++) for (let i = Math.floor((R.x0 - B - tm.x0) / tm.cell); i <= Math.ceil((R.x1 + B - tm.x0) / tm.cell); i++) {
      const k = j * tm.nx + i, y0 = tg.getY(k), w = wgt(tg.getX(k), tg.getZ(k));
      if (w <= 0 || y0 < 0.6) continue;
      const y1 = y0 + (flatY - y0) * w; if (Math.abs(y1 - y0) > 0.01) { tg.setY(k, y1); n++; }
    }
    if (n) { tg.needsUpdate = true; recomputeTerrainNormals(terrain.mesh.geometry); }
    const meshY = (x: number, z: number) => { // 按地形网格三角形插值（heightAt 不知道运行时改过的地形）
      const fx = (x - tm.x0) / tm.cell, fz = (z - tm.z0) / tm.cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
      const a = j * tm.nx + i, b = a + 1, d = a + tm.nx, e = d + 1, ya = tg.getY(a), yb = tg.getY(b), yd = tg.getY(d), ye = tg.getY(e);
      return u + v <= 1 ? ya + (yb - ya) * u + (yd - ya) * v : ye + (yd - ye) * (1 - u) + (yb - ye) * (1 - v);
    };
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3(); let hid = 0;
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4); if (v.x > -982 && v.x < -898 && v.z > 2994 && v.z < 3070) { o.setMatrixAt(i, zero); ch = true; hid++; } }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
    // 地面草 / 泥（设计稿 jiangSplat）：地形格子 12.5 米，只表现得出后院夯土、竹林下这种大片的，路边踩秃的细处表现不出
    { const sp = terrain.mesh.geometry.getAttribute('splat') as THREE.BufferAttribute | undefined, so = jiangSplat(JD);
      if (sp) { for (let j = Math.floor((R.z0 - tm.z0) / tm.cell); j <= Math.ceil((R.z1 - tm.z0) / tm.cell); j++) for (let i = Math.floor((R.x0 - tm.x0) / tm.cell); i <= Math.ceil((R.x1 - tm.x0) / tm.cell); i++) { const k = j * tm.nx + i, w = wgt(tg.getX(k), tg.getZ(k)); if (w <= 0) continue; const s = so(tg.getX(k), tg.getZ(k)); for (let c = 0; c < 4; c++) sp.setComponent(k, c, sp.getComponent(k, c) * (1 - w) + s[c] * w); } sp.needsUpdate = true; } }
    await prebuildTaihu(jiangRocks);
    const jz = createJiangzhuang(JD, { stone: bridgeMats.deck, groundAt: meshY });
    scene.add(jz);
    console.log('[蒋庄] 整平格点', n, '清树', hid);
  }
  // 玉带桥（金沙堤西头的三孔石梁桥，二我轩 1912；data/features/yudaiqiao.json、docs/research/玉带桥.md）和金沙堤东段（堤身构件铺在水上，不改地形）
  const yudaiGrp = createYudai(yudaiData as unknown as YudaiData, { wall: bridgeMats.wall, deck: bridgeMats.deck, vine: bridgeMats.vine });
  scene.add(yudaiGrp);
  {
    const cw = yudaiData.causeway;
    const cwGray = (bridgeMats.wall as THREE.MeshStandardMaterial).clone(); cwGray.side = THREE.DoubleSide; // 端墙砌到湖底（R2-2）
    // Y3-1（2026-12-02 用户：金沙堤不合理地插进苏堤，苏堤是主干道，岔路在苏堤右边边缘终止）：
    // 金沙堤起点从苏堤中线退到苏堤堤面边线里 0.2 米（堤面接上、不留缝），起头不封端墙；落在苏堤堤身（中线 7.5 米以内，含草坡）里的驳岸墙不砌；
    // 石路在起点用一小段条石接到苏堤中间的石径（丁字口）
    const sudiDist = (x: number, z: number) => {
      let best = Infinity;
      for (let i = 1; i < sudiLine.length; i++) {
        const [ax, az] = sudiLine[i - 1], [bx, bz] = sudiLine[i], len = Math.hypot(bx - ax, bz - az);
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
        best = Math.min(best, Math.hypot(ax + t * (bx - ax) - x, az + t * (bz - az) - z));
      }
      return best;
    };
    const sTop = sdp.causeway.topWidth / 2, sFoot = sdp.causeway.bottomWidth / 2;
    const cwLine = (() => {
      const L0 = cw.line as [number, number][], [ax, az] = L0[0], [bx, bz] = L0[1], len = Math.hypot(bx - ax, bz - az);
      let t = 0;
      while (t < len && sudiDist(ax + ((bx - ax) * t) / len, az + ((bz - az) * t) / len) < sTop - 0.2) t += 0.05;
      return [[ax + ((bx - ax) * t) / len, az + ((bz - az) * t) / len] as [number, number], ...L0.slice(1)];
    })();
    const cwE = createCauseway({ tex: cwTex, line: cwLine, topWidth: cw.topWidth, bottomWidth: cw.bottomWidth, height: cw.height, gaps: [], walls: cwGray,
      wallSkip: (x, z) => sudiDist(x, z) < sFoot }); // Y2-1：对着桥那头不封，接雁翅驳岸；Y3-1：对着苏堤那头也不封
    {
      // 丁字口：金沙堤起点 → 苏堤中线，条石小路（同苏堤石径宽 0.7）
      const [sx, sz] = cwLine[0];
      let best: [number, number] = [sx, sz], bd = Infinity;
      for (let i = 1; i < sudiLine.length; i++) {
        const [ax, az] = sudiLine[i - 1], [bx, bz] = sudiLine[i], len = Math.hypot(bx - ax, bz - az);
        const t = Math.max(0, Math.min(1, ((sx - ax) * (bx - ax) + (sz - az) * (bz - az)) / (len * len)));
        const px = ax + t * (bx - ax), pz = az + t * (bz - az), d = Math.hypot(px - sx, pz - sz);
        if (d < bd) { bd = d; best = [px, pz]; }
      }
      const ux = (best[0] - sx) / bd, uz = (best[1] - sz) / bd;
      const link = createStonePath([[[sx - ux * 0.6, sz - uz * 0.6], [best[0] - ux * 0.4, best[1] - uz * 0.4]]], 0.7, () => sdp.causeway.height, bridgeMats.deck);
      if (link) { link.name = '金沙堤接苏堤石径'; scene.add(link); }
    }
    const cwW = createCauseway({ tex: cwTex, line: yudaiData.causewayWest.line as [number, number][], topWidth: cw.topWidth, bottomWidth: cw.bottomWidth, height: yudaiData.causewayWest.height, gaps: [], caps: 'end', capMaterial: cwGray, walls: cwGray });
    scene.add(cwE, cwW);
    // 自查（Y2-1）：桥脚、雁翅驳岸一带向下打点，必须先打到桥面 / 铺面 / 堤面（高于水面 0.3 米），不许有缝、露水；
    // 雁翅墙外 0.3 米、水面下 0.4 米朝里打线，必须打到墙（砌到水下）
    yudaiCheck = () => {
      const rc = new THREE.Raycaster(), out: string[] = [];
      const objs = [yudaiGrp, cwE, cwW];
      const bp = yudaiData.bridge as unknown as { spans: number[]; pier: number; width: number; ramp: number; wings: { length: number; outerHalf: number } };
      const total = (bp.spans.reduce((a, b) => a + b, 0) + bp.pier * (bp.spans.length - 1)) / 2 + bp.ramp, hw = bp.width / 2;
      yudaiGrp.updateMatrixWorld(true);
      const W = (x: number, y: number, z: number) => yudaiGrp.localToWorld(new THREE.Vector3(x, y, z));
      for (const sx of [-1, 1]) for (let x = total - 1.75; x <= total + bp.wings.length + 1; x += 0.5) { // 错开接缝本身（两段墙在那里边对边接上）
        const t = Math.max(0, Math.min(1, (x - total) / bp.wings.length)), half = hw + (bp.wings.outerHalf - hw) * t;
        for (const f of [-0.85, -0.4, 0, 0.4, 0.85]) {
          const o = W(sx * x, 6, f * (half - 0.25));
          rc.set(o, new THREE.Vector3(0, -1, 0)); rc.far = 10;
          const hit = rc.intersectObjects(objs, true).find((h) => !(h.object as THREE.Mesh).material || !((h.object as THREE.Mesh).material as THREE.Material).alphaTest);
          if (!hit || hit.point.y < 0.3) out.push(`桥脚 ${sx > 0 ? '东' : '西'} ${x.toFixed(1)}：${hit ? '低 ' + hit.point.y.toFixed(2) : '空'}`);
        }
        if (x >= total && x <= total + bp.wings.length) for (const zs of [-1, 1]) {
          const o = W(sx * x, -0.4, zs * (half + 0.3)), tgt = W(sx * x, -0.4, 0);
          rc.set(o, tgt.sub(o).normalize()); rc.far = 0.6;
          if (!rc.intersectObjects(objs, true).length) out.push(`雁翅墙 ${sx > 0 ? '东' : '西'} ${x.toFixed(1)} ${zs > 0 ? '南' : '北'}：水下没墙`);
        }
      }
      // Y3-1：岔口一带的苏堤堤面上，往下打点第一下不许打到驳岸墙、端墙（userData.revet），高度要是堤面（0.75–0.95）
      const [jx, jz] = cwLine[0];
      for (let dx = -12; dx <= 12; dx += 1.5) for (let dz = -12; dz <= 12; dz += 1.5) {
        const x = jx + dx, z = jz + dz;
        if (sudiDist(x, z) > sTop - 0.3) continue;
        rc.set(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0)); rc.far = 10;
        const hit = rc.intersectObjects(scene.children, true).find((h) => { const m = (h.object as THREE.Mesh).material as THREE.Material | undefined; return h.object.visible && !(m && ((m as THREE.MeshStandardMaterial).alphaTest || m.transparent || m.userData?.vege)) && !h.object.userData.vege && !(h.object instanceof THREE.InstancedMesh); });
        if (hit && (hit.object.userData.revet || hit.point.y < 0.7 || hit.point.y > 1.0)) out.push(`苏堤堤面 ${x.toFixed(1)},${z.toFixed(1)}：${hit.object.userData.revet ? '打到驳岸墙' : '高度 ' + hit.point.y.toFixed(2)}`);
      }
      return out;
    };
    // 堤上两排柳树（[推测]：西湖各堤都是桃柳，1912 明信片里桥头有树），间距约 10 米、交替两侧
    const line = cwLine; // Y3-1：起点已退到苏堤边上，树不会种到苏堤堤面上
    let k = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (let s = 4; s < L; s += 10, k++) {
        const sg = k % 2 ? 1 : -1, x = ax + ((bx - ax) * s) / L + nx * 3.2 * sg, z = az + ((bz - az) * s) / L + nz * 3.2 * sg;
        const { trunk, leaves } = buildTree(SHAPES.willow, 620 + k);
        const tree = new THREE.Group();
        if (trunk) tree.add(new THREE.Mesh(trunk, barkMaterial()));
        tree.add(new THREE.Mesh(leaves, leafMaterial()));
        tree.position.set(x, cw.height - 0.05, z);
        tree.scale.setScalar(0.75 + (k % 3) * 0.1);
        tree.rotation.y = k * 1.3;
        scene.add(tree);
      }
    }
  }

  return { huagangGrp, yudaiGrp };
  }, (r) => ({ huagangGrp, yudaiGrp } = r));
  let { HX } = await seg('湖心亭、阮公墩', async () => {
  // 湖心亭、阮公墩（12-03 用户审过设计稿 design/huxin.html："放进 3D 大图吧"）：模型原来的两个岛是今天的大小（OSM，1982、1991–93 年扩过），
  // 整个压到水下 1.5 米（岛外 15 米内也压，免得 12.5 米格子的斜面露出水面），再放按 1937 年面积缩小的两个岛；岛上和周围的随机树缩成 0（T03）
  const HX = huxinData as unknown as HuxinData;
  // 先建两个岛（只用岛的数据和材质，不读地形），中间可以让帧；压地形、清树、放进场景在后面一起做，让出的帧看不到半成品（12-10 加载停顿）
  const hx = createHuxinting(HX, { stone: bridgeMats.deck, ground: terrain.mesh.material as THREE.Material });
  await bgSlice();
  {
    const tPos = terrain.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, tMeta = terrain.meta;
    const oldIsl = [HX.huxin.center, HX.ruangong.center].map((c) => geo.lake.inner.find((r) => { const n = r.length; const cx = r.reduce((a, p) => a + p[0], 0) / n, cz = r.reduce((a, p) => a + p[1], 0) / n; return Math.hypot(cx - c[0], cz - c[1]) < 30; }) as [number, number][] | undefined);
    const zones = oldIsl.map((r, k) => { const c = k ? HX.ruangong.center : HX.huxin.center; const R = r ? Math.max(...r.map(([x, z]) => Math.hypot(x - c[0], z - c[1]))) : 60; return { c, R: R + 15 }; });
    let n = 0;
    for (const { c, R } of zones) for (let j = Math.floor((c[1] - R - tMeta.z0) / tMeta.cell); j <= Math.ceil((c[1] + R - tMeta.z0) / tMeta.cell); j++) for (let i = Math.floor((c[0] - R - tMeta.x0) / tMeta.cell); i <= Math.ceil((c[0] + R - tMeta.x0) / tMeta.cell); i++) {
      const k = j * tMeta.nx + i;
      if (Math.hypot(tPos.getX(k) - c[0], tPos.getZ(k) - c[1]) <= R && tPos.getY(k) > -1.5) { tPos.setY(k, -1.5); n++; }
    }
    if (n) { tPos.needsUpdate = true; recomputeTerrainNormals(terrain.mesh.geometry); }
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3(); let hid = 0;
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4); if (zones.some(({ c, R }) => Math.hypot(v.x - c[0], v.z - c[1]) <= R)) { o.setMatrixAt(i, zero); ch = true; hid++; } }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
    const rg = createRuangongdun(HX, { stone: bridgeMats.deck, ground: terrain.mesh.material as THREE.Material }); // 地面用全场地形材质（草地 / 泥地贴图）
    scene.add(hx, rg);
    console.log('[湖心亭] 压低格点', n, '清树', hid, '湖心亭树', hx.userData.trees);
  }

  return { HX };
  }, (r) => ({ HX } = r));
  HX ??= huxinData as unknown as HuxinData; // 手机上湖心亭挪到后面补时，标签位置先按数据放（和补出来的一样，都是这份数据）
  const LIUHE = { x: -1961.3, z: 6957.5 };
  const liuheY = terrain.heightAt(LIUHE.x, LIUHE.z);
  await seg('六和塔', async () => {
  // 六和塔（12-03 用户审过样板 design/liuhe.html："可以，画到 3D 大图上吧"）：月轮山半坡，OSM way 159184108 的位置，一面朝南对江。
  // 塔基顶面取塔心地面高；半径 19 米内的地形格点整平到塔基下面（西边挖、东边填），19–36 米顺回原坡；随机树：塔基外 7 米内缩成 0，顺坡区的跟着地面挪（T03）
  {
    const tPos = terrain.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, tMeta = terrain.meta;
    const R1 = 19, R2 = 36, flatY = liuheY - 0.05;
    const lh = (x: number, z: number, h0: number) => { const d = Math.hypot(x - LIUHE.x, z - LIUHE.z); if (d >= R2) return h0; if (d <= R1) return flatY; const t = (d - R1) / (R2 - R1), s2 = t * t * (3 - 2 * t); return flatY + (h0 - flatY) * s2; };
    let n = 0;
    for (let j = Math.floor((LIUHE.z - R2 - tMeta.z0) / tMeta.cell); j <= Math.ceil((LIUHE.z + R2 - tMeta.z0) / tMeta.cell); j++) for (let i = Math.floor((LIUHE.x - R2 - tMeta.x0) / tMeta.cell); i <= Math.ceil((LIUHE.x + R2 - tMeta.x0) / tMeta.cell); i++) {
      const k = j * tMeta.nx + i, y0 = tPos.getY(k), y1 = lh(tPos.getX(k), tPos.getZ(k), y0);
      if (Math.abs(y1 - y0) > 0.01) { tPos.setY(k, y1); n++; }
    }
    if (n) { tPos.needsUpdate = true; recomputeTerrainNormals(terrain.mesh.geometry); }
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3(); let hid = 0, moved = 0;
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
        const d = Math.hypot(v.x - LIUHE.x, v.z - LIUHE.z);
        if (d >= R2) continue;
        if (d < 24) { o.setMatrixAt(i, zero); ch = true; hid++; continue; }
        const h0 = terrain.heightAt(v.x, v.z), dy = lh(v.x, v.z, h0) - h0;
        if (Math.abs(dy) > 0.02) { m4.elements[13] += dy; o.setMatrixAt(i, m4); ch = true; moved++; }
      }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
    const pg = createLiuhePagoda({ base: { below: 3 } });
    pg.position.set(LIUHE.x, liuheY, LIUHE.z); // 原点 = 塔基底面中心（塔基顶面高出 0.73）
    scene.add(pg);
    console.log('[六和塔] 塔基', liuheY.toFixed(1), '米，通高', (pg.userData.height as number).toFixed(1), '整平格点', n, '清树', hid, '挪树', moved);
  }

  });
  await seg('钱塘江', async () => {
  // 钱塘江（12-03 用户："北岸的东西暂时不做，只画钱塘江。按规矩用和西湖同一套反光倒影的水，但是水的波涛要比西湖猛很多"）：
  // 1937 日本 1:20000 图描的江面（data/features/qiantang.json），水面比西湖低 3 米；同一套 Water（反光、倒影、太阳碎闪），浪大：
  // 法线水平分量 2.2（西湖 0.45）、浪纹尺度 1.6（西湖 6，越小浪越大）、倒影扭曲 3.5（西湖 0.35）、浪走得快一倍。倒影图 512（浪碎，看不出分辨率），镜头离江 6 公里内才更新
  {
    const qt = createQiantang(qiantangData as unknown as QiantangData, { heightAt: terrain.heightAt, terrainMesh: terrain.mesh, meta: terrain.meta, vegGroup, bounds: { x1: 3990, z1: 7990 } });
    scene.add(qt.group);
    const box = qt.bbox;
    // 水色（12-03 用户："钱塘江的颜色你看过没有，江水有这么深蓝吗？"）：含沙的潮水江，浑黄偏灰；本色占 0.8（西湖 0.35；?mud=、?mudcol= 调试），天光倒影压下去
    const RIVER_MUD = new THREE.Color(Number(query.get('mudcol') ? '0x' + query.get('mudcol') : 0x8c8a66)); // 浅黄灰（12-03 v2 9a8858 用户嫌太黄；更早试过 6b5a3e 太暗发紫、a89462 太淡）
    const river = createCanalWater(qt.waterPos, { normals, sunDir: atmo.sunDir, waterColor: RIVER_MUD, layer: 0, tex: 1024, hide: [water.mesh], near: (p) => query.get('rmir') !== '0' && box.distanceToPoint(p) < 6000, // ?rmir=0 关掉钱塘江倒影（测帧率用）
      rough: { normalXZ: 2.2, size: 1.6, distortion: Number(query.get('rdist') ?? 1.5), speed: 1.0, body: Number(query.get('mud') ?? 0.6), shade: query.get('shade') !== '0', refl: Number(query.get('refl') ?? 0.5) } });
    river.name = '钱塘江水面';
    scene.add(river);
    water.hideInReflection.push(river);
    water.extraUpdate.push(river.userData.update);
    console.log('[钱塘江] 岸线', Math.round(qt.group.userData.bankLen), '米，压低格点', qt.group.userData.terrainChanged, '清树', qt.group.userData.vegHidden);
  }

  });
  await seg('六和塔上山路', async () => {
  // 六和塔上山石阶路（12-03 用户："六和塔是不是有一条小路从江边一直到塔下面？"→ 考证后"改"）：1891 Moule 照片里从江边之字形绕上山坡到塔脚的石砌台阶路，
  // 路边一段段挡土墙（景点卡 docs/research/六和塔.md 第 14 节）。走法 [推测]：塔基东南出来，往西南斜下 → 折回东北 → 折向西南 → 下到江边，每段顺坡斜着走。
  // 要在钱塘江、六和塔两处改完地形以后做（按地形网格当前的高度铺）
  {
    const tg = terrain.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, tm = terrain.meta;
    const meshY = (x: number, z: number) => { // 按地形网格的三角形插值（data 里的 heightAt 不知道运行时改过的地形）
      const fx = (x - tm.x0) / tm.cell, fz = (z - tm.z0) / tm.cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
      const a = j * tm.nx + i, b = a + 1, d = a + tm.nx, e = d + 1, ya = tg.getY(a), yb = tg.getY(b), yd = tg.getY(d), ye = tg.getY(e);
      return u + v <= 1 ? ya + (yb - ya) * u + (yd - ya) * v : ye + (yd - ye) * (1 - u) + (yb - ye) * (1 - v);
    };
    const W: [number, number][] = [[-1952, 6980], [-1985, 7050], [-1925, 7065], [-1965, 7100], [-1946, 7113]];
    // 路面高：路中线和两边各 1 米取最高（横坡上条石不埋进上坡一侧）；每段先按 0.5 米取点
    const line: [number, number, number][] = [];
    for (let k = 1; k < W.length; k++) { const [ax, az] = W[k - 1], [bx, bz] = W[k], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 0.5); for (let q = k === 1 ? 0 : 1; q <= n; q++) { const t = q / n; line.push([ax + (bx - ax) * t, az + (bz - az) * t, k]); } }
    const roadY = (x: number, z: number) => Math.max(meshY(x, z), meshY(x + 1, z), meshY(x - 1, z), meshY(x, z + 1), meshY(x, z - 1), -2.6);
    const path = createStonePath([W], 1.6, (x, z) => roadY(x, z), bridgeMats.deck);
    if (path) { path.name = '六和塔上山石阶路'; scene.add(path); }
    // 挡土墙：下坡一侧，路面比路外 1.6 米处的地面高 0.4 米以上的地方，每 1 米一段（首尾搭 0.1 米），从地面下 0.3 米砌到和路面齐平
    // （第一稿每 2 米一段、墙顶高出路面 0.25 米，高低错落像城墙垛口）
    const wallG: THREE.BufferGeometry[] = [];
    for (let q = 0; q + 2 < line.length; q += 2) {
      if (line[q][2] !== line[q + 2][2]) continue; // 转角处不砌（两段方向不同）
      const [x0, z0] = line[q], [x1, z1] = line[q + 2], dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1, px = -dz / L, pz = dx / L;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, ry = roadY(mx, mz);
      const gl = meshY(mx + px * 1.6, mz + pz * 1.6), gr = meshY(mx - px * 1.6, mz - pz * 1.6), side = gl < gr ? 1 : -1, g = Math.min(gl, gr);
      if (ry - g < 0.4) continue;
      const top = ry + 0.06, bot = g - 0.3, wx = mx + px * side * 1.0, wz = mz + pz * side * 1.0;
      wallG.push(new THREE.BoxGeometry(L + 0.1, top - bot, 0.45).rotateY(-Math.atan2(dz, dx)).translate(wx, (top + bot) / 2, wz));
    }
    if (wallG.length) { const m = new THREE.Mesh(mergeGeometries(wallG.map((g) => g.toNonIndexed()))!, bridgeMats.wall); m.name = '六和塔上山路挡土墙'; m.castShadow = true; m.receiveShadow = true; scene.add(m); }
    // 随机树：路中线 2.5 米内缩成 0（T03）
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3(); let hid = 0;
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
        if (Math.abs(v.x + 1960) > 60 || Math.abs(v.z - 7045) > 80) continue;
        if (line.some(([x, z]) => Math.hypot(v.x - x, v.z - z) < 2.5)) { o.setMatrixAt(i, zero); ch = true; hid++; }
      }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
    console.log('[六和塔] 上山路', Math.round(line.length * 0.5), '米，挡土墙', wallG.length, '段，清树', hid, '，高差', roadY(...W[0]).toFixed(1), '→', roadY(...W[W.length - 1]).toFixed(1));
  }

  });
  const qwD = qianwangciData as unknown as QianwangciData & { placement: { x: number; z: number; inward: [number, number]; north: [number, number] } };
  const qwP = qwD.placement, QW_FLOOR = 2.3;
  const qwX0 = Math.min(...qwD.wall.path.map((q) => q[0])), qwX1 = Math.max(...qwD.wall.path.map((q) => q[0]));
  const qwZ0 = Math.min(...qwD.wall.path.map((q) => q[1])), qwZ1 = Math.max(...qwD.wall.path.map((q) => q[1]));
  const qwLocal = (x: number, z: number) => { const dx = x - qwP.x, dz = z - qwP.z; return [dx * qwP.north[0] + dz * qwP.north[1], dx * qwP.inward[0] + dz * qwP.inward[1]] as const; };
  const qwWorld = (X: number, Z: number) => [qwP.x + X * qwP.north[0] + Z * qwP.inward[0], qwP.z + X * qwP.north[1] + Z * qwP.inward[1]] as const;
  const qwDist = (x: number, z: number) => { const [X, Z] = qwLocal(x, z); return Math.hypot(Math.max(qwX0 - X, 0, X - qwX1), Math.max(qwZ0 - Z, 0, Z - qwZ1)); };
  const qwBefore = new Map<number, number>();
  const tMeta = terrain.meta, tPos = (terrain.mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
  /** 地形网格上的精确高度（按网格实际三角形：每格 a-d-b、b-d-e 两个三角形，见 scene/terrain.ts）。双线性和三角形面最多差几十厘米，放路面石板要用这个 */
  const terrainExact = (x: number, z: number) => {
    const fi = (x - tMeta.x0) / tMeta.cell, fj = (z - tMeta.z0) / tMeta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
    const k = j * tMeta.nx + i, a = tPos.getY(k), b = tPos.getY(k + 1), dd = tPos.getY(k + tMeta.nx), e = tPos.getY(k + tMeta.nx + 1);
    return u + w <= 1 ? a + u * (b - a) + w * (dd - a) : e + (1 - u) * (dd - e) + (1 - w) * (b - e);
  };
  /** 改过以后的地形网格高度（双线性；orig = 压之前） */
  const meshHeight = (x: number, z: number, orig = false) => {
    const fi = (x - tMeta.x0) / tMeta.cell, fj = (z - tMeta.z0) / tMeta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
    const at = (ii: number, jj: number) => { const k = jj * tMeta.nx + ii; return orig ? qwBefore.get(k) ?? tPos.getY(k) : tPos.getY(k); };
    return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
  };
  let { liulangGrp, qianwangci } = await seg('柳浪闻莺', async () => {
  // 钱王祠（表忠观，约 1915；2026-12-03 设计稿 design/qianwangci.html 审过后放进主地图；考据 docs/research/钱王祠.md）：
  // 按 1928 年 1:5000 图。原点 = 柳浪闻莺的祠门，Z 沿中轴往里（东南偏东），X 往北。院子整平到门口高（地面约 2.3 米），
  // 院墙外一圈 12.5 米同高，再往外每米最多升 0.3 米接回原地形（同白云庵，不出陡坎）。运行时压地形，不改高度图
  {
    const cs = [qwWorld(qwX0, qwZ0), qwWorld(qwX1, qwZ0), qwWorld(qwX1, qwZ1), qwWorld(qwX0, qwZ1)], M = 40;
    const xa = Math.min(...cs.map((c) => c[0])) - M, xb = Math.max(...cs.map((c) => c[0])) + M, za = Math.min(...cs.map((c) => c[1])) - M, zb = Math.max(...cs.map((c) => c[1])) + M;
    let n = 0;
    for (let j = Math.floor((za - tMeta.z0) / tMeta.cell); j <= Math.ceil((zb - tMeta.z0) / tMeta.cell); j++) for (let i = Math.floor((xa - tMeta.x0) / tMeta.cell); i <= Math.ceil((xb - tMeta.x0) / tMeta.cell); i++) {
      const k = j * tMeta.nx + i, x = tPos.getX(k), z = tPos.getZ(k), d = qwDist(x, z);
      const lim = d < 1 ? QW_FLOOR - 0.4 : QW_FLOOR - 0.1 + 0.3 * Math.max(0, d - 12.5); // 院里压到铺地下 0.43、墙外一圈低于铺地 0.13（12-03 用户：地砖闪烁；Z01 至少错开 5 厘米）
      if (tPos.getY(k) > lim) { qwBefore.set(k, tPos.getY(k)); tPos.setY(k, lim); n++; }
    }
    if (n) { tPos.needsUpdate = true; recomputeTerrainNormals(terrain.mesh.geometry); }
    // 随机树：院子里和院墙外 3 米缩成 0（只缩不删，T03）；压低的坡上的树跟着往下挪
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3();
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
        if (v.x < xa || v.x > xb || v.z < za || v.z > zb) continue;
        if (qwDist(v.x, v.z) < 3) { o.setMatrixAt(i, zero); ch = true; continue; }
        const dy = meshHeight(v.x, v.z) - meshHeight(v.x, v.z, true);
        if (dy < -0.02) { m4.elements[13] += dy; o.setMatrixAt(i, m4); ch = true; }
      }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
  }
  const qianwangci = createQianwangci(qwD, { stone: bridgeMats.deck });
  qianwangci.position.set(qwP.x, QW_FLOOR, qwP.z);
  qianwangci.rotation.y = Math.atan2(qwP.inward[0], qwP.inward[1]); // 本地 +Z → 中轴往里，+X → 北
  scene.add(qianwangci);
  let liulangGrp: THREE.Group | null = null;
  // 柳浪闻莺（12-03）：钱王祠门前临湖一带——功德坊、方池、石板道、御碑亭、柳树（docs/research/柳浪闻莺.md）；钱王祠本身见上面
  await prebuildTaihu(liulangRocks);
  {
    const ll = createLiulang(liulangData as unknown as LiulangData, { heightAt: (x, z) => meshHeight(x, z), stone: bridgeMats.deck, skipQianwangci: true, treeSkip: (x, z) => qwDist(x, z) < 4, deferTrees: true });
    liulangGrp = ll;
    qianwangci.traverse((o) => o.layers.enable(CITY_REFLECT)); // 方池里映出山门、院墙、树（12-03 用户：水池要反光倒影；原来漏了钱王祠这组）
    scene.add(ll);
    // 方池水面：西湖同一套水（反光 + 倒影），一面镜子只画 CITY_REFLECT 图层；坊、树、池岸、天空打开这个图层（构件库"总规矩"）
    const pw = ll.userData.pondWaterPos as number[];
    const [cx, cz] = ll.userData.center as [number, number];
    ll.traverse((o) => o.layers.enable(CITY_REFLECT));
    atmo.sky.layers.enable(CITY_REFLECT);
    const pond = createCanalWater(pw, { normals, sunDir: atmo.sunDir, waterColor: WATER, layer: CITY_REFLECT, near: (p) => p.y < 200 && Math.hypot(p.x - cx, p.z - cz) < 300 });
    pond.name = '柳浪闻莺方池水面';
    scene.add(pond);
    water.hideInReflection.push(pond);
  }
  return { liulangGrp, qianwangci };
  }, (r) => ({ liulangGrp, qianwangci } = r));
  // 杭州城（1915 年前后，C 类背景）第 1 步：城墙、城门、城内地面（data/geo/city-1915.json；2026-12-02 用户：先勾勒范围和街道，不急着上房屋）
  // 分阶段出图（12-03 加载优化）：默认西湖、景点先出来、能拖动，杭州城在后面分段生成（每段之间让出主线程画一帧）；
  // 视频逐帧出片（?demo）和 ?nostage 一口气生成，顺序和原来一样
  const stageCity = !query.has('demo') && !query.has('nostage');
  /** 城里各处的调度钩子（?stream，2026-12-07）：want 返回用户点的那处（先做它），onItem 报进度 */
  type CityHooks = { want?: () => string | null; onItem?: (name: string, k: number, n: number) => void; onDone?: (name: string) => void; onBase?: () => void; onAdded?: () => void };
  const buildCityStage = async (yieldFn?: () => Promise<void>, hooks?: CityHooks) => {
    const hshMod = import('./landmarks/huanshaPlace'); hshMod.catch(() => {}); // 浣纱河两岸的代码：开始生成城时才下载（首屏、手机不带），城的底子还要算两秒，到用时已经下好
    const cityWall = (bridgeMats.wall as THREE.MeshStandardMaterial).clone();
    cityWall.color.multiplyScalar(0.85); // 城砖、条石比桥石旧、暗一点
    // 西湖外环（面积最大的那个环）：河岸带不铺进湖
    const lakeRing = geo.lake.outer.reduce((a, r) => (r.length > a.length ? r : a), geo.lake.outer[0]) as [number, number][];
    const inLake = pip(lakeRing); // 点在西湖里：分带加速（原来每次过 1,197 条边，加载时 3.3 秒），结果逐位相同（geo/pip.ts）
    const cityWallTop = (bridgeMats.deck as THREE.MeshStandardMaterial).clone();
    cityWallTop.color.multiplyScalar(0.85); cityWallTop.side = THREE.DoubleSide; // 城墙顶：桥面那张铺地条石，和城墙一样旧暗一点
    hooks?.onBase?.(); // 城的底子（城墙、河道、街巷、院落）约 3 秒，先报一句
    const cityCtx = ['nohubin', 'nows', 'nohxy', 'nogl', 'nohqy', 'nocz', 'norail'].filter((k) => query.has(k)).join(','); // 网址里影响杭州城布局的开关
    const cityTape = await (async () => {
      if (query.get('cityplan') === 'record') return new PlanTape('record');
      const f = await preCityPlan;
      if (!f) return undefined;
      if (f.key !== __CITY_PLAN_KEY__) { console.log('[杭州城] 布局记录是别的代码版本录的，现算'); return undefined; }
      if (f.ctx !== cityCtx) { console.log('[杭州城] 布局记录录的时候网址开关不一样，现算'); return undefined; }
      return new PlanTape('replay', f);
    })();
    const city = await createCity(cityData as unknown as CityData, { yieldFn, heightAt: vegHeightAt, wallMat: cityWall, wallTopMat: cityWallTop, terrainMeta: terrain.meta, terrainMesh: terrain.mesh, inLake, reserve: joinReserve(query.has('nohubin') ? undefined : hubinReserve(terrain.heightAt), query.has('nows') ? undefined : wushanReserve(terrain.heightAt), query.has('nohxy') ? undefined : huxueyanReserve(), query.has('nogl') ? undefined : gulouReserve(), query.has('nohqy') ? undefined : huqingyuReserve(), query.has('nocz') ? undefined : chengzhanReserve(), query.has('norail') ? undefined : railwayReserve(cityData as unknown as Parameters<typeof railwayReserve>[0])), laneAvoid: (x, z) => (!query.has('nohqy') && inHuqingyu(x, z)) || (!query.has('nocz') && inChengzhan(x, z, 2)) || (!query.has('norail') && inRailway(cityData as unknown as Parameters<typeof inRailway>[0], x, z)), wallBreaks: query.has('norail') ? undefined : railwayWallBreaks(cityData as unknown as Parameters<typeof railwayWallBreaks>[0]), lakeRings: geo.lake.outer as [number, number][][], canalWater: water.calmMaterial(), innerWaterExternal: true, roadTex: { dirt: cwTex.dirt, dirtNormal: cwTex.dirtNormal, worn: cwTex.worn }, tape: cityTape }); // 原始地面高：河道格子挖下去了，城墙、城门、地面按原来的高度放
    scene.add(city);
    hooks?.onAdded?.(); // 城的底子放进场景了：电脑上这时才拿掉简化的城（12-11 第 7 步，第三方：等的时候东岸别空着）
    citySurfaceAt = city.userData.surfaceAt;
    // 武林门换专门的城楼（2026-12-14 用户："我要尽快拿到 3D 的那个模型"）：通用城门的城台、门扇照用（尺寸同设计稿），只把通用城楼藏掉、换上 design/wulinmen.html 的城楼和藤草。
    // 杭州城的底稿不动（改底稿会让全城院落重排）。门还在原来的位置，按 1937 图挪位置另做。?nowlm 用回通用城楼
    if (!query.has('nowlm')) {
      const g0 = city.getObjectByName('武林门'), gi = g0?.userData.gate as { y0: number; top: number; out: number } | undefined;
      if (g0 && gi) {
        for (const ch of g0.children) if (ch instanceof THREE.Group) ch.visible = false; // 通用城楼（createHall 的组）
        const wl = createWulinmen({ wallMat: cityWall, towerOnly: true });
        wl.position.y = gi.y0; wl.rotation.y = gi.out > 0 ? 0 : Math.PI; /* 设计稿 +x 是城外 */ g0.add(wl);
        wl.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; } });
        // 城外一片（设计稿 7–9：牌坊、岸地上的旧房和木板楼、河埠头、草棚晾衣、竹排、过河路边几间房、出城土路）。2026-12-14 用户："你直接改在 3D 大图上"。
        // 按主地图的护城河摆：岸地 = 城墙外皮到河岸，房子坐在原来的地面上（不动地形），出城土路用城里巷子的材质，房子墙色同城里院落
        const mo = (gi as { moat?: { wIn: number; wOut: number; end: number; bot: number; dir: [number, number] } }).moat;
        if (mo && !query.has('nowlmout')) {
          // 地面高：离线地形和城的地面 G′ 取高的（不打射线：第一版在整张地形网格上打了一百来次射线，开着城外一片时有一帧卡了近 10 秒）
          g0.updateMatrixWorld(true);
          const tmp = new THREE.Object3D(); tmp.rotation.y = wl.rotation.y; g0.add(tmp); tmp.updateMatrixWorld(true); // 设计页坐标（x 城外、z 沿墙）→ 世界：同城楼的转法
          const toWorld = (x: number, z: number) => tmp.localToWorld(new THREE.Vector3(x, 0, z));
          const Gc = city.userData.groundAt as ((a: number, b: number) => number) | undefined;
          const groundAt = (x: number, z: number) => { const w = toWorld(x, z); return Math.max(terrain.heightAt(w.x, w.z), Gc ? Gc(w.x, w.z) : -Infinity); };
          const mc = toWorld((mo.wIn + mo.wOut) / 2, 0), wy = Math.max((Gc ? Gc(mc.x, mc.z) : groundAt(mo.wIn, 0)) - 1.5, 0.06); // 护城河水面：同 city.ts（G′ − 1.5，不低于 0.06）
          const outG = createWulinmenOutside({ wallMat: cityWall, berm: [mo.bot / 2 + 1, mo.wIn], across: mo.end, waterY: wy, groundAt,
            roadMat: (city.userData.streets as { dirtMaterial?: THREE.Material } | undefined)?.dirtMaterial /* 城里巷子那份土路材质（路上给了顶点色和米制贴图坐标） */, houseWall: '#dcd7cc', houseAged: 0.45 });
          g0.remove(tmp);
          outG.rotation.y = wl.rotation.y; g0.add(outG);
          outG.traverse((q) => { if (/^(竹排|晾的衣服|河埠头|棚柱晾竿|牌坊斗拱|草棚顶)$/.test(q.name)) { q.userData.noCastShadow = true; q.castShadow = false; } });
          outG.traverse((q) => { if ((q as THREE.Mesh).isMesh) q.layers.set(HOUSE_LAYER); }); // 和城里院落一样只进最近一层级联阴影（12-15 高配：四层都画时帧率掉约两成） // 小件不投影（12-15 普通电脑帧率：每个网格要在主画面、阴影几层、护城河倒影里各画一次）
          outG.traverse((q) => { if (!(q instanceof THREE.Mesh)) return; for (const m of Array.isArray(q.material) ? q.material : [q.material]) if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; } });
          (window as unknown as { __wlmOut: unknown }).__wlmOut = { moat: mo, waterY: wy, group: outG }; // group：测帧率时同一页面里开关对照
          // 门里一小片院落转到和进城的石板路平行（12-14 用户："城墙后面至少在一个局部区域里面，它应该按照武林门通出来的这条石头路来排布，而不是跟另外一条路平行"）。
          // 不重新生成（会全城重排）：院落、小屋是 InstancedMesh，同一个院落在墙、瓦、门、院子几块里矩阵一样；在这一片里的，原地绕自己中心转到最近的"顺路"朝向
          const [dx0, dz0] = mo.dir, gx = g0.position.x, gz = g0.position.z, phi = Math.atan2(dx0, dz0), q90 = Math.PI / 2;
          const inZone = (x: number, z: number) => { const rx = x - gx, rz = z - gz, along = -(rx * dx0 + rz * dz0), lat = rx * dz0 - rz * dx0; return along > 6 && along < 75 && Math.abs(lat) < 55; };
          const mt = new THREE.Matrix4(), pp = new THREE.Vector3(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(), eu = new THREE.Euler();
          const IM: THREE.InstancedMesh[] = [];
          city.traverse((q) => { if (q instanceof THREE.InstancedMesh && /^(院落|凉棚|小庙|木板屋|临路小门)/.test(q.name)) IM.push(q); });
          // 第一遍：这一片里每个院落（按中心位置认，同一个院落各块矩阵一样）的占地 = 各块几何外框的并（局部坐标）
          const keyOf = (v: THREE.Vector3) => `${Math.round(v.x * 10)},${Math.round(v.z * 10)}`;
          const foot = new Map<string, { x0: number; x1: number; z0: number; z1: number; m: THREE.Matrix4 }>();
          for (const q of IM) {
            if (q.name === '临路小门') continue;
            if (!q.geometry.boundingBox) q.geometry.computeBoundingBox();
            const bb = q.geometry.boundingBox!;
            for (let k = 0; k < q.count; k++) {
              q.getMatrixAt(k, mt); mt.decompose(pp, qq, sc); if (!inZone(pp.x, pp.z)) continue;
              const key = keyOf(pp), f = foot.get(key);
              if (f) { f.x0 = Math.min(f.x0, bb.min.x); f.x1 = Math.max(f.x1, bb.max.x); f.z0 = Math.min(f.z0, bb.min.z); f.z1 = Math.max(f.z1, bb.max.z); }
              else foot.set(key, { x0: bb.min.x, x1: bb.max.x, z0: bb.min.z, z1: bb.max.z, m: mt.clone() });
            }
          }
          // 第二遍：转过以后压到路的院落不转（12-14 用户："转转的房子太多了，把压路的房子都转回来"）。路 = 城里所有街巷（含进城石板路），占地每 1 米取点，离路中线 < 半宽 + 0.3 就算压路
          const roads = ((city.userData.streets as { roads?: { width: number; pts: [number, number][] }[] } | undefined)?.roads ?? [])
            .filter((r) => r.pts.some(([x, z]) => Math.hypot(x - gx, z - gz) < 220));
          const segD = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); return Math.hypot(ax + t * dx - x, az + t * dz - z); };
          const onRoad = (x: number, z: number) => roads.some((r) => { for (let k = 1; k < r.pts.length; k++) if (segD(x, z, r.pts[k - 1][0], r.pts[k - 1][1], r.pts[k][0], r.pts[k][1]) < r.width / 2 + 0.3) return true; return false; });
          // 用户点名不转的（12-15：土巷边一列三个院落，靠石板路口的那个保持转正，后面两个转回原样）。城布局录在 city-plan.json，位置不变
          const KEEP: [number, number][] = [[424.8, -1272.9], [428.3, -1293.3]];
          const newYaw = new Map<string, number>(); let kept = 0;
          for (const [key, f] of foot) {
            f.m.decompose(pp, qq, sc); eu.setFromQuaternion(qq, 'YXZ');
            const y1 = phi + Math.round((eu.y - phi) / q90) * q90; if (Math.abs(y1 - eu.y) < 0.01) continue;
            const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(eu.x, y1, eu.z, 'YXZ')), m1 = new THREE.Matrix4().compose(pp, q1, sc);
            let hit = false;
            for (let x = f.x0; x <= f.x1 + 1e-6 && !hit; x += Math.max(0.5, (f.x1 - f.x0) / Math.ceil(f.x1 - f.x0))) for (let z = f.z0; z <= f.z1 + 1e-6 && !hit; z += Math.max(0.5, (f.z1 - f.z0) / Math.ceil(f.z1 - f.z0))) { const w = new THREE.Vector3(x, 0, z).applyMatrix4(m1); if (onRoad(w.x, w.z)) hit = true; }
            if (hit || KEEP.some(([x, z]) => Math.hypot(x - pp.x, z - pp.z) < 3)) kept++; else newYaw.set(key, y1);
          }
          let turned = 0;
          const inv = [...newYaw.keys()].map((k) => { const f = foot.get(k)!; return { f, m: f.m.clone().invert() }; }), lp = new THREE.Vector3();
          const doorTurned = (x: number, z: number) => inv.some(({ f, m }) => { lp.set(x, f.m.elements[13], z).applyMatrix4(m); return lp.x > f.x0 - 1 && lp.x < f.x1 + 1 && lp.z > f.z0 - 1 && lp.z < f.z1 + 1; }); // 小门贴在转过的院落原来的墙上才去掉
          for (const q of IM) {
            let ch = false;
            for (let k = 0; k < q.count; k++) {
              q.getMatrixAt(k, mt); mt.decompose(pp, qq, sc);
              if (q.name === '临路小门') { if (doorTurned(pp.x, pp.z)) { mt.makeScale(0, 0, 0); q.setMatrixAt(k, mt); ch = true; } continue; } // 贴在院墙上的临街小门：院落转了它就悬空，转过的院落旁边不要
              if (!inZone(pp.x, pp.z)) continue;
              const y1 = newYaw.get(keyOf(pp)); if (y1 === undefined) continue;
              eu.setFromQuaternion(qq, 'YXZ'); eu.y = y1; qq.setFromEuler(eu); mt.compose(pp, qq, sc); q.setMatrixAt(k, mt); ch = true;
            }
            if (ch) { q.instanceMatrix.needsUpdate = true; q.computeBoundingSphere(); }
          }
          turned = newYaw.size;
          (window as unknown as { __wlmKept: number }).__wlmKept = kept;
          (window as unknown as { __wlmTurn: number }).__wlmTurn = turned;
        }
      }
    }
    (window as unknown as { __cityPlan: unknown }).__cityPlan = cityTape?.mode === 'record' ? cityTape.export(__CITY_PLAN_KEY__, cityCtx) : { used: !!cityTape && !city.userData.tapeFailed, why: !cityTape ? '没有可用的记录' : city.userData.tapeFailed || '' }; // tools/city-plan.mjs 取录好的；平时看用没用上
    // 城里各处先登记、再按顺序做（2026-12-07：?stream 时用户点了哪处，先做哪处；不加开关时照原顺序，每处之前让一帧，同原来）
    const items: { name: string; deps: string[]; run: () => Promise<void>; done: boolean }[] = [];
    const item = (name: string, deps: string[], run: () => Promise<void>) => { items.push({ name, deps, run, done: false }); };
    const runItem = async (it: (typeof items)[number]): Promise<void> => {
      if (it.done) return;
      it.done = true;
      for (const d of it.deps) { const q = items.find((x) => x.name === d); if (q) await runItem(q); }
      await yieldFn?.();
      hooks?.onItem?.(it.name, items.filter((x) => x.done).length, items.length);
      await it.run();
      hooks?.onDone?.(it.name);
    };
    const runItems = async () => { for (;;) { const w = hooks?.want?.(); const next = (w ? items.find((x) => x.name === w && !x.done) : undefined) ?? items.find((x) => !x.done); if (!next) break; await runItem(next); } };
    // 胡庆余堂（约 1915；12-06 用户审过 design/huqingyu.html 设计稿 3 后："在 3D main 上找到胡庆余堂的位置，打地基"；看过地基："弄完以后直接在地基上盖房子"）：
    // 门楼、封火墙、鹤颈长廊角亭、营业大厅天井、长生弄、第二进、第三进 [推测]。?nohqy 调试对照
    item('胡庆余堂', [], async () => { if (!query.has('nohqy')) scene.add(placeHuqingyu(city.userData.groundAt as (x: number, z: number) => number)); });
    // 城站（1910 年的城内车站，约 1915；12-06 用户审过 design/chengzhan.html 设计稿 1："你现在在杭州城里面找到正确的位置，先把这个地基打好，包括铁路后面的位置都找对"）：
    // 第一步只打地基（广场、花坛绿篱、站房石台基和石阶、站台、道床），城里院落、巷子让开站房广场和铁路带（chengzhanReserve）。?nocz 调试对照
    // 12-06 地基第二版贴城墙后用户："可以，你现在把城站火车站直接造好，然后并入到 main branch 吧"——放全套（站房、钟楼、匾、钟面、花坛树），?czbase 只看地基。铁轨只铺站台前后一段，全线以后再做
    let czY0: number | undefined;
    item('城站', [], async () => { if (!query.has('nocz')) {
      const cz = placeChengzhan({ groundAt: city.userData.groundAt as (x: number, z: number) => number, city, terrainMesh: terrain.mesh, foundation: query.has('czbase'), noTrack: !query.has('norail') }); scene.add(cz); tmark('城站'); czY0 = cz.userData.Y0 as number;
      // 自查：叠面（只查不同网格之间）、城里院落实例落进站房广场和铁路带的个数（应为 0）
      (window as unknown as { __czCheck: () => unknown }).__czCheck = () => {
        const hits = coplanarCheck(cz); const m4 = new THREE.Matrix4(), p = new THREE.Vector3(); const inside: Record<string, number> = {};
        city.traverse((o) => { if (!(o instanceof THREE.InstancedMesh)) return; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); if (Math.abs(m4.elements[0]) + Math.abs(m4.elements[5]) + Math.abs(m4.elements[10]) < 1e-6) continue; p.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld); if (inChengzhan(p.x, p.z, -0.5)) inside[o.name] = (inside[o.name] ?? 0) + 1; } });
        return { coplanar: hits.reduce((s2, h) => s2 + h.pairs, 0), hits: hits.slice(0, 8), inside };
      };
    } });
    // 浣纱河斜桥到狮虎桥约 385 米两岸（2026-12-14，样板 design/huansha.html）：城照原样生成，再藏掉压到的旧房子、换上临河的新房子。?nohsh 对照
    item('浣纱河', [], async () => { if (!query.has('nohsh')) { const { placeHuansha } = await hshMod; const t0 = performance.now(), hsh = await placeHuansha(city, { slice: STREAM ? streamSlice : undefined, reflectLayer: CITY_REFLECT, foundation: query.has('hshbase') }); scene.add(hsh); tmark('浣纱河'); console.log('[浣纱河] ' + Math.round(performance.now() - t0) + ' ms，藏旧院落', hsh.userData.yards, hsh.userData.timing); (window as unknown as { __hsh: unknown }).__hsh = hsh; if (query.has('hshcheck')) (window as unknown as { __hshCheck: unknown }).__hshCheck = hsh.userData.check(coplanarCheck); } });
    // 铁路（1915 沪杭、江墅线杭州段，12-06 railway 分支。用户："新开一个branch，然后在上面按照既定路线铺设铁路，把模型放上去"）：
    // 艮山门站 → 城东贴沙河外 → 清泰门北钢板梁桥跨贴沙河、穿城墙豁口进城 → 贴墙里侧经城站 → 望江门西南出城 → 南星桥站（landmarks/railwayPlace.ts）。?norail 对照
    item('铁路', ['城站'], async () => { if (!query.has('norail')) {
      const rw = await placeRailway({ slice: STREAM ? streamSlice : undefined, city, cityData: cityData as unknown as Parameters<typeof railwayWallBreaks>[0], terrain: { mesh: terrain.mesh, meta: terrain.meta, heightAt: terrain.heightAt }, rawHeightAt: vegHeightAt, vegGroups: [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], czY0 });
      scene.add(rw); tmark('铁路');
      (window as unknown as { __railCheck: () => unknown }).__railCheck = () => { const hits = coplanarCheck(rw); return { coplanar: hits.reduce((s2, h) => s2 + h.pairs, 0), hits: hits.slice(0, 8), info: rw.userData }; };
    } });
    { // 南山路 + 湖滨路涌金段（1913 拆城后在城基上修的碎石马路）、涌金闸、闸前湖湾驳岸（12-03，data/features/nanshanlu.json）
      const nd = nanshanData as unknown as NanshanData;
      const cd = cityData as unknown as CityData;
      const south = cd.wall.find((w) => w.name === '西墙临湖段南（清波门—涌金门）')!.pts as [number, number][];
      const north = cd.wall.find((w) => w.name === '西墙临湖段北（涌金门—钱塘门）')!.pts as [number, number][];
      // 12-06 用户照 1929 年图：南山路不在城基上，在城墙外湖一侧、贴着钱王祠后墙走（nanshanlu.json road.pts）；城墙这一段还在
      const roadSouth = (nd.road.pts ?? south) as [number, number][];
      const line = [...roadSouth, ...north.slice(1, 4)]; // 接到新市场湖滨路南头 (1119.6, 926.2)
      const gAt = city.userData.groundAt as (x: number, z: number) => number;
      const inCanal = (x: number, z: number) => { const sf = citySurfaceAt(x, z); return Number.isFinite(sf) && sf < gAt(x, z) - 1; }; // surfaceAt 在城墙圈里的河上返回 G′ − 1.5、圈外返回 −∞（不是河）
      const canalEdgeDist = (x: number, z: number) => { let best = Infinity; for (const cq of cd.canals ?? []) { const w = (cq.width ?? 8) / 2; for (let k = 1; k < cq.pts.length; k++) { const [ax, az] = cq.pts[k - 1], [bx, bz] = cq.pts[k], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z) - w); } } return best; };
      // 钱王祠后门甬道（世界坐标折线）：行道柳让开 4 米
      const qwApproach = (qwD.backGate?.approach.lines ?? []).map((ln) => ln.map(([X, Z]) => [...qwWorld(X, Z)] as [number, number]));
      const nearApproach = (x: number, z: number) => qwApproach.some((ln) => ln.some((p, k) => { if (!k) return false; const [ax, az] = ln[k - 1], dx = p[0] - ax, dz = p[1] - az, l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); return Math.hypot(ax + t * dx - x, az + t * dz - z) < 4; }));
      let road!: ReturnType<typeof createNanshanRoad>, gate!: [number, number], shore!: ReturnType<typeof createSmoothShore>;
      item('南山路', [], async () => {
      road = createNanshanRoad(line, nd, { treeSkip: nearApproach, heightAt: terrain.heightAt, groundAt: gAt, terrainMesh: terrain.mesh, terrainNX: terrain.meta.nx, vegGroup, stone: bridgeMats.deck, inCanal, canalEdgeDist, cityGround: ([['城内地面', 'lake'], ['河道岸带（城内）', 'city']] as const).flatMap(([nm, lim]) => { const m = city.getObjectByName(nm) as THREE.Mesh | undefined; return m ? [{ mesh: m, lim }] : []; }) });
      scene.add(road.group);
      const hw = nd.road.width / 2;
      // 涌金闸：涌金引水河中线和路临湖边的交点
      const cn = cd.canals!.find((q) => q.name === '涌金引水河')!.pts;
      const [p0, p1] = [cn[0], cn[1]];
      let lo = 0, hi = 1; const P = (t: number): [number, number] => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
      for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (road.offsetAt(...P(m)) < -hw - 0.3) lo = m; else hi = m; }
      gate = P(lo); const dl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      await yieldFn?.(); /* 每处之间让一帧（2026-12-07 小步 7：原来城站到鼓楼连着做，卡 2.5 秒） */ 
      const sluice = createYongjinSluice({ gate, dir: [(p1[0] - p0[0]) / dl, (p1[1] - p0[1]) / dl], through: nd.road.width + 0.6, canalWidth: nd.sluice.canalWidth, canalWater: gAt(gate[0], gate[1]) - 1.5, topY: road.roadYAt(gate[0], gate[1]), stone: bridgeMats.deck });
      scene.add(sluice);
      // 东岸湖岸平滑（12-03 v25 用户选 B：湖滨、柳浪闻莺、南山路一带）：城墙线（湖滨路、南山路中线）城一侧和路上不动
      const wallLine = [...roadSouth, ...north.slice(1)]; // 湖岸平滑以路为界（路东不动）
      const wallOff = (x: number, z: number) => { // 到城墙线的带符号距离，> 0 城一侧
        let bd = Infinity, off = 0;
        for (let k = 1; k < wallLine.length; k++) { const [ax, az] = wallLine[k - 1], [bx, bz] = wallLine[k], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), ex = x - ax - dx * t, ez = z - az - dz * t, d2 = Math.hypot(ex, ez); if (d2 < bd) { bd = d2; off = Math.sign(ex * -dz + ez * dx) * d2; } }
        return off;
      };
      const citySign = Math.sign(wallOff(1000, 1600)) || 1; // 城里一点
      const sd = nd.shore!;
      await yieldFn?.(); /* 每处之间让一帧（2026-12-07 小步 7：原来城站到鼓楼连着做，卡 2.5 秒） */ 
      shore = createSmoothShore({
        box: sd.box, heightAt: terrain.heightAt, landAt: road.heightAt,
        exclude: (x, z) => wallOff(x, z) * citySign > -hw - 0.8 || (!query.has('nohubin') && inHubinPark(x, z, terrain.heightAt)), // 湖滨公园那一段公园自己砌驳岸
        stoneAt: (x, z) => sd.stone.some(([a, b, c2, d2]) => x >= a && x <= b && z >= c2 && z <= d2),
        terrainMesh: terrain.mesh, meta: terrain.meta, stone: bridgeMats.deck, vegGroup,
      });
      if (!query.has('noshore')) scene.add(shore); // ?noshore：调试对照（地形格点、植被照样改了，只是不画岸带和驳岸）
      });
      // 湖滨公园（一至五公园，约 1915；2026-12-05 用户审过 design/hubinpark.html："可以了，加到 3D 原图上面去，然后 merge to main"）：
      // 草坪、条石驳岸和矮墙、码头石阶、新栽小树、山石、砖门垛、乱石边花坛、靠路老树；路东一排木店屋（createShophouse）。?nohubin 调试对照
      item('湖滨公园', ['南山路'], async () => { if (!query.has('nohubin')) { scene.add(await placeHubinParkSliced({ heightAt: terrain.heightAt, groundAt: gAt, terrainMesh: terrain.mesh, city, vegGroups: [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])] }, STREAM ? streamSlice : undefined)); tmark('湖滨公园'); } });
      // 吴山（城隍山）山上民居、大樟树、山顶小庙（约 1915；2026-12-05 用户审过 design/wushan.html 设计稿 4："就可以直接 merge 到 3D 的那个 main branch 了"）：
      // 房子造在整平的地上、四周平滑接回原坡，山上铺 0.5 米局部地面（landmarks/wushanPlace.ts）。?nows 调试对照
      item('吴山', ['南山路'], async () => { if (!query.has('nows')) { scene.add(await placeWushan(terrain, [vegGroup, hillDetGroup].filter((g): g is THREE.Object3D => !!g), { slice: STREAM ? streamSlice : undefined, roads: city.userData.streets?.roads, wallRing: (cityData as unknown as { wall: { pts: [number, number][] }[] }).wall.flatMap((w) => w.pts) })); tmark('吴山'); } });
      // 胡雪岩故居（元宝街，约 1915；2026-12-06 用户审过 design/huxueyan.html 设计稿 5："可以了。去杭州城里找到正确位置，开始打地基，然后并入main"）：
      // 位置照 OSM 轮廓。第一步只打地基（芝园、中轴、东院三块地坪按城里地面各自取平、芝园水池和水、台明、甬道、园地小路、后门台阶井、各门踏步）；
      // 城里院落让开（huxueyanReserve）。12-06 用户："这个地基对吗？如果对，你就开始盖房子，然后merge to main"——放全套（房子、墙、门、假山、树、荷叶），?hxybase 只看地基，?nohxy 调试对照
      item('胡雪岩故居', [], async () => { if (!query.has('nohxy')) {
        const hxyBase = query.has('hxybase');
        if (!hxyBase) await prebuildTaihu(huxueyanRocks()); // 假山太湖石后台先算（P05）
        const hxy = createHuxueyan(gAt, undefined, { foundation: hxyBase });
        hxy.traverse((o) => o.layers.enable(CITY_REFLECT)); atmo.sky.layers.enable(CITY_REFLECT); // 芝园池里映出假山、墙、天
        scene.add(hxy);
        { // 城里地面、河道岸带在芝园池子范围里（外放 1.5 米）的顶点压到池底以下，不从水面冒出来（12-06）
          const pd = hxy.userData.pond as { poly: [number, number][]; bed: number }, P = pd.poly;
          const inP = (x: number, z: number) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
          const bx0 = Math.min(...P.map((q) => q[0])) - 3, bx1 = Math.max(...P.map((q) => q[0])) + 3, bz0 = Math.min(...P.map((q) => q[1])) - 3, bz1 = Math.max(...P.map((q) => q[1])) + 3; // 池子外接框粗筛
          const near = (x: number, z: number) => inP(x, z) || [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([dx, dz]) => inP(x + dx, z + dz));
          // 城里街巷（自动生成的弄、泥路、石板路）穿过故居墙里的段：顶点压到地坪下面（12-06 主地图截图：一条泥路斜穿芝园和池子）
          const lowY = Math.min(...Object.values(hxy.userData.floors as Record<string, number>)) - 1;
          city.traverse((o) => { if (!(o instanceof THREE.Mesh) || !/路|弄|街/.test(o.name)) return; const pa = o.geometry.getAttribute('position') as THREE.BufferAttribute; let n = 0;
            for (let k = 0; k < pa.count; k++) { const x = pa.getX(k), z = pa.getZ(k); if (hxyInside(x, z, 0)) { pa.setY(k, Math.min(pa.getY(k), lowY)); n++; } }
            if (n) { pa.needsUpdate = true; o.geometry.computeBoundingSphere(); console.log('[胡雪岩故居] 压低街巷', o.name, n); } });
          city.traverse((o) => { if (!(o instanceof THREE.Mesh) || !['城内地面', '河道岸带（城内）'].includes(o.name)) return; const pa = o.geometry.getAttribute('position') as THREE.BufferAttribute; let n = 0;
            for (let k = 0; k < pa.count; k++) { const x = pa.getX(k), z = pa.getZ(k); if (x > bx0 && x < bx1 && z > bz0 && z < bz1 && near(x, z)) { pa.setY(k, Math.min(pa.getY(k), pd.bed - 0.3)); n++; } }
            if (n) { pa.needsUpdate = true; o.geometry.computeBoundingSphere(); } });
        }
        for (const w of hxy.userData.waters as { tris: number[]; color: string; rough: Parameters<typeof createCanalWater>[1]['rough'] }[]) {
          const pond = createCanalWater(w.tris, { normals, sunDir: atmo.sunDir, waterColor: new THREE.Color(w.color), layer: CITY_REFLECT, near: (p) => p.y < 200 && Math.hypot(p.x - 2000, p.z - 2360) < 300, rough: w.rough });
          pond.name = '胡雪岩故居芝园水面'; scene.add(pond); water.hideInReflection.push(pond);
        }
        tmark('胡雪岩故居');
      } });
      // 鼓楼（镇海楼，约 1915；2026-12-06 用户审过 design/gulou.html v3："那你把鼓楼的地基画在 3D 图上。而且中间是要穿过御街"）：
      // 城台骑在模型的御街（城里石板路）上，门洞对着路中心（主地图里射线量过）；城台、门洞路面、西侧上台石阶、台上白楼、东西两侧垛墙；城里院落让开。?glbase 只看地基，?nogl 对照
      item('鼓楼', [], async () => { if (!query.has('nogl')) { const gl = createGulou(gAt, undefined, { foundation: query.has('glbase') }); scene.add(gl); tmark('鼓楼'); } }); /* 12-06 用户："并拢之后，你就直接把房子做上去，然后合到 main"——放全套，?glbase 只看地基 */
      await runItems();
      // 柳浪闻莺：岸带铺在它上面、岸边地形压到了水下，石板道和树按最终地面重新落地，再沿湖岸种一排柳树（12-03 用户："钱王祠前的路断了""几棵树在水里""没有很多柳树"）
      if (liulangGrp) {
        const llg = liulangGrp, band = query.has('noshore') ? null : (shore.getObjectByName('湖岸岸带') as THREE.Mesh | undefined);
        // 岸带按 0.5 米格子栅格化（只取柳浪闻莺一带），topAt = 地形网格三角形和岸带两者取高
        const BX0 = 420, BZ0 = 1560, BC = 0.5, BW = 480, BH = 640, bandH = new Float32Array(BW * BH).fill(-Infinity);
        if (band) {
          const bp = band.geometry.getAttribute('position') as THREE.BufferAttribute, bi = band.geometry.getIndex();
          const nTri = (bi ? bi.count : bp.count) / 3, vi = (t: number) => (bi ? bi.getX(t) : t);
          for (let t = 0; t < nTri; t++) {
            const ia = vi(3 * t), ib = vi(3 * t + 1), ic = vi(3 * t + 2);
            const ax = bp.getX(ia), az = bp.getZ(ia), bx = bp.getX(ib), bz = bp.getZ(ib), cx = bp.getX(ic), cz = bp.getZ(ic);
            const x0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - BX0) / BC)), x1 = Math.min(BW - 1, Math.ceil((Math.max(ax, bx, cx) - BX0) / BC));
            const z0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - BZ0) / BC)), z1 = Math.min(BH - 1, Math.ceil((Math.max(az, bz, cz) - BZ0) / BC));
            if (x0 > x1 || z0 > z1) continue;
            const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(den) < 1e-9) continue;
            for (let zj = z0; zj <= z1; zj++) for (let xi = x0; xi <= x1; xi++) {
              const px = BX0 + xi * BC, pz = BZ0 + zj * BC;
              const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den, l3 = 1 - l1 - l2;
              if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
              const h = l1 * bp.getY(ia) + l2 * bp.getY(ib) + l3 * bp.getY(ic), q = zj * BW + xi;
              if (h > bandH[q]) bandH[q] = h;
            }
          }
        }
        const topAt = (x: number, z: number) => {
          const xi = Math.round((x - BX0) / BC), zj = Math.round((z - BZ0) / BC), bh = xi >= 0 && xi < BW && zj >= 0 && zj < BH ? bandH[zj * BW + xi] : -Infinity;
          return Math.max(terrainExact(x, z), bh);
        };
        const r = regroundLiulang(llg, liulangData as unknown as LiulangData, { heightAt: topAt, stone: bridgeMats.deck, treeSkip: (x, z) => qwDist(x, z) < 4 }, topAt);
        llg.traverse((o) => o.layers.enable(CITY_REFLECT));
        console.log('[柳浪闻莺] 重新落地：柳树', r.willows, '棵，挪上岸', r.moved, '，水里不种', r.dropped);
      }
      // 钱王祠后门外的甬道（12-06 用户：'弄一个甬道进入钱王祠，然后在南山路这个方向再开一扇门'）：后门楼外沿到南山路边，条石按压过的地形铺
      if (qwD.backGate) {
        const m = createStonePath(qwApproach, qwD.backGate.approach.width, (x, z) => terrainExact(x, z) + 0.05, bridgeMats.deck);
        if (m) { m.name = '钱王祠后门甬道'; scene.add(m); }
      }
      // 钱王祠院里两块草地改细碎石（12-06 用户："把钱王祠院子里面那块草地改成小碎石头的地面……张公祠里面做过的那个小碎石头地面"）：
      // 那两块是地形高出院里石板、盖住了铺地。地形不动，在院墙里凡是地形高过铺地的地方贴地铺一层细碎石（离地 4 厘米），每格 0.5 米
      {
        const FL = QW_FLOOR + 0.03, S = 0.5, inset = 0.3, pos: number[] = [], uv: number[] = [];
        const yAt = (X: number, Z: number) => { const [x, z] = qwWorld(X, Z); return Math.max(FL + 0.01, terrainExact(x, z) + 0.04); };
        const high = (X: number, Z: number) => { const [x, z] = qwWorld(X, Z); return terrainExact(x, z) > FL - 0.05; };
        for (let X = qwX0 + inset; X < qwX1 - inset - 1e-6; X += S) for (let Z = qwZ0 + inset; Z < qwZ1 - inset - 1e-6; Z += S) {
          const X1 = Math.min(X + S, qwX1 - inset), Z1 = Math.min(Z + S, qwZ1 - inset);
          if (![[X, Z], [X1, Z], [X, Z1], [X1, Z1]].some(([a, b]) => high(a, b))) continue;
          const q = [[X, Z], [X1, Z], [X1, Z1], [X, Z1]].map(([a, b]) => { const [x, z] = qwWorld(a, b); return [x, yAt(a, b), z]; });
          for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(...q[k]); uv.push(q[k][0], q[k][2]); } // 一张贴图 1 米
        }
        if (pos.length) {
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
          const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: zgGravelTexture(), color: '#aaa69d', roughness: 0.97, side: THREE.DoubleSide }));
          m.receiveShadow = true; m.name = '钱王祠院里细碎石'; scene.add(m);
        }
      }
      const bay = shore;
      (window as unknown as { __bay: unknown }).__bay = bay.userData; // 调试：岸线段
      console.log('[南山路] 地形格点', road.group.userData.terrainChanged, '随机树', JSON.stringify(road.group.userData.veg), '行道柳', road.group.userData.trees, '城内地面收回顶点', road.group.userData.groundPulled, '涌金闸', gate.map((v) => v.toFixed(1)).join(','), '湖岸平滑', bay.userData.runs, '段', bay.userData.shoreLen, '米（条石', bay.userData.stoneLen, '米），压低格点', bay.userData.terrainChanged, '清树', bay.userData.vegHidden);
    }
    { // 城里的河：单独一面镜子，只画城里的东西和天空（图层 CITY_REFLECT）；镜头离城 300 米以内、高度 300 米以下才更新倒影图
      const cityBox = new THREE.Box3().setFromObject(city);
      city.traverse((o) => o.layers.enable(CITY_REFLECT));
      atmo.sky.layers.enable(CITY_REFLECT);
      const iw = city.userData.innerWaterPos as number[] | undefined;
      if (iw?.length) {
        const cw = createCanalWater(iw, { normals, sunDir: atmo.sunDir, waterColor: WATER, layer: CITY_REFLECT, near: (p) => p.y < 300 && cityBox.distanceToPoint(p) < 300 }); // 12-03 实测 1 公里时断桥也在画，帧率 20.5 → 17.5，收紧到 300 米
        cw.layers.enable(HOUSE_LAYER);
        scene.add(cw);
        water.hideInReflection.push(cw);
      }
    }
    { // 第 3 步街巷：统计和街坊网格挂到 window 上，给自查、截图街坊图用
      const st = city.userData.streets as { stats: Record<string, number>; grid: { x0: number; z0: number; cell: number; W: number; H: number; ids: Int32Array }; roads: { kind: string; width: number; pts: [number, number][] }[] } | undefined;
      const hs = city.userData.houses as { stats: unknown } | undefined;
      if (hs) { console.log('[city] 院落', JSON.stringify(hs.stats), '树', JSON.stringify(city.userData.trees)); (window as unknown as { __cityHouses: unknown; __cityMinor: unknown }).__cityHouses = hs.stats; (window as unknown as { __cityMinor: unknown }).__cityMinor = (hs as unknown as { minor: unknown }).minor; }
      console.log('[city] 分段', JSON.stringify(city.userData.timing)); (window as unknown as { __cityTiming: unknown }).__cityTiming = city.userData.timing;
      console.log('[city] 城门', JSON.stringify(city.userData.gates), '垛子', city.userData.merlons, '城门外的桥', city.userData.gateBridges, '遗址', city.userData.ruins, '填掉的小水面', JSON.stringify(city.userData.filledWater));
      if (st) { console.log('[city] 城门直街', JSON.stringify((st.stats as unknown as { gateStreets: unknown }).gateStreets)); console.log('[city] 街巷', JSON.stringify(st.stats)); (window as unknown as { __cityStreets: unknown }).__cityStreets = st; }
      if (st && query.has('cityblocks')) { // 调试：?cityblocks 盖一张街坊图（每块一种颜色，路黑、主街白），截图用
        const { x0, z0, cell, W, H, ids } = st.grid, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const g2 = cv.getContext('2d')!, im = g2.createImageData(W, H);
        for (let k = 0; k < ids.length; k++) { const id = ids[k]; const h = id ? Math.sin(id * 12.9898) * 43758.5453 : 0, f = h - Math.floor(h); const [r, gg, bb] = id ? [90 + 150 * f, 120 + 110 * ((f * 7) % 1), 110 + 130 * ((f * 13) % 1)] : [235, 232, 225]; im.data.set([r, gg, bb, 255], k * 4); }
        g2.putImageData(im, 0, 0);
        for (const r of st.roads) { g2.strokeStyle = r.kind === 'lane' ? '#555' : r.kind === 'riverside' ? '#e00' : r.kind === 'riverhouse' ? '#00e' : '#000'; g2.lineWidth = Math.max(1, r.width / cell); g2.beginPath(); r.pts.forEach(([x, z], i) => (i ? g2.lineTo((x - x0) / cell, (z - z0) / cell) : g2.moveTo((x - x0) / cell, (z - z0) / cell))); g2.stroke(); }
        Object.assign(cv.style, { position: 'fixed', inset: '0', margin: 'auto', height: '100vh', zIndex: '99', background: '#fff' });
        document.body.appendChild(cv);
      }
    }
    // 城内平地、河道里的随机树缩成 0（2026-12-02 用户：为什么有些树在河里）。随机树按原始地形种，城里地面改成平缓地面后会悬空或埋住；
    // 以后放院落时再统一种城里的树。只缩不删（T03）
    const flatAt = city.userData.flatAt as (x: number, z: number) => boolean, cd = city.userData.canalDist as (x: number, z: number) => number;
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3();
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
        if (v.x < 0 || v.x > 4000) continue;
        if (flatAt(v.x, v.z) || cd(v.x, v.z) < 3) { o.setMatrixAt(i, zero); ch = true; }
      }
      if (ch) o.instanceMatrix.needsUpdate = true;
    });
  };
  if (!stageCity) { await buildCityStage(); tmark('杭州城'); }
  let { pagoda } = await seg('保俶塔', async () => {

  // 保俶塔（1933 年重修以前；data/features/baochuta.json）
  const pagoda = createBaochuPagoda(baochuta.states[0].params as BaochuParams);
  pagoda.position.set(geo.baochuta.x, terrain.heightAt(geo.baochuta.x, geo.baochuta.z), geo.baochuta.z);
  scene.add(pagoda);
  return { pagoda };
  }, (r) => ({ pagoda } = r));
  await seg('保俶塔周边', async () => {
  // 保俶塔边的楼和亭（约 1915；2026-12-04 用户审过设计稿 design/baochu.html："可以了……建模并入 3D 大图"）：塔西山脊拱廊洋楼、塔脚白楼、塔东白屋、
  // 山顶方亭、山脊路和下山路。楼一带铺 0.5 米局部地面压成台地，山上的立体树、岩石让开（landmarks/baochuPlace.ts）。?nobc 调试对照
  if (!query.has('nobc')) scene.add(placeBaochuSurround(baochuSurround as unknown as BaochuSite, terrain, [hillDetGroup, vegGroup].filter((g): g is THREE.Object3D => !!g)));
  });
  let { leifeng, lfGrp } = await seg('雷峰塔、南屏碑亭', async () => {

  // 雷峰塔残塔芯（1924 年倒塌前；data/features/leifengta.json）。地形在原址削平成台（data/geo/pads.json）
  const leifeng = createLeifengRuin(leifengta.states[0].params as LeifengParams);
  leifeng.position.set(leifengta.placement.x, terrain.heightAt(leifengta.placement.x, leifengta.placement.z), leifengta.placement.z);
  scene.add(leifeng);
  // 塔四周（docs/research/雷峰塔_调研.md）：夕照山南脚、净慈寺对面的南屏晚钟御碑亭（六角）和旁边的石刻白墙。位置 [推测]
  const lfGrp = new THREE.Group();
  lfGrp.name = '雷峰塔四周';
  {
    const np = leifengta.surroundings.nanpingStelePavilion, [fx, fz] = np.facing as [number, number];
    const g0 = terrain.heightAt(np.x, np.z);
    const npStele = bridgeMats.deck.clone(); // 碑：同一种条石，压暗（照片里碑面发黑）
    npStele.color.multiplyScalar(0.45);
    const npPav = createStelePavilion(np.params as PavilionParams, g0 - 0.6, g0, { stone: wallTex, stoneMat: bridgeMats.deck, steleMat: npStele }); // 台基、石柱用条石灰（同三潭印月），石墙贴图偏白偏蓝像大理石
    npPav.position.set(np.x, 0, np.z);
    npPav.rotation.y = Math.atan2(-fz, fx); // 台阶、碑面（局部 +x）朝 facing
    lfGrp.add(npPav);
    const sw = leifengta.surroundings.nanpingScreenWall, lx = -fz, lz = fx; // 站在亭前看的左边
    lfGrp.add(createScreenWall({ x: np.x + lx * sw.left - fx * sw.back, z: np.z + lz * sw.left - fz * sw.back, facing: [fx, fz], length: sw.length, height: sw.height, tablets: sw.tablets }, (x, z) => terrain.heightAt(x, z)));
  }
  scene.add(lfGrp);
  return { leifeng, lfGrp };
  }, (r) => ({ leifeng, lfGrp } = r));
  const byD = baiyunanData as unknown as BaiyunanData & { placement: { x0: number; z0: number; shore1937: [number, number][] } };
  const byP = byD.placement;
  let { baiyunan } = await seg('白云庵', async () => {
  // 白云庵（漪园，1915；2026-12-03 用户审过设计稿 design/baiyunan.html 后放进主地图；data/features/baiyunan.json）：雷峰塔西脚临湖，
  // 门楼朝西、长墙往南。雷峰塔西脚这一段湖岸改回 1937 年的水边（运行时压地形，不改高度图）
  const shoreX = (z: number) => { const L = byP.shore1937; if (z <= L[0][1]) return L[0][0]; for (let k = 0; k < L.length - 1; k++) if (z <= L[k + 1][1]) return L[k][0] + ((L[k + 1][0] - L[k][0]) * (z - L[k][1])) / (L[k + 1][1] - L[k][1]); return L[L.length - 1][0]; };
  // 平台北头的顺滑岸线（世界坐标，从平台西北角往北再弯向东北接回 1937 水边）；返回到线的距离，岸上为正
  const byNorthShore: [number, number][] = [[-508, 2889], [-507.5, 2878], [-503.5, 2869], [-496, 2862.5], [-487, 2858.5], [-481, 2850], [-479, 2836]];
  const signedToByShore = (x: number, z: number) => {
    let best = Infinity, sg = 1;
    for (let q = 1; q < byNorthShore.length; q++) {
      const [ax, az] = byNorthShore[q - 1], [bx, bz] = byNorthShore[q], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(ax + t * dx - x, az + t * dz - z);
      if (d < best) { best = d; sg = dx * (z - az) - dz * (x - ax) >= 0 ? 1 : -1; }
    }
    return best * sg;
  };
  const byBefore = new Map<number, number>(); // 白云庵四周压低前的地形点高（随机树跟着往下挪用）
  const byLocal = (x: number, z: number) => [byP.z0 - z, x - byP.x0] as const; // 世界 → 本地 (X, Z)
  const inByan = (x: number, z: number, m: number) => { const [X, Z] = byLocal(x, z); return X > -56 - 1.5 - m && X < 12 + m && Z > -6 - m && Z < 34 + m; };
  {
    const g = terrain.mesh.geometry as THREE.BufferGeometry, pa = g.getAttribute('position') as THREE.BufferAttribute, mt = terrain.meta;
    let n = 0;
    for (let j = Math.floor((2840 - mt.z0) / mt.cell); j <= Math.ceil((3110 - mt.z0) / mt.cell); j++) for (let i = Math.floor((-640 - mt.x0) / mt.cell); i <= Math.ceil((-380 - mt.x0) / mt.cell); i++) {
      const k = j * mt.nx + i, x = pa.getX(k), z = pa.getZ(k);
      if (z < 2850 || z > 3105) continue;
      let lim: number | null = null;
      const [bX, bZ] = byLocal(x, z), pd = (byD as unknown as { pad: { x0: number; x1: number; z0: number; z1: number } }).pad;
      const onPad = bX > pd.x0 - 2 && bX < pd.x1 + 0.5 && bZ > pd.z0 - 2 && bZ < pd.z1; /* 北头只放宽 0.5 米：原来放宽 2 米，平台北边 1 米外那排地形点被压到水下，北墙外夹出一窄条水（12-03 用户截图） */
      // 临水平台底下压到湖面下 0.3（平台自己有草地面和驳岸，地形不许从平台里冒出来；12-03 用户：墙脚的草悬空、树长在水里）；
      // 平台东边靠山那几米只往下压到岸高，免得墙外挖出一道沟
      if (onPad) lim = bZ < pd.z1 - 6 ? -0.3 : byD.waterEdge.landY - 0.05;
      // 平台北头外面那一点（−500, 2875）原来按 1937 水边线压成水，平台和陆地之间夹出一块凸进来的水（12-03 用户："这个边缘很奇怪……把这块水凸出来的地方变成陆地"），留作陆地
      else if (x < shoreX(z) - 1) lim = -1.5; // 1937 年是水：压到湖面下
      else {
        // 平台四周的地慢慢升回山坡（12-03 用户："白云庵感觉直接凹陷了"……"只要把白云庵周围的地势都稍微降低一点点，雷峰塔那里山的高地依旧不变"）：
        // 平台外一圈 12.5 米（一格）和岸一样高，再往外每米最多升 0.3 米，原来更低的地方不动；离平台约 60 米以外就是原地形
        const dX = Math.max(pd.x0 - bX, 0, bX - pd.x1), dZ = Math.max(pd.z0 - bZ, 0, bZ - pd.z1), dd = Math.hypot(dX, dZ);
        lim = byD.waterEdge.landY + 0.3 * Math.max(0, dd - 12.5);
      }
      // 平台北头外面：原来按 1937 水边线压水，平台和陆地之间夹出一块凸进来、带折角的水（12-03 用户："这个边缘很奇怪……把这块水凸出来的地方变成陆地……岸边缘的 smooth"）。
      // 这几个点改按一条顺滑的岸线定高：从平台西北角往北、弯向东北接回 1937 水边；高度随离岸线的距离线性变（岸上最高到岸高），水边就正好落在这条线上，不是格子折角
      if (!onPad && x > -526 && x < -470 && z > 2836 && z < 2889) {
        const sd = signedToByShore(x, z), tgt = Math.max(-1.5, Math.min(byD.waterEdge.landY, 0.3 * sd));
        // 直接设高（原来这几点有的本来就在水面下，只往下压填不上）
        const hv = sd > 0 ? Math.min(lim ?? tgt, tgt) : tgt;
        if (Math.abs(pa.getY(k) - hv) > 1e-3) { byBefore.set(k, pa.getY(k)); pa.setY(k, hv); n++; }
        continue;
      }
      if (lim !== null && pa.getY(k) > lim) { byBefore.set(k, pa.getY(k)); pa.setY(k, lim); n++; }
    }
    if (n) { pa.needsUpdate = true; recomputeTerrainNormals(g); }
  }
  const baiyunan = createBaiyunan(byD, { stone: bridgeMats.deck, grass: new THREE.MeshStandardMaterial({ map: grass, roughness: 1, color: new THREE.Color().setRGB(0.95, 1.3, 0.8, THREE.LinearSRGBColorSpace) }) }); // 平台草地：同三潭印月岛面的草
  baiyunan.position.set(byP.x0, 0, byP.z0);
  baiyunan.rotation.y = Math.PI / 2;
  scene.add(baiyunan);
  { // 改回水面的地方、寺院和外面 15 米里的随机树缩成 0（只缩不删，T03）；四周压低的坡上的树往下挪
    const mt = terrain.meta, pa = (terrain.mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
    const hMesh = (x: number, z: number, orig: boolean) => {
      const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
      const at = (ii: number, jj: number) => { const k = jj * mt.nx + ii; return orig ? byBefore.get(k) ?? pa.getY(k) : pa.getY(k); };
      return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
    };
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3();
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
        if (v.x < -660 || v.x > -380 || v.z < 2840 || v.z > 3110) continue;
        if (v.x < shoreX(v.z) + 2 || inByan(v.x, v.z, 15)) { o.setMatrixAt(i, zero); ch = true; continue; }
        // 四周压低的坡上：树跟着新地面往下挪
        const dy = hMesh(v.x, v.z, false) - hMesh(v.x, v.z, true);
        if (dy < -0.02) { m4.elements[13] += dy; o.setMatrixAt(i, m4); ch = true; }
      }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
  }
  return { baiyunan };
  }, (r) => ({ baiyunan } = r));
  let { quyuan } = await seg('曲院风荷', async () => {
  // 曲院风荷（1915；2026-12-03 用户审过设计稿 design/quyuan.html 后放进主地图；data/features/quyuan.json）：跨虹桥西头岸边的御碑亭，
  // 岳湖北岸一排白墙房子、临水白色矮栏、两层格窗楼、翘角小亭。岸线用模型里的岳湖北岸
  const qyD = quyuanData as unknown as QuyuanData;
  const quyuan = createQuyuan(qyD, { groundAt: (x, z) => terrain.heightAt(x, z), stone: bridgeMats.deck });
  scene.add(quyuan);
  { // 这一带的随机树、灌木缩成 0（只缩不删，T03）：岸线往北 60 米、岸线往南 3 米以内
    const sh = qyD.shore.line, zAt = (x: number) => { for (let k = 0; k < sh.length - 1; k++) if (x >= sh[k][0] && x <= sh[k + 1][0]) return sh[k][1] + ((sh[k + 1][1] - sh[k][1]) * (x - sh[k][0])) / (sh[k + 1][0] - sh[k][0]); return null; };
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3();
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
        const zs = v.x > -1905 && v.x < -1530 ? zAt(v.x) : null;
        if (zs !== null && v.z > zs - 60 && v.z < zs + 3) { o.setMatrixAt(i, zero); ch = true; }
      }
      if (ch) o.instanceMatrix.needsUpdate = true;
    });
  }
  return { quyuan };
  }, (r) => ({ quyuan } = r));
  await seg('等后台太湖石（郭庄）', async () => {
  // 郭庄（1915 年叫宋庄、端友别墅；2026-12-04 用户审过设计稿 design/guozhuang.html 后放进主地图；data/features/guozhuang.json）：
  // 西里湖西岸、卧龙桥北头。园子四周铺一块 0.5 米一格的局部地面（同设计稿的整平、削低），主地形压到它下面（guozhuangPlace.ts）
  // ?nogz：调试对照（不放郭庄、不动地形）
  await prebuildTaihu(guoRocks);
  });
  let { dem0, guozhuang } = await seg('郭庄', async () => {
  // 孤山路要按各景点整平以前的地形算路面（同设计稿）：先存一份主地形顶点高度
  // 直接从数组取（12-10 加载停顿：原来每个顶点调两次 getAttribute，手机速度下 0.1 秒）。值和 getY 一样
  const dem0 = (() => { const pa = terrain.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, a = pa.array as Float32Array, out = new Float32Array(pa.count); if (pa.normalized || pa.itemSize !== 3) { for (let k = 0; k < pa.count; k++) out[k] = pa.getY(k); } else for (let k = 0; k < pa.count; k++) out[k] = a[k * 3 + 1]; return out; })();
  const guozhuang = query.has('nogz') ? new THREE.Group() : await placeGuozhuangSliced(guozhuangData as unknown as YueData & GuoData, terrain, vegGroup, STREAM ? streamSlice : undefined);
  scene.add(guozhuang);
  // 灵隐寺地基（2026-12-04 lingyin 分支，用户："先在 3D 大图上画好灵隐寺的地基，正确找对位置和尺寸"；设计页 design/lingyin.html?mode=foundation 同一套、同一份 data/features/lingyin.json）：
  // 寺院四周铺一块 1 米一格的局部地面接主地形，主地形压到下面，随机树清理和下移（lingyinPlace.ts）；冷泉溪水面单独一面镜子只画 LY_REFLECT 图层。?nolingyin：调试对照
  return { dem0, guozhuang };
  }, (r) => ({ dem0, guozhuang } = r));
  let { lingyin } = await seg('灵隐寺', async () => {
  let lingyin = new THREE.Group();
  if (!query.has('nolingyin')) {
    const ly = await placeLingyin(lingyinData as unknown as LingyinData, terrain, vegGroup, { normals, sunDir: atmo.sunDir, color: WATER, layer: LY_REFLECT, create: createCanalWater }, { grass: query.has('lygrass') ? +query.get('lygrass')! : LY_GRASS, merge: query.get('lymerge') !== '0', slice: STREAM ? streamSlice : undefined });
    lingyin = ly.group; scene.add(lingyin, ly.waterMesh); if (lingyin.children[0]) preUploadKeep.add(lingyin.children[0]); // 镜头限高每帧读它的顶点，不压
    for (const o of [atmo.sky, terrain.mesh, lingyin, vegGroup]) o.traverse((c) => c.layers.enable(LY_REFLECT));
    water.hideInReflection.push(ly.waterMesh);
    (window as unknown as { __lingyinCoplanar: () => unknown }).__lingyinCoplanar = () => { const hits = coplanarCheck(lingyin.getObjectByName('灵隐寺')!); return { total: hits.reduce((s2, h) => s2 + h.pairs, 0), hiddenDown: (hits as unknown as { hiddenDown: number }).hiddenDown, hits }; }; // 新算法（离原点远也不误报），踩坑 Z04；只查不同网格之间，要在不合并的版本上跑（?lymerge=0）
  }
  return { lingyin };
  }, (r) => ({ lingyin } = r));
  let { liuzhuang } = await seg('刘庄', async () => {
  // 刘庄（水竹居）地基（2026-12-04 liuzhuang 分支，用户批准"先打地基，位置要对"；设计页 design/liuzhuang.html?mode=foundation 同一套、同一份 data/features/liuzhuang.json）：
  // 园子四周铺约 1 米一格的局部地面接主地形，主地形压到下面，随机树清理和下移（liuzhuangPlace.ts）；园中大水面就是西湖本身；月华池单独一面镜子只画 LZ_REFLECT 图层。?noliu：调试对照
  let liuzhuang = new THREE.Group();
  (window as unknown as { __heightAt: unknown }).__heightAt = terrain.heightAt;
  if (!query.has('noliu')) {
    const lz = await placeLiuzhuang(liuzhuangData as unknown as LiuData, terrain, vegGroup, { normals, sunDir: atmo.sunDir, color: WATER, layer: LZ_REFLECT, create: createCanalWater }, { foundation: query.has('lzfound'), merge: query.get('lzmerge') !== '0', slice: STREAM ? streamSlice : undefined });
    liuzhuang = lz.group; scene.add(liuzhuang, lz.waterMesh); if (liuzhuang.children[0]) preUploadKeep.add(liuzhuang.children[0]);
    for (const o of [atmo.sky, terrain.mesh, liuzhuang, vegGroup]) o.traverse((c) => c.layers.enable(LZ_REFLECT));
    water.hideInReflection.push(lz.waterMesh);
    (window as unknown as { __liuCoplanar: () => unknown }).__liuCoplanar = () => { const hits = coplanarCheck(liuzhuang.getObjectByName('刘庄')!); /* 只查不同网格之间：用 ?lzmerge=0 */ return { total: hits.reduce((s2, h) => s2 + h.pairs, 0), hiddenDown: (hits as unknown as { hiddenDown: number }).hiddenDown, hits }; };
  }
  return { liuzhuang };
  }, (r) => ({ liuzhuang } = r));
  let { yuewang } = await seg('岳王庙', async () => {
  // 岳王庙（约 1915；设计稿 design/yuewang.html）：2026-12-04 先打地基（用户审过："地基没有问题"），再放建筑、墓园、树。
  // 整平只在庙区外 14 米以内，岳湖对岸曲院风荷的房子脚下不动（yuewangPlace.ts）。?noyw 调试对照
  const yuewang = query.has('noyw') ? new THREE.Group() : await placeYuewangSliced(yuewangData as unknown as YueData, terrain, vegGroup, water.calmMaterial(), STREAM ? streamSlice : undefined);
  scene.add(yuewang);
  return { yuewang };
  }, (r) => ({ yuewang } = r));
  let { yulou } = await seg('俞楼', async () => {
  // 俞楼（今俞曲园纪念馆，约 1915；2026-12-04 用户审过设计稿 design/yulou.html v2："直接把俞园楼画到main 3D图上"）：孤山西头、六一泉西、孤山路北。
  // 院子连门前孤山路削到 2.5 米平地（孤山地形数据含树冠），泥地院子中轴青石板路（yulouPlace.ts）。?noyl 调试对照
  await prebuildTaihu(yuRocks);
  const yulou = query.has('noyl') ? new THREE.Group() : await placeYulouSliced(yulouData as unknown as YueData & YulouData, terrain, vegGroup, water.calmMaterial(), STREAM ? streamSlice : undefined);
  scene.add(yulou);
  return { yulou };
  }, (r) => ({ yulou } = r));
  await seg('西泠印社', async () => {
  // 西泠印社早期四座（约 1915；2026-12-04 用户审过设计稿 design/xiling.html 设计稿 7："可以了。并入3D图并merge main"）：
  // 山顶四照阁（1914，今华严经塔址一带）、题襟馆（1914），山腰台地上仰贤亭（1905）、宝印山房（1912）。地形不挖，山腰台地只垫，毛石石磡（landmarks/xilingPlace.ts）。?noxl 调试对照
  if (!query.has('noxl')) scene.add(placeXiling(terrain, [vegGroup, hillDetGroup].filter((g): g is THREE.Object3D => !!g)));
  });
  await seg('于谦墓', async () => {
  // 于谦墓（约 1915；2026-12-04 用户审过设计稿 design/yuqian.html 设计稿 2："可以了。加入3D图，并入main"）：三台山东麓，照二我轩 1908–1910 老照片。
  // 墓园整成平地、四周缓坡接回原地形（用户要求）；白粉墙三拱门墓门、两座碑亭、七座坟、方石柱、白石石像生、石板墓道（landmarks/yuqianPlace.ts）。?noyq 调试对照
  if (!query.has('noyq')) scene.add(placeYuqian(terrain, [vegGroup, hillDetGroup].filter((g): g is THREE.Object3D => !!g)));
  });
  await seg('韬光寺', async () => {
  // 韬光寺（约 1915；2026-12-05 用户审过设计稿 design/taoguang.html 设计稿 6："接下来你在那个真的 3D 图上把地基先打一下"）：灵隐西北北高峰南坡山坳。
  // 第一步只打地基；12-05 用户："看到地基了，没问题，开始做吧"，放全套：寺门、大殿、观海楼、僧房、金莲池小院、观海亭、潜龙池、丹崖宝洞、毛竹、寺里的树。
  // 台地只垫不挖、毛石台帮、石阶和栏杆，寺址和韬光径铺局部地面（landmarks/taoguangPlace.ts）。?notg 调试对照
  if (!query.has('notg')) scene.add(placeTaoguang(terrain, [vegGroup, hillDetGroup].filter((g): g is THREE.Object3D => !!g)));
  });
  await seg('北高峰', async () => {
  // 北高峰顶（约 1915；2026-12-05 用户审过设计稿 design/beigaofeng.html 设计稿 3，"不要打地基了，直接把寺庙和残塔画上3D"）：
  // 峰顶华光庙（一进小庙，今灵顺寺）、高峰塔残段（白石小塔，剩三层、顶层断）；庙台只垫不挖，铺局部地面（landmarks/beigaofengPlace.ts）。?nobgf 调试对照
  if (!query.has('nobgf')) scene.add(placeBeigaofeng(terrain, [vegGroup, hillDetGroup].filter((g): g is THREE.Object3D => !!g)));
  });
  await seg('灵隐到韬光接路', async () => {
  // 灵隐寺前路西头 → 韬光径的接路（2026-12-05 用户："灵隐的那条路和韬光寺上山的路……衔接起来……渐渐地从灵隐的路变成韬光的路"）：OSM 韬光寺路下半截，路面样式渐变（lyTgPath.ts）。?nolt 调试对照
  if (!query.has('nolt')) {
    const LD = lingyinData as unknown as LingyinData, F = lingyinFrame(LD), r = LD.road, a = F.toWorld(...r[r.length - 2]), b = F.toWorld(...r[r.length - 1]), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const lyU = lingyin.userData as { box?: { X0: number; X1: number; Z0: number; Z1: number } }, lyPatch = lingyin.children[0];
    scene.add(placeLyTgPath(terrain, dem0, lyU.box && lyPatch instanceof THREE.Mesh ? { patch: lyPatch, box: lyU.box } : null, b, [(b[0] - a[0]) / l, (b[1] - a[1]) / l], [vegGroup, hillDetGroup].filter((g): g is THREE.Object3D => !!g)));
  }
  });
  let { gushanPark } = await seg('孤山公园', async () => {
  // 孤山公园和湖边“日月光華”牌坊（清行宫遗址，约 1915；2026-12-04 用户审过设计稿 design/gushanpark.html）：孤山南麓正中，牌坊立在湖边御码头上。
  // 门前孤山路和院子整平（gushanParkPlace.ts）。?nogp 调试对照
  // 文澜阁（1880 重建，约 1915；2026-12-04 用户审过设计稿 design/wenlange.html："填入3D大图"）：紧挨孤山公园东墙、和公园平行，共用公园那块局部地面。?nowl 调试对照
  const WLD = wenlanData as unknown as YueData & WenlanData;
  if (!query.has('nowl')) await prebuildTaihu(wlRocks);
  const gushanPark = query.has('nogp') ? new THREE.Group() : await placeGushanParkSliced(gushanParkData as unknown as YueData & GushanParkData, terrain, vegGroup, water.calmMaterial(),
    [...(query.has('nowl') ? [] : [{ name: '文澜阁', D: WLD, build: (mats: Parameters<ParkNeighbor['build']>[0], G: Parameters<ParkNeighbor['build']>[1]) => [createWenlange(WLD, mats, G)] }]),
      // 浙江图书馆孤山馆舍（白楼、红楼，约 1915；2026-12-05 用户审过设计稿 design/zjlib.html："先在3D大图上把图书馆的地基打一下"）：先只打地基（台地、挡土墙、铺地、台阶、台基），楼和树后放。?nozj 调试对照
      ...(query.has('nozj') ? [] : [{ name: '浙江图书馆孤山馆舍', D: zjlibData as unknown as YueData, build: (mats: Parameters<ParkNeighbor['build']>[0], G: Parameters<ParkNeighbor['build']>[1], shown: Parameters<ParkNeighbor['build']>[2]) => [createZjlib(zjlibData as unknown as YueData & ZjlibData, mats, G, shown)] }])], STREAM ? streamSlice : undefined); // 12-05 用户审过地基：“在地基上盖楼”
  scene.add(gushanPark);
  (window as unknown as { __gushanCoplanar: () => unknown }).__gushanCoplanar = () => { const hits = coplanarCheck(gushanPark); return { total: hits.reduce((s2, h) => s2 + h.pairs, 0), hits }; }; // 孤山公园 + 文澜阁叠面检查（踩坑 Z01）
  return { gushanPark };
  }, (r) => ({ gushanPark } = r));
  let { fanghe } = await seg('放鹤亭', async () => {
  // 放鹤亭、林和靖墓、九曲桥（孤山东北麓，约 1915；2026-12-04 用户审过设计稿 design/fanghe.html 设计稿 7："并入3D大图"）：
  // 四周铺 0.5 米局部地面接主地形（fanghePlace.ts），亭前石径平地、墓台、九曲桥下的水。?nofh 调试对照
  const fanghe = query.has('nofh') ? new THREE.Group() : await placeFangheSliced(terrain, vegGroup, STREAM ? streamSlice : undefined);
  scene.add(fanghe);
  return { fanghe };
  }, (r) => ({ fanghe } = r));
  await seg('坚匏别墅', async () => {
  // 坚匏别墅（小刘庄、小莲庄，宝石山南麓，约 1915；2026-12-04 用户审过设计稿 design/jianpao.html）：不挖山，房子坐顺坡台基（jianpaoPlace.ts）。?nojp 调试对照
  const jianpao = query.has('nojp') ? new THREE.Group() : placeJianpao(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], water.calmMaterial());
  scene.add(jianpao);
  });
  await seg('抱青别墅', async () => {
  // 抱青别墅（北山街 38–40 号，1907 年建；2026-12-04 用户审过设计稿 design/baoqing.html 设计稿 7）：楼和门前整平到路面高，四周 18 米缓坡接回（baoqingPlace.ts）。?nobq 调试对照
  const baoqing = query.has('nobq') ? new THREE.Group() : await placeBaoqingSliced(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], STREAM ? streamSlice : undefined);
  scene.add(baoqing);
  });
  await seg('张公祠', async () => {
  // 张公祠（今望湖楼址，约 1915；2026-12-05 用户审过设计稿 design/zhanggongci.html 设计稿 1："可以了。3D main先打地基"）：断桥北口往东湖边，
  // 整片压成湖面上 1 米平地、30 米缓坡接回（DEM 这一带被树冠顶高，用户选"压低成照片的样子"）。第一步只打地基：驳岸、湖边小路、铺地、方池、曲桥、台明台阶、正殿月台。?nozg 调试对照
  // 12-06 用户："把张公祠盖起来，然后merge to main"——放全套（房子、墙、树、太湖石、船），?zgbase 只看地基
  // 2026-12-08（第三方意见 C，Part VI 第 9 节）：核心里只做地面（削北岸、局部地面、挪树、压主地形）和断桥碑亭落地，开场画面里地面、碑亭不再变；
  // 房子、墙、树、太湖石、船挪到后台第一个补（?stream 时），按削岸时抄下的地面放，结果和原来接着做逐位相同。不分批（?nostream）时照原来当场做完
  const zhanggongci = query.has('nozg') ? new THREE.Group() : placeZhanggongciGround(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], { foundation: query.has('zgbase') });
  if (!query.has('nozg')) {
    const zgBuild = async () => { if (!query.has('zgbase')) await prebuildTaihu(ZG_TAIHU.map(([, , h, sd]) => [h, sd] as [number, number])); return (zhanggongci.userData.buildings as () => THREE.Group)(); };
    if (STREAM) later.unshift({ name: '张公祠·房子', run: async () => { const b = await zgBuild(); b.name = '张公祠·房子'; scene.add(b); tmark('张公祠·房子'); } });
    else zhanggongci.add(await zgBuild());
  }
  // 断桥碑亭：张公祠把北岸削到 1 米后，亭子还在原地面高度，台基露出一截、台阶悬空（12-05 晚用户："断桥的亭子太高了，楼梯都悬浮了……压低这个亭子"）。按削低后的地面整座往下挪
  if (pav && zhanggongci.userData.groundAt) {
    const gA = zhanggongci.userData.groundAt as (x: number, z: number) => number;
    // 取整个台基（方台边长 span + 1.8，按亭子朝向转）里最高的地面：12-06 用户截图"有一点到土里去了"——原来只取中心 4 米圆里，台基往岸上那一侧外圈被土盖住
    const bp = bt.states[0].params as PavilionParams, hb = bp.span / 2 + 0.9, ca = Math.cos(pav.rotation.y), sa = Math.sin(pav.rotation.y);
    let g2 = -Infinity; for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const lx = (i / 6) * hb, lz = (j / 6) * hb; g2 = Math.max(g2, gA(pavPos.x + lx * ca + lz * sa, pavPos.z - lx * sa + lz * ca)); }
    const dy = Math.max(g2, 0.3) - pavPos.y;
    if (dy < -0.02) { pav.position.y += dy; pavPos.y += dy; }
  }
  scene.add(zhanggongci);
  });
  await seg('孤云草舍', async () => {
  // 孤云草舍（今新新饭店西楼，北山街 58 号，1912 年建；2026-12-05 用户审过设计稿 design/guyun.html 设计稿 2）：楼和门前整平到路面高，四周 18 米缓坡接回（guyunPlace.ts）。?nogy 调试对照
  const guyun = query.has('nogy') ? new THREE.Group() : await placeGuyunSliced(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], STREAM ? streamSlice : undefined);
  scene.add(guyun);
  });
  await seg('抱朴道院', async () => {
  // 抱朴道院（葛岭，1915–1919 大修后；2026-12-05 先打地基、再上房子，用户："可以在上面造房子了"）：地形不挖，台基顺坡砌（baopuPlace.ts）。?nobp 调试对照，?bpbase 只看地基
  if (!query.has('nobp') && !query.has('bpbase')) await prebuildTaihu(BAOPU_ROCKS);
  const baopu = query.has('nobp') ? new THREE.Group() : await placeBaopuSliced(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], query.has('bpbase'), STREAM ? streamSlice : undefined);
  scene.add(baopu);
  });
  // 三天竺分四段（2026-12-07 小步 7：原来一段 0.6 秒）：三座寺各一段，香道一段；三座寺照原来等香道一起放进场景，不加 ?stream 时结果不变 // 12-05 上天竺：先打地基、用户"可以，接下来造好上天竺"——放全套，?stzbase 只看地基 // 12-05 中天竺：先打地基、用户"可以了。开始盖中天竺房子"——放全套，?ztzbase 只看地基
  const tzs: ReturnType<typeof placeTianzhu>[] = [];
  const vg = [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])];
  const wopt = { normals, sunDir: atmo.sunDir, color: WATER, layer: TZ_REFLECT, create: createCanalWater };
  await seg('下天竺', async () => { if (!query.has('notz')) tzs.push(placeTianzhu(TZ_XIA, terrain, vg, wopt, { foundation: query.has('xtzbase') })); });
  await seg('中天竺', async () => { if (!query.has('notz')) tzs.push(placeTianzhu(TZ_ZHONG, terrain, vg, wopt, { foundation: query.has('ztzbase') })); });
  await seg('上天竺', async () => { if (!query.has('notz')) tzs.push(placeTianzhu(TZ_SHANG, terrain, vg, wopt, { foundation: query.has('stzbase') })); });
  await seg('三天竺', async () => {
  // 三天竺（下天竺法镜寺、中天竺法净寺、上天竺法喜寺，约 1915）+ 天竺香道（2026-12-05：下天竺先打地基、用户"可以"；香道定位后"开始做，做完了直接加入3D merge to main"）：
  // 地形不挖，台基顺坡砌；下天竺门前葛洪川、中天竺金莲池铺 0.5 米局部地面压出水床、反光水（tianzhuPlace.ts）；香道贴地、陡处踏步（tianzhuRoad.ts）。?notz 调试对照
  if (!query.has('notz')) {
    const road = placeTianzhuRoad(terrain, vg, (x, z) => { for (const t of tzs) { const y = t.groundAt(x, z); if (y !== null) return y; } return null; }); // 寺的局部地面范围里按局部地面贴（主地形已压下，G25） // 主地图只放下天竺 + 香道（中、上天竺只在设计页）。12-05 用户："下面开始在下天竺地基上按照建模的盖房子"——放全套，?xtzbase 只看地基
    scene.add(road, ...tzs.flatMap((t) => [t.group, ...t.waterMeshes]));
    for (const o of [atmo.sky, terrain.mesh, vegGroup, ...tzs.map((t) => t.group)]) o.traverse((c) => c.layers.enable(TZ_REFLECT));
    water.hideInReflection.push(...tzs.flatMap((t) => t.waterMeshes));
  }
  });
  await seg('昭庆寺', async () => {
  // 昭庆寺（大昭庆律寺，钱塘门外，约 1915；2026-12-05 用户审过设计稿 design/zhaoqing.html 设计稿 2："可以了，你那个在原来的 3D 图上打地基吧 昭庆寺"）：
  // 借三天竺的放法（tianzhuPlace.ts）：先打地基、再盖楼（12-06 用户："把之江大学的房子盖上"）——台基、石阶、甬道、青莲池池岸和水、石板桥；殿、房、墙、树、荷叶看过再放。?nozq 调试对照
  if (!query.has('nozq')) {
    const zq = placeTianzhu(ZQ, terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], { normals, sunDir: atmo.sunDir, color: WATER, layer: TZ_REFLECT, create: createCanalWater }, { foundation: query.has('zqbase') }); // 12-05 用户："你把昭庆寺建起来之后直接 merge 进 3D"——放全套，?zqbase 只看地基
    scene.add(zq.group, ...zq.waterMeshes);
    for (const o of [atmo.sky, terrain.mesh, vegGroup, zq.group]) o.traverse((c) => c.layers.enable(TZ_REFLECT));
    water.hideInReflection.push(...zq.waterMeshes);
  }
  });
  await seg('三生石', async () => {
  // 三生石（下天竺寺后、莲花峰东麓，约 1915；2026-12-05 用户审过设计稿 design/sanshengshi.html v3："可以，并入3D图吧，tab加在下天竺后面"）：
  // 一整块风化石灰岩 + 六块小石、篆书刻字、垂藤、泥路接下天竺西边、林子；不改地貌，贴主地形网格（sanshengshiPlace.ts）。?nosss 调试对照
  if (!query.has('nosss')) { scene.add(placeSanshengshi(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])])); }
  });
  await seg('之江大学', async () => {
  // 之江大学（Hangchow Christian College，约 1915；12-06 用户审过 design/zhijiang.html 设计稿 4："可以了。先在main 3D上打一下地基"）：
  // 先打地基、再盖楼（12-06 用户："把之江大学的房子盖上"）——校园平台和慎思堂台地做进地形（慎思堂一带 DEM 树冠虚高，压到 37.5 米、外面 42 米平滑接回山势）、操场、石台基、门前台阶；不放楼（zhijiangPlace.ts）。?nozj 调试对照
  if (!query.has('nozj')) { const zj = placeZhijiang(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], { foundation: false }); scene.add(zj); console.log('[之江大学] 改格点', zj.userData.terrainChanged, '清树', zj.userData.vegHidden); }
  });
  await seg('龙井', async () => {
  // 龙井（风篁岭东坡、龙泓涧头，约 1915；寺不建；2026-12-05 用户审过设计稿 design/longjing.html 设计稿 3："你现在去3D大图上把龙井的地基打一下，merge to main"）：
  // 第一步只打地基：泉台和圆池方池、过溪亭台基、百级石阶、亭阁台基、涤心沼、龙泓涧溪水、泥路石板桥；溪床一带铺 0.5 米局部地面（longjingPlace.ts）。?nolj 调试对照
  if (!query.has('nolj')) {
    if (!query.has('ljbase')) await prebuildTaihu(LJ_ROCKS); // 神运石、一片云：后台先算好
    const lj = placeLongjing(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], { normals, sunDir: atmo.sunDir, color: WATER, layer: TZ_REFLECT, create: createCanalWater }, { foundation: query.has('ljbase') }); // 12-05 用户："可以在上面把整个龙井完整了"——放全套，?ljbase 只看地基
    scene.add(lj.group, ...lj.waterMeshes);
    for (const o of [atmo.sky, terrain.mesh, vegGroup, lj.group]) o.traverse((c) => c.layers.enable(TZ_REFLECT));
    water.hideInReflection.push(...lj.waterMeshes);
  }
  });
  await seg('孤山路', async () => {
  // 孤山路（环孤山一圈的石板游步道，约 1915；2026-12-04 用户审过设计稿 design/gushanroad.html v4："画在3D大图上，并入main"）：
  // 西泠桥东南头 → 南岸经俞楼、孤山公园 → 东岸接白堤；北岸小径经放鹤亭、九曲桥 → 接白堤（gushanRoadPlace.ts）。?nogr 调试对照
  // 冯小青墓（孤山北麓，约 1915；2026-12-04 用户审过设计稿 design/fengxiaoqing.html："加到3D里"）：离北岸小径十几米，和孤山路共用一块局部地面（先路、再挖池削亭基）。?nofxq 调试对照
  const fxqOn = !query.has('nofxq');
  if (!query.has('nogr')) scene.add(await placeGushanRoad(terrain, vegGroup, dem0, geo.baidi, [yulou, gushanPark, fanghe], { slice: STREAM ? streamSlice : undefined, ...(fxqOn ? {
    wrap: fxqGround,
    extras: (g) => {
      const tomb = createFengxiaoqing(g); tomb.name = '冯小青墓';
      const Q = FXQ.pond, pond = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(Q.rx * 1.1, 1, Q.rz * 1.1), water.calmMaterial()); // 椭圆水面，边藏在池边下（长方形的四角会从草地里露出黑尖角，12-04 用户）
      pond.position.set(Q.x, Q.water, Q.z); pond.name = '冯小青墓·池';
      return [tomb, pond];
    },
    clear: (x, z) => Math.hypot(x - FXQ.pav.x, z - (FXQ.pav.z - 2)) < 10,
  } : {}) }));
  });
  const jcD = (jingcisi as unknown as { design: JingciDesign & { origin: [number, number] } }).design;
  const jcBase = terrain.heightAt(jcD.origin[0], jcD.origin[1] - 20); // 路面高度取北墙外 20 米（门前广场往北接到路边以前的北沿，保持寺的高度不变）
  let { jingci } = await seg('净慈寺', async () => {
  // 净慈寺（2026-12-03 用户审过设计稿 design/jingci.html 后入库；data/features/jingcisi.json 的 design）：本地原点 = 北墙正中，
  // 路面高度取门前广场北边的地形；寺院范围里的地形压到各级台面以下（carveTerrainForTemple）
  { // 东边小院落在坡上：台面取那块地里地形的最低处（不往下挖坑）
    let lo = Infinity; for (const [x, z] of jcD.eastBlock) lo = Math.min(lo, terrain.heightAt(jcD.origin[0] + x, jcD.origin[1] + z));
    jcD.eastBlockY = Math.max(jcD.terraces[0].y, Math.round((lo - jcBase) * 10) / 10);
  }
  const jingci = createJingciTemple(jcD, bridgeMats.deck);
  jingci.position.set(jcD.origin[0], jcBase, jcD.origin[1]);
  scene.add(jingci);
  carveTerrainForTemple(jcD, terrain.mesh, terrain.meta, jcD.origin, jcBase);
  return { jingci };
  }, (r) => ({ jingci } = r));
  await seg('净慈寺外、清树', async () => {
  // 寺外：湖边土路、万工池、碑亭前石板路、上塔石阶路、东院石板路、寺后树林（data/features/jingcisi.json 的 surround）
  const jcS = (jingcisi as unknown as { surround: JingciSurround }).surround;
  {
    const off = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
    const slabMat = new THREE.MeshStandardMaterial({ map: slabTexture(), color: '#b9b3a7', roughness: 0.95, ...off });
    const O = jcD.origin, P = jcD.plaza;
    const sur = createJingciSurround(jcS, {
      mesh: terrain.mesh, meta: terrain.meta, stone: bridgeMats.deck, slab: slabMat, dirt: cwTex.dirt,
      avoid: (x, z) => nearTemple(jcD, O, x, z, 6),
      inLake: pip(geo.lake.outer[0] as [number, number][]),
      keep: (x, z) => x > -273 && x < -245 && z > 3152 && z < 3173, // 碑亭、白墙底下的地形不动
      plaza: { x0: O[0] + P.x0, x1: O[0] + P.x1, z0: O[1] + P.z0, z1: O[1] + P.z1, mat: new THREE.MeshStandardMaterial({ map: slabTexture(), color: '#c9c3b6', roughness: 0.95, ...off }) },
      axis: { x: O[0], z0: O[1] + P.z0, z1: O[1] + (jingci.userData.pathStartZ as number), width: jcD.path?.width ?? 4, mat: new THREE.MeshStandardMaterial({ map: jcPathTexture(), color: '#a39d92', roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }) },
    });
    scene.add(sur);
    // 万工池水面：和西湖同一套水（静水），单独一面镜子在池水高度，只画 JC_REFLECT 图层（天空、地形、雷峰塔、碑亭、寺、寺外、随机植被）；镜头 400 米内、300 米以下才更新倒影
    for (const o of [atmo.sky, terrain.mesh, leifeng, lfGrp, jingci, sur, vegGroup]) o.traverse((c) => c.layers.enable(JC_REFLECT));
    const pc = new THREE.Vector3(-292, 0, 3176);
    const pw = createCanalWater(sur.userData.pondWaterPos, { normals, sunDir: atmo.sunDir, waterColor: WATER, layer: JC_REFLECT, near: (p) => p.y < 300 && Math.hypot(p.x - pc.x, p.z - pc.z) < 400 });
    pw.name = '万工池水面';
    scene.add(pw);
    water.hideInReflection.push(pw);
    // 同样的贴图、材质只留一份，再趁加载时每帧传几张上显卡（12-03 用户：去净慈一卡一卡——第一次进画面约 90 张贴图一起上传）
    const shared = [jingci, sur].map((g) => shareMaterials(g));
    console.log('[净慈寺] 贴图', shared.map((r) => r.textures.join(' → ')).join('；'), ' 材质', shared.map((r) => r.materials.join(' → ')).join('；'));
    const warm = new Set<THREE.Texture>();
    for (const g of [jingci, sur, lfGrp]) g.traverse((o) => { if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) for (const t of ['map', 'normalMap'] as const) { const tx = (m as THREE.MeshStandardMaterial)[t]; if (tx) warm.add(tx); } });
    const wl = [...warm];
    const step = () => { for (let k = 0; k < 4 && wl.length; k++) renderer.initTexture(wl.pop()!); if (wl.length) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  { // 寺院范围和外面 22 米（压地形的余量 + 大树树冠）、寺外的路、池、石阶边上的随机树、灌木缩成 0（只缩不删，T03）
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3();
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
        if (v.x < -480 || v.x > -30 || v.z < 3010 || v.z > 3450) continue;
        if (nearTemple(jcD, jcD.origin, v.x, v.z, 22) || distToPolyline(jcS.road.pts, v.x, v.z) < 4 || distToPolyline(jcS.stairs.pts, v.x, v.z) < 3 || distToPolyline(jcS.pavilionPath.pts, v.x, v.z) < 3 || distToPolyline(jcS.eastLink.pts, v.x, v.z) < 3 || distToPolyline(jcS.pond.ring as [number, number][], v.x, v.z) < 6) { o.setMatrixAt(i, zero); ch = true; }
      }
      if (ch) o.instanceMatrix.needsUpdate = true;
    });
  }

  // 调试：?shadowtest 在相机目标处放一个红方块（投影）和一块普通白板（受影）
  if (query.has('shadowtest')) {
    const cq = query.get('cam')?.split(',').map(Number);
    const tx = cq ? cq[3] : 0, tz = cq ? cq[5] : 0, ty = terrain.heightAt(tx, tz);
    const box = new THREE.Mesh(new THREE.BoxGeometry(4, 10, 4), new THREE.MeshStandardMaterial({ color: '#c03030' }));
    box.position.set(tx, ty + 5, tz);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
    plate.rotation.x = -Math.PI / 2;
    const sh = new THREE.Vector3(-atmo.sunDir.x, 0, -atmo.sunDir.z).normalize(); // 影子朝向
    plate.position.set(tx + sh.x * 12, ty + 0.6, tz + sh.z * 12);
    scene.add(box, plate);
  }

  });
  // 所有 PBR 材质接上级联阴影；桥、塔、亭、堤都投影和受影
  // 静态网格按材质合并（2026-12-06 性能第 2 步，docs/performance/性能诊断和优化-2026-12-06.md；scene/mergeScene.ts）。要在接阴影材质之前：接过 CSM 的材质各带自己的 onBeforeCompile，就按对象分不能按参数合了。
  // ?nomerge 不合（主地图自查按一栋栋房子找，check.mjs、__xihu.coplanar 用它）
  /** 能点的、单独合并的景点（?stream 时后台还没补上的先不在里面：读的时候才取，补上一个就有一个） */
  const pickList = () => [bridge, jdb, xlb, tomb, pagoda, leifeng, jingci, quyuan, yuewang, yulou, gushanPark, guozhuang, baiyunan, qianwangci, sudiBridges, hall, santanGrp, huagangGrp, yudaiGrp, ...(pav ? [pav] : [])].filter((o): o is THREE.Object3D => !!o);
  const mergeDone = new WeakSet<THREE.Object3D>();
  preUploadSettled = (o) => { let t: THREE.Object3D = o; while (t.parent && t.parent !== scene) t = t.parent; return mergeDone.has(t) || query.has('nomerge'); };
  const mergeNow = (label: string) => {
    preUploadDirty = true; // 合并出来的网格挂在下层，场景收不到“加了东西”，这里标一下（省内存第 4、5 项）
    if (query.has('nomerge')) return;
    const exclude = new Set<THREE.Object3D>([terrain.mesh, vegGroup, atmo.sky, water.mesh, ...(hillDetGroup ? [hillDetGroup] : [])]);
    scene.traverse((o) => { if (o.name === '积云') exclude.add(o); });
    const st = mergeScene(scene, { exclude, done: mergeDone, label, cell: +(query.get('mcell') ?? 50), coarse: +(query.get('mcoarse') ?? 1500), heavyTris: +(query.get('mheavy') ?? 30000), pickables: pickList() });
    console.log(`[合并] ${label} ` + JSON.stringify(st));
    (window as unknown as { __mergeStats: unknown[] }).__mergeStats = [...((window as unknown as { __mergeStats?: unknown[] }).__mergeStats ?? []), [label, st]];
  };
  await loadingPaint('正在准备画面……', 0.2);
  mergeNow('西湖');
  tmark('合并网格');
  const done = new Set<THREE.Material>();
  const setupShadows = () => scene.traverse((o) => { // 杭州城后加进来时再调一次（同一个 done 集合，材质不会接两次）
    if (!(o instanceof THREE.Mesh) || o === water.mesh || o === atmo.sky) return;
    if (o !== terrain.mesh) { o.castShadow = !o.userData.noCastShadow; o.receiveShadow = !o.userData.noReceiveShadow; } // 贴地的大平面（城内地面、街巷、岸带）不投影：远处级联分辨率低，自己挡自己出同心纹（阴影痤疮）
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m instanceof THREE.MeshStandardMaterial && !done.has(m)) {
        // CSM 会覆盖 onBeforeCompile；地形材质原来的（混合贴图）要接在后面
        const own = m.onBeforeCompile;
        csm.setupMaterial(m);
        const csmHook = m.onBeforeCompile;
        if (own !== THREE.Material.prototype.onBeforeCompile) {
          m.onBeforeCompile = (sh, r) => { csmHook.call(m, sh, r); own.call(m, sh, r); };
        }
        // 12-17：后加进来的景点（夕照寺在第一次接阴影之后才生成）材质可能已经按没接阴影的样子编好了。换了 onBeforeCompile 程序不会自己重编，
        // 旧程序把 4 层级联的太阳光全叠上，整座寺亮几倍（瓦发灰、青砖发白）；哪天别的原因触发重编又变回正常，看着"一会儿白一会儿黑"。标一下让它重编
        m.needsUpdate = true;
        done.add(m);
      }
    }
  });
  setupShadows();

  // D=2（低档）湖面倒影一直画天、主地形、山上的树、山的叠加细节、积云（别的按离镜头远近，perfTier.ts）。要在 perf.tag 之前
  for (const o of [atmo.sky, terrain.mesh, vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])]) o.traverse((c) => c.layers.enable(LAKE_BASIC_LAYER));
  scene.traverse((o) => { if (o.name === '积云') o.traverse((c) => c.layers.enable(LAKE_BASIC_LAYER)); });
  // 灯也进低档倒影的图层（12-11 手机第 5 步）。原来低档倒影相机只看这一层，灯不在里面，倒影那一遍一盏灯都没有（山、树的倒影偏暗），
  // 和主画面灯光配置不同，三维库每个材质每帧要在两套着色器之间重查一次（俞楼每帧 810 次绘制里 362 次）。中档、高档倒影本来就有灯。?darkrefl 回到原来
  if (!query.has('darkrefl')) scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(LAKE_BASIC_LAYER); });
  perf.tag(scene); // 远处阴影、湖面倒影的图层（perfTier.ts）
  tmark('阴影材质');
  // 着色器提前编好（2026-12-08 性能 Part XI 第 2 项）：第一帧里约 0.35 秒在等着色器链接（getProgramInfoLog）。显卡支持并行编译时，
  // 这里先把场景里的材质交给驱动在后台编，主线程接着生成夕照寺、画做旧墙，第一帧取现成的。
  // 要编两套：画到屏幕上的一套，画到渲染目标（湖面、河面倒影）的一套（往渲染目标画时不做色调映射、输出线性颜色，是另一组程序；
  // Part VIII 只编了第一套，89 个里覆盖 33 个，第一帧没快）。编好的程序按参数缓存，第一帧照常按自己的参数取，画法不变。?noprecomp 对照
  if (!query.has('noprecomp')) {
    void renderer.compileAsync(scene, camera);
    const rt = new THREE.WebGLRenderTarget(1, 1), prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(rt); const pRT = renderer.compileAsync(scene, camera);
    // 第三套：阴影那一遍的深度材质（12-08 量：第一帧新编的 50 个程序里 47 个是它）。照 three.js 画阴影时挑深度材质的规则
    // （WebGLShadowMap.getDepthMaterial：带透明裁切的贴图才单独一份，正反面翻过来）临时换上，同步编一遍马上换回原材质。
    // 程序按参数共用，画阴影时自己那份深度材质参数一样就直接用上。临时材质不释放（释放了程序会被删掉）
    const SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as Record<THREE.Side, THREE.Side>;
    const depthOf = (m: THREE.Material) => {
      const s = m as THREE.MeshStandardMaterial, d = new THREE.MeshDepthMaterial();
      d.side = m.shadowSide ?? SIDE[m.side]; d.alphaMap = s.alphaMap ?? null; d.alphaTest = m.alphaToCoverage || m.userData.a2c ? 0.5 : m.alphaTest; d.map = s.map ?? null;
      d.displacementMap = s.displacementMap ?? null; d.displacementScale = s.displacementScale ?? 1; d.displacementBias = s.displacementBias ?? 0; d.visible = m.visible;
      return d;
    };
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [], dmCache = new Map<THREE.Material, THREE.Material>();
    const dm = (m: THREE.Material) => { let d = dmCache.get(m); if (!d) { d = depthOf(m); dmCache.set(m, d); } return d; };
    scene.traverse((o) => {
      const me = o as THREE.Mesh; if (!me.isMesh || !me.castShadow || !me.material) return;
      swapped.push([me, me.material]);
      me.material = me.customDepthMaterial ?? (Array.isArray(me.material) ? me.material.map(dm) : dm(me.material));
    });
    const fog0 = scene.fog; scene.fog = null; // 画阴影那一遍不带雾（three 画阴影时不传场景）
    const pDepth = renderer.compileAsync(scene, camera);
    scene.fog = fog0;
    for (const [me, m] of swapped) me.material = m;
    renderer.setRenderTarget(prevRT);
    void Promise.all([pRT, pDepth]).then(() => rt.dispose());
    tmark('着色器交给驱动后台编');
  }
  // 初始视角：大致是 1911 年《断桥残雪》的机位，站在桥的东南、外湖岸边往西北看
  const h = THREE.MathUtils.degToRad(duanqiao.placement.heading);
  const ax = new THREE.Vector3(Math.sin(h), 0, -Math.cos(h)); // 桥轴，指向东北
  const side = new THREE.Vector3(Math.cos(h), 0, Math.sin(h)); // 指向东南
  const bc = new THREE.Vector3(duanqiao.placement.x, 0, duanqiao.placement.z); // 桥心
  camera.position.copy(bc).add(ax.clone().multiplyScalar(45)).add(side.multiplyScalar(70));
  camera.position.y = Math.max(4, terrain.heightAt(camera.position.x, camera.position.z) + 2.5);
  controls.target.set(bc.x - 60 * Math.sin(h), 4, bc.z + 60 * Math.cos(h));
  // 断桥的预设视角就是这个默认机位；要在 ?cam= 覆盖之前记下来
  const homeView = { position: camera.position.clone(), target: controls.target.clone() };
  // 开场镜头绕断桥转（12-11，12-10 文档 Part VII，scene/attract.ts）：照片淡出以后往湖心那边摆一次，出齐以后用户还没碰过就在水面上来回慢慢摆，一碰就停。
  // 网址带 ?cam=、演示、回归截图（冻住时间的）、系统里关了动画的不转。?noattract 关掉（截开场照片、对照用）。?attract=摆一次的度数,秒数,来回摆的度数,一个来回的秒数 调快慢
  const attractQ = (query.get('attract') ?? '').split(',').map(Number);
  // 手机上开场那一次只转 4 秒（电脑 8 秒）：转的时候一直在画，手机上一帧约 0.1 秒，抢后台补景点的时间。
  // 12-12 线上手机 4G、人不动，和 ?noattract 交替量 5 轮：8 秒晚 1.1–1.4 秒，超过用户定的 1 秒（第三方量到 1.0–2.2 秒），4 秒晚约 0.5 秒。电脑 8 秒没有变晚
  // 手机界面（下面 setupPhoneUi）告诉开场转动：点“确定”“退出”、第一次点画面进全屏不算碰，竖屏提醒盖着时先不转（12-12 用户在 S20 上发现点了“确定”画面就不动了）
  let phoneUiApi: PhoneUiApi | undefined;
  const phoneSwing = (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600) || MOBILE; // 平板也是（12-16）
  const attract = query.has('cam') || query.has('noattract') || query.has('demo') || (window as unknown as { __xihuFreezeAt?: number }).__xihuFreezeAt !== undefined || matchMedia('(prefers-reduced-motion: reduce)').matches ? null
    : createAttract(camera, controls.target, { pivot: new THREE.Vector3(bc.x, 4, bc.z), home: homeView, swingDeg: attractQ[0] || undefined, swingSec: attractQ[1] || (phoneSwing ? 4 : undefined), orbitDeg: attractQ[2] || undefined, orbitSec: attractQ[3] || undefined,
      // 12-15 试过加载中沿白堤缓缓前进（断桥 → 锦带桥方向），一顿一顿的，用户否了。留着对照：?dolly=速度（米/秒）
      dolly: query.has('dolly') ? { dir: new THREE.Vector3(jd.x - bc.x, 0, jd.z - bc.z).normalize(), speed: +(query.get('dolly') || 2) } : undefined,
      classify: (e) => phoneUiApi?.classify(e), hold: () => !!phoneUiApi?.rotateShowing() });
  // 12-15 试验（录对照视频，默认不开）：?nearfirst 开场看得到的景点先补；?swingnear 等它们补完才摆；?swingpause 摆的时候后台暂停
  const NEAR_FIRST = ['保俶塔', '保俶塔周边', '平湖秋月', '湖心亭、阮公墩', '郭庄', '刘庄', '岳王庙', '俞楼', '西泠印社', '孤山公园', '放鹤亭', '坚匏别墅', '抱青别墅', '孤云草舍', '抱朴道院'];
  const SW_NEAR = query.has('swingnear'), SW_PAUSE = query.has('swingpause');
  let swingGone = false, swingNearOk = !SW_NEAR;
  const trySwing = () => { if (swingGone && swingNearOk) attract?.start(); };
  // 12-16 试验（默认开，只在分支上，只在电脑上）：照片淡出以后原来 3D 实时转的那一下换成预先录好的高清视频（scene/openingVideo.ts，tools/opening-video.mjs 录）：
  // 12 秒，转出去 12 度、停 2 秒、转回来，放完换回 3D 停在开场机位，其余照原样。手机照原样不动（3D 转 35 度、4 秒）。?novideo 关掉；?dolly、?swingnear 试验时也不放
  const animShift = { w: 0, a: 0 }; // 云和水的时间往前拨多少秒（视频交回来时对上视频那一帧）
  const OV = attract && !phoneSwing && !LITE && !query.has('novideo') && !query.has('dolly') && !SW_NEAR
    ? createOpeningVideo(`${import.meta.env.BASE_URL}opening.mp4`, { deg: -12, outSec: 5, hold: 2, t0: 100 }, {
      syncTime: (T) => { const t = clock.getElapsedTime(); animShift.w = T - t; animShift.a = T - (t - cloudPaused); idle.invalidate(); },
      placeDeg: (d) => { attract.peek(d); idle.invalidate(); },
      done: () => { attract.restNow(); idle.invalidate(); },
      over: () => setTimeout(() => { if (!(window as unknown as { __xihuAllDone?: boolean }).__xihuAllDone) document.getElementById('loading-wait')?.classList.add('on'); }, 1500), // 等 1.5 秒还没出齐才出：高配电脑放完一两秒就出齐，不让它闪一下
    }) : null;
  if (!OV) { const e = document.getElementById('opening-video') as HTMLVideoElement | null; if (e) { e.removeAttribute('src'); e.load(); e.remove(); } } // index.html 提早放的视频，不用就拿掉、停止下载
  if (attract) onLoadingGone = OV ? () => OV.go(() => { swingGone = true; trySwing(); }) : () => { swingGone = true; trySwing(); };
  // 调试用：?cam=x,y,z,tx,ty,tz 指定机位和目标点
  const cam = query.get('cam')?.split(',').map(Number);
  if (cam && cam.length === 6 && cam.every(Number.isFinite)) {
    camera.position.set(cam[0], cam[1], cam[2]);
    controls.target.set(cam[3], cam[4], cam[5]);
  }
  controls.update();

  // 雷峰夕照寺（约 1915；12-06 用户审过 design/xizhaosi.html 设计稿 3："你去 3D 的大图上先打个地基吧"）：塔北脚小岬西北岸，先打地基、再盖房子（12-06 用户："把夕照寺的房子盖上"，xizhaosiPlace.ts）。?noxz 对照。
  // 放在所有地形处理之后：原来放在三生石旁边，后面净慈寺寺外按 1937 年湖岸又把驳岸里侧的格点压回水下，驳岸东北头立在水里
  if (!query.has('noxz')) { const xz = placeXizhaosi(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], bridgeMats.deck, { foundation: false, grass: new THREE.MeshStandardMaterial({ map: grass, roughness: 1, color: new THREE.Color().setRGB(0.95, 1.3, 0.8, THREE.LinearSRGBColorSpace) }) /* 驳岸里侧草地：同白云庵平台 */ }); scene.add(xz); console.log('[夕照寺] 改格点', xz.userData.terrainChanged, '清树', xz.userData.vegHidden); tmark('夕照寺'); }
  // 夕照寺寺外（12-17 用户："周围是不是多加一些树""不要搞得像现在的高尔夫球场一样"）：岬上成团的树、湖边柳、墙外竹、灌木、上塔土路、地面深浅斑块。?noxzsur 对照
  if (!query.has('noxz') && !query.has('noxzsur')) { const xs = createXizhaosiSurround({ mesh: terrain.mesh, meta: terrain.meta, inLake: pip(geo.lake.outer[0] as [number, number][]), dirt: cwTex.dirt }); scene.add(xs); (window as unknown as { __xzsTrees?: unknown; __xzsGroup?: THREE.Object3D }).__xzsTrees = xs.userData.treeList; (window as unknown as { __xzsGroup?: THREE.Object3D }).__xzsGroup = xs; console.log('[夕照寺寺外] 树', xs.userData.trees); tmark('夕照寺寺外'); }

  // 小有天园（约 1915，残园；12-14 用户审过 design/xiaoyoutian.html 设计稿 3："接下来你就去原土 3D 上打地基吧"）：净慈寺西、湖边土路南，xiaoyoutianPlace.ts。
  // v5 盖房子（12-14 用户："可以，你把房子盖上去吧"）：门屋、矮屋、看守屋、土墙、乱石墙、竹林、树、柱础、题刻、残亭；?xytfoundation 只看地基，?noxyt 对照。第一帧以后在后台放，不拖画面出来的时间
  await seg('小有天园', async () => {
    if (query.has('noxyt')) return;
    const xyt = await placeXiaoyoutian(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], { foundation: query.has('xytfoundation') });
    xyt.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; } }); // 天光按比例降（同 setupEnvScale：后台段加进来，赶不上那一次）
    scene.add(xyt); console.log('[小有天园] 改格点', xyt.userData.terrainChanged, '清树', xyt.userData.vegHidden);
  });

  // 蕉石鸣琴（约 1915，丁家山东北脚荒坡；12-14 用户审过 design/jiaoshi.html 设计稿 2："首先建立地基"）：jiaoshiPlace.ts。
  // v3 地基：石壁、蕉屏、石床石几、残磴道、方亭台基、八角亭残台基、荒坡地皮。v4 全套（12-14 用户："把房子盖上去，然后去测量"）：截干老树、藤、灌木细竹、方亭。?jsfoundation 只看地基，?nojs 对照
  await seg('蕉石鸣琴', async () => {
    if (query.has('nojs')) return;
    const js = placeJiaoshi(terrain, [vegGroup, ...(hillDetGroup ? [hillDetGroup] : [])], { foundation: query.has('jsfoundation'), shownAt: liuzhuang.userData.shownAt as ((x: number, z: number) => number) | undefined });
    js.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; } });
    { const hide = (query.get('jshide') ?? '').split(',').filter(Boolean); /* 帧率排查（12-14 Codex 复测近景掉 20%）：?jshide=灌木,细竹高草 关掉某几样，?jsnoshadow 都不投影 */
      js.traverse((o) => { if (hide.includes(o.name)) o.visible = false; if (query.has('jsnoshadow')) o.castShadow = false; }); }
    (window as unknown as { __jsToggle: unknown }).__jsToggle = (names: string[], vis: boolean) => { js.traverse((o) => { if (names.includes(o.name)) o.visible = vis; }); idle.invalidate(); };
    scene.add(js); console.log('[蕉石鸣琴] 清树', js.userData.vegHidden);
  });

  // 夕照山"着色为主"（2026-12-14 用户："雷峰塔下的山现在还是毛坯山"，"照宝石山的办法做"，"树写意、象征性弄弄就行了"）：
  // 和宝石山一样把连片林子画在地面颜色图上（地形第三张叠加图），不加任何物体，绘制次数、三角形、倒影都不变。
  // 不在核心里：第一帧以后在后台算（Worker），不影响画面出来的时间。?noxzs 对照
  await seg('夕照山着色', async () => {
    if (query.has('noxzs')) return;
    const lp = leifengta.placement as { x: number; z: number };
    // 12-15 南屏山并进来（用户：“山跟别的山没什么太大区别”）：框往南扩到 3950、往西到 -800，净慈寺院里让开；?nonp 回到只有夕照山
    const np = !query.has('nonp');
    const xo: HillDetailOpts = { box: { x0: np ? -800 : -600, x1: 200, z0: 2640, z1: np ? 3950 : 3200 }, heightAt: terrain.heightAt, summit: { x: lp.x, z: lp.z }, px: 1.25, cover: 'xizhao', label: '夕照山颜色图', ...(np ? { exclude: nanpingExclude, excludeName: 'nanping' as const } : {}) };
    const tex = await hillColorMapAsync(xo);
    setTerrainOverlay(terrain.mesh, tex, [xo.box.x0, xo.box.z0, xo.box.x1, xo.box.z1], 3);
    // 树写意几棵（12-14 用户："一棵树都没有也不行"）：山脊一排、塔东一丛、林子里零星小树，夕照寺、白云庵、南屏碑亭四周让开
    if (!query.has('noxzt')) { // ?noxzt：不种树，只着色（12-14 量性能对照）
    const xt = createXizhaoTrees(terrain.heightAt, { x: lp.x, z: lp.z }, [[-246, 2753, 45], [byP.x0, byP.z0, 55], [-254, 3163, 25]]);
    scene.add(xt.group); console.log('[夕照山] 树', xt.count, '棵');
    if (np) { const jf = (jingcisi as unknown as { surround: JingciSurround }).surround.forest as unknown as { x0: number; x1: number; z0: number; z1: number }; const nt = createNanpingTrees(terrain.heightAt, [[-375, 3228, -204, 3403], [-149, 3233, -85, 3289], [-505, 3160, -305, 3450], [jf.x0, jf.z0, jf.x1, jf.z1]]); scene.add(nt.group); (window as unknown as { __npTrees?: THREE.Group }).__npTrees = nt.group; console.log('[南屏山] 树', nt.count, '棵'); } // __npTrees：fps.mjs --toggle 用
    }
    // 不调 invalidate：段完 tmark 会 idle.kick() 画两帧。invalidate 算“有动静”，人不动也接着画 10 秒低频，手机上把后面的远看版拖慢约 2.5 秒（12-14 量出来）
  });

  // 灵隐、飞来峰、韬光、北高峰一带山色（2026-12-15 第一轮；用户："先做第一轮，出效果图给我看"）：地形第四张叠加图，按比谷底高多少分山坡（lingyinCover），
  // 飞来峰石灰岩偏灰白；寺院让开（lingyinMask）。树：山脊山头成丛、山脚谷底成团、坡上很少。?nolys 关掉对照，__lyTrees 给 fps.mjs --toggle
  await seg('灵隐山色', async () => {
    if (query.has('nolys')) return;
    const lo: HillDetailOpts = { box: { x0: -5750, x1: -4400, z0: 1200, z1: 2380 }, heightAt: terrain.heightAt, px: 1.5 /* 1.25 时手机这一段 0.5 秒超线，Worker 逐像素算是大头 */, cover: 'lingyin', mask: lingyinMask, maskName: 'lingyin', label: '灵隐山色图' };
    const tex = await hillColorMapAsync(lo);
    setTerrainOverlay(terrain.mesh, tex, [lo.box.x0, lo.box.z0, lo.box.x1, lo.box.z1], 4, { rock: [0.82, 0.8, 0.74] });
    const lt = createLingyinTrees(terrain.heightAt, lo.box, [[-4805, 2000, 140], [-5335, 1793, 55], [-5225, 1458, 50], [-4470, 2380, 75], [-4716, 2402, 30]]);
    scene.add(lt.group); (window as unknown as { __lyTrees?: THREE.Group }).__lyTrees = lt.group; console.log('[灵隐山] 树', lt.count, '棵');
  });

  // 三天竺一带山色（2026-12-15 第二轮；用户："可以，你开始做吧"）：地形第五张叠加图，做法同灵隐（lingyinCover）；往北和第四张重叠 60 米免得接缝；
  // 原地形是岩石的地方不盖（中天竺西边光秃坡）；寺院按院墙软让开、三生石四周 60 米不动（tianzhuMask）。?notzs 关掉对照，__tzTrees 给 fps.mjs --toggle
  await seg('天竺山色', async () => {
    if (query.has('notzs')) return;
    const to: HillDetailOpts = { box: { x0: -5850, x1: -4350, z0: 2260, z1: 3700 }, heightAt: terrain.heightAt, px: 2 /* 1.5 时手机这一段 0.54 秒、1.75 时 0.46–0.53 秒，面积比灵隐大三成；西、南边各收 50 米 */, cover: 'lingyin', mask: tianzhuMask, maskName: 'tianzhu', label: '天竺山色图' };
    const tex = await hillColorMapAsync(to);
    setTerrainOverlay(terrain.mesh, tex, [to.box.x0, to.box.z0, to.box.x1, to.box.z1], 5);
    const tt = createLingyinTrees(terrain.heightAt, { ...to.box, z0: 2340 }, [], { mask: tianzhuMask, seed: 1918, name: '天竺山·树' }); // 树从 z 2380 起（第一轮的树到 2340）
        scene.add(tt.group); (window as unknown as { __tzTrees?: THREE.Group }).__tzTrees = tt.group; console.log('[天竺山] 树', tt.count, '棵');
  });

  // 双击导航：景点飞到预设视角，别处以点为中心拉近，天空回全景
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const hj = THREE.MathUtils.degToRad(jd.heading);
  const jdAx = V(Math.sin(hj), 0, -Math.cos(hj)), jdSide = V(Math.cos(hj), 0, Math.sin(hj));
  const pg = (pagoda as THREE.Object3D | undefined)?.position ?? V(geo.baochuta.x, terrain.heightAt(geo.baochuta.x, geo.baochuta.z), geo.baochuta.z); // 手机上保俶塔挪到后面补时按数据放（和补出来时同一个算法）
  const GUSHAN = { x: -889, z: 742 }; // OSM 孤山岛屿节点
  const GZF = (guozhuangData as unknown as YueData).frame; // 郭庄原点（= guozhuang.position；?stream 时郭庄还没生成，标签按数据放）
  // 手机先出湖时雷峰塔挪到后面补，标签按数据放（和补出来时同一个算法）
  const lfP = (leifeng as THREE.Object3D | undefined)?.position ?? V(leifengta.placement.x, terrain.heightAt(leifengta.placement.x, leifengta.placement.z), leifengta.placement.z);
  const landmarks: Landmark[] = [
    { name: '碑亭', x: pavPos.x, z: pavPos.z, radius: 10, nearOnly: true,
      view: { position: pavPos.clone().add(V(14, 4, 12)), target: pavPos.clone().add(V(0, 2, 0)) } },
    { name: '锦带桥', x: jd.x, z: jd.z, radius: 22,
      view: { position: V(jd.x, 0, jd.z).add(jdSide.clone().multiplyScalar(45)).add(jdAx.clone().multiplyScalar(18)).setY(6), target: V(jd.x, 3, jd.z) } },
    { name: '断桥', x: duanqiao.placement.x, z: duanqiao.placement.z, radius: 35, view: homeView },
    { name: '苏小小墓', x: sx.x, z: sx.z, radius: 6, nearOnly: true,
      view: { position: V(sx.x - 12, 3.5, sx.z + 10), target: V(sx.x, sxGround + 2, sx.z) } },
    { name: '西泠桥', x: xilingqiao.placement.x, z: xilingqiao.placement.z, radius: 35,
      // 和甘博 1918 年那张同一侧：从桥的西南面（岳湖一侧）水上看，透过桥洞看宝石山和保俶塔
      view: (() => {
        const hx = THREE.MathUtils.degToRad(xilingqiao.placement.heading);
        const sw = V(Math.cos(hx), 0, Math.sin(hx)); // 垂直于桥轴、朝西南
        return { position: V(xilingqiao.placement.x, 2.2, xilingqiao.placement.z).add(sw.multiplyScalar(45)), target: V(xilingqiao.placement.x, 4, xilingqiao.placement.z) };
      })() },
    // 杭州城（C 类背景，第 1 步：城墙、城门、城内地面）：从湖西南上空往东北看整座城
    { name: '杭州城', x: 1900, z: 900, radius: 60, nearOnly: true,
      view: { position: V(-700, 650, 2900), target: V(1900, 0, 700) } },
    { name: '保俶塔', x: pg.x, z: pg.z, radius: 70,
      view: { position: V(pg.x + 45, pg.y + 18, pg.z + 110), target: V(pg.x, pg.y + 20, pg.z) } },
    { name: '雷峰塔', x: lfP.x, z: lfP.z, radius: 60,
      // 从湖上往南看，和二我轩《雷峰夕照》那张差不多的方向
      view: { position: V(lfP.x - 60, 12, lfP.z - 420), target: V(lfP.x, lfP.y + 18, lfP.z) } },
    { name: '蒋庄', x: -945, z: 3035, radius: 90,
      // 12-04 蒋庄（小万柳堂）进主场景：小南湖上从东南往西北看，主楼正面、寂照亭、南岸石栏
      view: { position: V(-900, 14, 3105), target: V(-945, 5, 3035) } },
    { name: '湖心亭', x: HX.huxin.center[0], z: HX.huxin.center[1], radius: 120,
      // 12-04 用户："湖心亭的 tab 应该指向湖心亭 zoom in"：从东南湖上斜看全岛，南门牌坊、层楼在画面里（原来是两岛远景）
      view: { position: V(HX.huxin.center[0] + 48, 16, HX.huxin.center[1] + 62), target: V(HX.huxin.center[0] - 2, 3, HX.huxin.center[1] - 4) } },
    { name: '钱塘江', x: 800, z: 6500, radius: 1200,
      // 12-03 用户："顶上的景点 tab，应该加一个钱塘江"：从上游江面上空往下游（东北）看，左边北岸和六和塔，江面一直铺到闸口、南星桥
      view: { position: V(-2550, 90, 7820), target: V(600, -3, 6150) } },
    { name: '六和塔', x: LIUHE.x, z: LIUHE.z, radius: 90,
      // 江滩东南往西北看（同 Lockhart、二我轩老照片的方向）
      view: { position: V(LIUHE.x + 62, Math.max(3, terrain.heightAt(LIUHE.x + 62, LIUHE.z + 100) + 2), LIUHE.z + 100), target: V(LIUHE.x, liuheY + 26, LIUHE.z) } }, // 12-04 用户："六和塔的tab离开六和塔太远"，拉近到塔占画面大半
    // 雷峰夕照寺：湖上西北往东南看，寺在岬的西北岸、背后雷峰塔（12-06）
    { name: '夕照寺', x: -246, z: 2753, radius: 50, // v5 盖了房子（12-06）
      view: { position: V(-345, 45, 2650), target: V(-240, 4, 2760) } },
    // 蕉石鸣琴：照 1911 二我轩照片，坡下灌木丛里往西南看蕉屏、石壁、截干老树（12-14 v4）
    { name: '蕉石鸣琴', x: -1505, z: 2158, radius: 45,
      view: { position: V(-1488, 12, 2145), target: V(-1503, 9, 2161) } },
    // 小有天园：湖边土路西北往东南看门屋、土墙、竹林，院里残基和池在后面（12-14 v5）
    { name: '小有天园', x: -425, z: 3245, radius: 70,
      view: { position: V(-472, 24, 3158), target: V(-428, 6, 3238) } },
    { name: '白云庵', x: byP.x0 + 15, z: byP.z0 + 25, radius: 70,
      // 布里斯托 Ar01-026 的方向：湖上看门楼、码头、沿水花窗长墙
      view: { position: V(byP.x0 - 42, 2.5, byP.z0 + 14), target: V(byP.x0 + 4, 4, byP.z0 + 18) } },
    { name: '净慈寺', x: jcD.origin[0], z: jcD.origin[1] + 70, radius: 110,
      // 从西北高处往东南看整座寺，南屏晚钟碑亭在左前
      view: { position: V(jcD.origin[0] - 150, jcBase + 95, jcD.origin[1] - 110), target: V(jcD.origin[0] + 5, jcBase + 4, jcD.origin[1] + 70) } },
    { name: '郭庄', x: GZF.x, z: GZF.z, radius: 90,
      // 西里湖上往西看：景苏阁、月洞门、船埠，左边乘风邀月轩，右边假山和赏心悦目亭
      view: { position: V(GZF.x + 85, 9, GZF.z + 22), target: V(GZF.x + 8, 3, GZF.z + 4) } },
    { name: '刘庄', x: -1470, z: 2330, radius: 150,
      // 西里湖上东南往西北看：临水楼、主楼台基、驳岸、码头，后面丁家山
      view: { position: V(-1330, 70, 2470), target: V(-1475, 0, 2340) } },
    // 放鹤亭：北里湖上东北往西南看亭、九曲桥和后面的林和靖墓（2026-12-04）
    { name: '放鹤亭', x: -790, z: 560, radius: 45,
      view: { position: V(-748, 16, 512), target: V(-795, 3, 566) } },
    // 坚匏别墅：湖上东南往西北看门楼、园子和山上主楼（2026-12-04）
    { name: '坚匏别墅', x: -216, z: -160, radius: 60,
      view: { position: V(-170, 45, -40), target: V(-216, 22, -160) } },
    // 抱青别墅：北里湖上东南往西北看南立面、山墙（2026-12-04）
    // 抱朴道院：葛岭南坡上空东南往西北看山门、石板路、道院、初阳台（2026-12-05 打地基）
    // 下天竺：寺前东南高处往西北看（2026-12-05 打地基）
    { name: '中天竺', x: -4770, z: 2740, radius: 70,
      view: { position: V(-4700, 110, 2880), target: V(-4770, 66, 2760) } },
    { name: '上天竺', x: -5520, z: 3460, radius: 90,
      view: { position: V(-5380, 190, 3610), target: V(-5530, 125, 3450) } },
    { name: '天竺香道', x: -4800, z: 2800, radius: 400,
      view: { position: V(-4300, 420, 3300), target: V(-4850, 60, 2700) } },
    { name: '下天竺', x: -4470, z: 2380, radius: 70,
      view: { position: V(-4420, 110, 2490), target: V(-4475, 62, 2400) } },
    // 三生石：石前东边泥路上往西看刻字面（2026-12-05）
    // 龙井：亭前下坡东北往西南看过溪亭、石阶、泉台（2026-12-05 打地基）
    { name: '龙井', x: -3845, z: 4088, radius: 70,
      view: { position: V(-3751, 135, 4016), target: V(-3845, 95, 4090) } },
    // 吴山：12-05 用户给的截图视角——山顶小庙后上方往北偏西看，近处小庙和石灰岩、山脊路上的民居，远处满城屋顶、西湖、宝石山保俶塔
    //（原来：东北方山腰上空往西南看，position (1440, 140, 2330)、target (1268, 62, 2490)）
    // 胡雪岩故居：元宝街东南上空往西北看（设计页 bird 机位，12-06 打地基）
    // 鼓楼：御街北边上空往南看城台、门洞（1933 照片的方向，12-06 打地基）
    { name: '鼓楼', x: 1943.5, z: 2293.7, radius: 50,
      view: { position: V(1943.1, 36, 2248.3), target: V(1943.5, 14.6, 2293.7) } },
    { name: '武林门', x: 388, z: -1229, radius: 40, // 2026-12-14 换专门城楼（还在通用城门的老位置，按 1937 图挪位置另做）
      view: { position: V(328, 24, -1192), target: V(388, 15, -1229) } },
    { name: '胡雪岩宅', x: 2044, z: 2370, radius: 80, // 按钮名（12-06 用户："tab 胡雪岩故居改成胡雪岩宅"）
      view: { position: V(2078, 75, 2463), target: V(2040, 9, 2368) } },
    { name: '吴山', x: 1270, z: 2500, radius: 150,
      view: { position: V(1290, 89, 2724), target: V(1261, 77, 2650) } },
    // 胡庆余堂：河坊街东头上空往西南看北封火墙、大井巷门楼、各进地坪（2026-12-06 打地基）
    // 城站：站前广场西北上空往东南看站房地基、站台、铁轨、后面的城墙和贴沙河（2026-12-06 打地基）
    { name: '城站', x: 3116, z: 1530, radius: 90, // 12-06 第二版：整组往城墙平移 61.9 米，机位跟着挪
      view: { position: V(3045, 50, 1486), target: V(3154, 8, 1555) } }, // 12-15 用户：太像高空俯视，放平一点但别太平，选往下 18° 那张
    // 铁路（railway 分支）：清泰门北，钢板梁桥斜跨贴沙河、城墙豁口进城；艮山门站、南星桥站（小车站 [推测]）
    { name: '铁路', x: 3380, z: 1000, radius: 80, view: { position: V(3462, 48, 900), target: V(3345, 2, 1045) } },
    { name: '艮山门站', x: 3100, z: -2800, radius: 120, view: { position: V(3170, 55, -2880), target: V(3092, 0, -2775) } },
    { name: '南星桥站', x: 1990, z: 4460, radius: 120, view: { position: V(2075, 55, 4372), target: V(1985, 0, 4475) } },
    { name: '胡庆余堂', x: 1630, z: 2085, radius: 70,
      view: { position: V(1712, 55, 2012), target: V(1632, 8, 2084) } },
    // 湖滨公园：湖上离岸约 70 米往东看（设计页 lake 机位），草坪、驳岸、码头、路东一排木店屋（2026-12-05）
    { name: '湖滨公园', x: 900, z: 500, radius: 120,
      view: { position: V(809.2, 5, 521.7), target: V(877.9, 2, 480.8) } },
    // 张公祠：湖上东南往西北看临湖驳岸、园子、方池、祠堂正殿台基（2026-12-05 打地基）
    { name: '张公祠', x: 175, z: -123, radius: 70,
      view: { position: V(236, 45, -24), target: V(174, 1, -123) } },
    // 昭庆寺：湖上东南往北看青莲池、天王殿和中轴（2026-12-05 打地基）
    { name: '昭庆寺', x: 250, z: -390, radius: 110,
      view: { position: V(330, 75, -170), target: V(250, 6, -380) } },
    // 之江大学：东斋东边上空往西看，操场居中、东斋在右前、慎思堂在后、西斋在左、坡上住宅和观象台在右上、江在左边（12-06 用户截图："之江大学的tab用这个视角"）
    { name: '之江大学', x: -2470, z: 7320, radius: 150,
      view: { position: V(-2310, 118, 7328), target: V(-2497, 30, 7290) } },
    { name: '三生石', x: -4716, z: 2402, radius: 25,
      view: { position: V(-4701, 85.5, 2407), target: V(-4716, 91.5, 2402) } },
    { name: '抱朴道院', x: -840, z: -140, radius: 80,
      view: { position: V(-700, 170, 60), target: V(-820, 80, -100) } },
    // 孤云草舍：北山街路边东南往西北看南立面、塔亭（2026-12-05）
    { name: '孤云草舍', x: -800.3, z: 304.8, radius: 40,
      view: { position: V(-778, 10, 345), target: V(-800, 11, 305) } },
    { name: '抱青别墅', x: -557.6, z: 112, radius: 40,
      view: { position: V(-530, 9, 150), target: V(-557, 7, 112) } },
    { name: '灵隐寺', x: -4840, z: 2010, radius: 160,
      // 寺前路东南高处往西北看整个地基（台地、台阶、溪、寺前路）；俯视用 ?cam=-4835,420,2005,-4835,0,2004.9
      view: { position: V(-4700, 135, 2200), target: V(-4842, 60, 2000) } },
    { name: '韬光寺', x: -5335, z: 1793, radius: 60,
      // 12-05 用户给的角度："韬光寺tag应该进入这个角度"：韬光径上正对寺门往西看，竹林里的石阶、寺门台、"韜光"匾，门后大殿（老照片方向，稍高一点）
      view: { position: V(-5289, 150.9, 1795), target: V(-5306, 148.4, 1795) } },
    { name: '北高峰', x: -5225, z: 1458, radius: 60,
      // 12-05 用户给的角度（截图）："tab 按照这个视角"：峰顶西南往东北看，左边白石残塔，右边华光庙，远处右边西湖，中间北山群峰
      view: { position: V(-5283, 317, 1477), target: V(-5193, 296, 1417) } },
    { name: '于谦墓', x: -1960, z: 3195, radius: 45,
      // 12-04 并入：墓道东南上方往西看墓门、碑亭和墓台（老照片方向，抬高一些）
      view: { position: V(-1922, 26, 3186), target: V(-1966, 20.5, 3199) } },
    { name: '西泠印社', x: -1115, z: 868, radius: 45,
      // 12-04 并入：从东南坡上往西北看，前景山腰台地毛石石磡和长石阶，后面山顶四照阁、题襟馆
      view: { position: V(-1092, 30, 918), target: V(-1116, 21, 868) } },
    { name: '俞楼', x: -1196.5, z: 896, radius: 45,
      // 孤山路上（楼西南）往东北看院门、中轴路和楼，背后孤山（同设计稿 front 机位）
      view: { position: V(-1196.5 - 3 * 0.894 - 46 * 0.448, 4.6, 896 - 3 * 0.448 + 46 * 0.894), target: V(-1196.5, 6.5, 896) } }, // 本地 (−3, 46) 换到世界（转 26.6°）
    { name: '孤山公园', x: -904.5, z: 904.9, radius: 60,
      // 湖上（牌坊南偏西）往北看：码头牌坊、公园门、院子、后面孤山（本地 (−20, 90) 看 (0, −30)，转 −12.06°）
      view: { position: V(-896.9, 32, 1036.2), target: V(-902.4, 4, 914.7) } },
    { name: '文澜阁', x: -872, z: 885, radius: 50,
      // 孤山路上（大门东南）往北看大门、假山、御座房，坡上文澜阁（同设计稿 bird 的方向，低一点）
      view: { position: V(-805, 45, 950), target: V(-872, 6, 880) } },
    { name: '浙江图书馆', x: -955, z: 885, radius: 45,
      // 孤山路上（大门南边）往北看下沉花园、白楼，左边红楼（同民国老照片的方向，高一点）
      view: { position: V(-935, 22, 960), target: V(-947, 11, 880) } },
    { name: '冯小青墓', x: -964, z: 601, radius: 14,
      // 北岸小径上、池子对面往南看亭（同 1914《西湖风景》照片的方向，抬高一点）
      view: { position: V(-966, 7.5, 588), target: V(-964, 4.5, 603) } },
    { name: '岳王庙', x: -1640, z: 700, radius: 110,
      // 从南边庙前广场上空往北看：头门、正殿、墓园、启忠祠
      view: { position: V(-1590, 75, 860), target: V(-1660, 10, 700) } },
    { name: '曲院风荷', x: -1700, z: 860, radius: 120,
      // 二我轩 1911《曲院风荷》的方向：岳湖西南往东北，右边跨虹桥
      view: { position: V(-1775, 6, 1010), target: V(-1660, 6, 850) } },
    { name: '苏堤', x: geo.sudiBridges[yadiI].x, z: geo.sudiBridges[yadiI].z, radius: 40,
      // 压堤桥和碑亭：从外湖（东边）水上看，和二我轩、1911 年那两张差不多的方向
      // 和三张老照片同方向：从西里湖水上往东看，桥在左、碑亭在右
      view: { position: V(hallAt.x - hallAt.sx * 75 - 15, 4, hallAt.z - hallAt.sz * 75 - 5), target: V((hallAt.x + geo.sudiBridges[yadiI].x) / 2, 3, (hallAt.z + geo.sudiBridges[yadiI].z) / 2) } },
    { name: '平湖秋月', x: pinghu.placement.x, z: pinghu.placement.z, radius: 25,
      // 从外湖东南水上往西北看，和二我轩 1911 那张差不多的方向
      view: { position: V(pinghu.placement.x + 36, 4, pinghu.placement.z + 34), target: V(pinghu.placement.x - 2, 5, pinghu.placement.z - 2) } },
    // 白堤：从外湖南边水上往北看堤的中段，背后宝石山和保俶塔（标签栏用；2026-12-01）
    (() => {
      const a = geo.baidi[0], b = { x: jd.x, z: jd.z };
      const mx = (a[0] + b.x) / 2, mz = (a[1] + b.z) / 2, L = Math.hypot(b.x - a[0], b.z - a[1]);
      let px = -(b.z - a[1]) / L, pz = (b.x - a[0]) / L;
      if (pz < 0) { px = -px; pz = -pz; } // 取朝南（外湖）的一侧
      return { name: '白堤', x: mx, z: mz, radius: 30, view: { position: V(mx + px * 230, 28, mz + pz * 230), target: V(mx, 4, mz - 40) } };
    })(),
    // 三潭印月（小瀛洲）：从岛西南湖上斜着往东北看整座岛，前面是三座石塔和我心相印亭
    { name: '小瀛洲', x: -630, z: 2200, radius: 180,
      view: { position: V(-760, 70, 2470), target: V(-625, 0, 2215) } },
    // 三潭印月：湖面上低处看三座石塔（塔 2.3 米高，三塔中心约 −699, 2382），背后是小瀛洲（2026-12-04 用户："三潭印月指向三个石塔"）
    { name: '三潭印月', x: -699, z: 2382, radius: 45,
      view: { position: V(-718, 1.7, 2425), target: V(-700, 1.4, 2385) } }, // 近处一座塔（−714, 2416）在画面里，另两座在后面
    // 花港观鱼：从小园西南角往东北看御碑亭，和二我轩 1911 那张差不多的方向（背后是西里湖）
    { name: '花港观鱼', x: -940, z: 2958, radius: 45,
      view: { position: V(-941, 8.5, 2971), target: V(-933, 1.5, 2934) } }, // 12-04 用户给的视角：高处斜看古鱼池，前景太湖石、右边碑亭、后面西里湖
    // 柳浪闻莺：从钱王祠门前隔方池往湖边看功德坊，和二我轩 1908–1911 那张同一个方向（背后是湖和西山）
    { name: '钱王祠', x: qwWorld(10, 34)[0], z: qwWorld(10, 34)[1], radius: 55,
      // 功德坊外看：方池、石板道、山门（同设计稿 front 机位）
      view: { position: V(qwWorld(-8, -50)[0], QW_FLOOR + 0.6, qwWorld(-8, -50)[1]), target: V(qwWorld(0, 10)[0], QW_FLOOR + 4, qwWorld(0, 10)[1]) } },
    { name: '柳浪闻莺', x: 510, z: 1725, radius: 60,
      view: { position: V(470.5, 3.5, 1710.9), target: V(498.7, 4, 1710.1) } }, // 用户给的角度（12-04）：湖上离岸约 20 米、水面上 3.5 米，正对功德坊，钱王祠门在坊右后方，左边沿岸柳树和倒影
    // 玉带桥：从岳湖一侧（北边）水上往南看，和二我轩 1912 明信片差不多的方向
    { name: '玉带桥', x: yudaiData.x, z: yudaiData.z, radius: 30,
      view: { position: V(yudaiData.x + 8, 2.5, yudaiData.z - 32), target: V(yudaiData.x - 1, 3.5, yudaiData.z + 1.5) } }, // Y1-1 补：拉近到桥占画面六成左右（和 1912 明信片差不多）
    { name: '孤山', x: GUSHAN.x, z: GUSHAN.z, radius: 420,
      view: { position: V(GUSHAN.x + 430, 230, GUSHAN.z + 430), target: V(GUSHAN.x, 15, GUSHAN.z) } },
  ];
  const toast = document.getElementById('toast')!;
  let toastTimer = 0;
  const navPick = pickList(); // ?stream 时后台补上一个景点就更新一次（navigation.ts 每次双击才读）
  const nav = new Navigator({
    camera, controls, dom: renderer.domElement,
    heightAt: terrain.heightAt,
    pickables: navPick,
    landmarks,
    overview: { position: V(700, 2200, 3000), target: V(-600, 0, 1300) }, // 和标签栏“全景”同一个
    bounds: {
      x0: terrain.meta.x0, x1: terrain.meta.x0 + terrain.meta.cell * (terrain.meta.nx - 1),
      z0: terrain.meta.z0, z1: terrain.meta.z0 + terrain.meta.cell * (terrain.meta.nz - 1),
    },
    onArrive(name) {
      tabs.setActive(name);
      if (!name) return;
      toast.textContent = name;
      toast.style.opacity = '1';
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => (toast.style.opacity = '0'), 1800);
    },
  });

  // 景点标签栏：两级，分组在 scene/tabGroups.ts（2026-12-04：按区域 + 西湖十景 + 名园）
  const overview = { position: V(700, 2200, 3000), target: V(-600, 0, 1300) };
  const liteSkipped = (name: string) => LITE && LITE_SKIP.has(STREAM_TAB_TASK[name] ?? name);
  // 提示带上名字和原因（12-10 S20 试用：原来只说“这一处请用电脑看”，不知道为什么）
  const liteSay = (name: string) => { toast.textContent = `手机内存放不下${name}，这一处请用电脑看`; toast.style.opacity = '1'; clearTimeout(toastTimer); toastTimer = window.setTimeout(() => (toast.style.opacity = '0'), 2500); };
  const goTo = (name: string) => {
    attract?.stop(); // 程序里点标签（测试工具）也停下，不和飞行抢镜头
    if (liteSkipped(name)) return liteSay(name);
    jumpTo(name);
    if (name === '全景') return nav.flyTo(overview.position, overview.target, '全景');
    const l = landmarks.find((x) => x.name === name);
    if (l) nav.flyTo(l.view.position, l.view.target, l.name);
  };
  const tabGroups: GroupedTab[] = TAB_GROUPS.map((g) => ({ name: g.name, noFly: g.noFly, items: g.items.filter((i) => i.view || landmarks.some((l) => l.name === (i.go ?? i.label))).map((i) => ({ label: i.label, key: i.view ? i.label : (i.go ?? i.label) })) }));
  const tabViews = new Map(TAB_GROUPS.flatMap((g) => g.items.filter((i) => i.view).map((i) => [i.label, i.view!] as const)));
  const tabs = createGroupedTabBar(tabGroups, {
    group(g) {
      stat('标签/' + g.name); // 访问统计：点了哪个标签（12-17）
      if (!g.items.length) return goTo(g.name);
      if (!liteSkipped(g.name)) jumpTo(g.name); // 点“杭州城”这一组就开始生成城（12-11 第 7 步，城等用户去了再生成）
      const gv = TAB_GROUPS.find((x) => x.name === g.name)?.view;
      if (gv) { nav.flyTo(V(...gv.position), V(...gv.target), null); return; } // 手动定的组机位
      if (g.noFly) return; // 分散的组（西湖十景、名园、湖外）只展开，不飞（12-04 用户："湖外的tab指向哪里啊？有点诡异"）
      // 组总览：组里各景点的中心，往东南上空退开，看得到整组
      const pts = g.items.map((i) => { const l = landmarks.find((x) => x.name === i.key); if (l) return [l.x, l.z, l.radius] as const; const v = tabViews.get(i.key)!; return [v.target[0], v.target[2], 300] as const; });
      const cx = pts.reduce((s2, p) => s2 + p[0], 0) / pts.length, cz = pts.reduce((s2, p) => s2 + p[1], 0) / pts.length;
      const span = Math.max(...pts.map((p) => Math.hypot(p[0] - cx, p[1] - cz) + p[2])) + 120;
      nav.flyTo(V(cx + span * 0.5, span * 0.42, cz + span * 1.1), V(cx, 0, cz), null);
    },
    item(_g, key, label) {
      stat('标签/' + label);
      if (liteSkipped(key) || liteSkipped(label)) return liteSay(label);
      jumpTo(key); if (label !== key) jumpTo(label);
      const v = tabViews.get(key);
      if (v) nav.flyTo(V(...v.position), V(...v.target), label); else goTo(key);
    },
    off: (key, label) => liteSkipped(key) || liteSkipped(label),
  });
  tabs.setActive(query.get('cam') ? null : '断桥');
  const compass = createCompass(camera, () => controls.target, (p, t) => nav.flyTo(p, t, null));
  // 手机界面（12-10 Part VI 第 5 步，scene/phoneUi.ts）：竖屏提示横过来、横屏收标签栏、点一下进全屏
  phoneUiApi = setupPhoneUi(renderer.domElement, (msg, ms = 3000) => { toast.textContent = msg; toast.style.opacity = '1'; clearTimeout(toastTimer); toastTimer = window.setTimeout(() => (toast.style.opacity = '0'), ms); });
  // ?go=平湖秋月：打开网页直接到这个景点（方便分享）
  const goParam = query.get('go');
  if (goParam) {
    const l = landmarks.find((x) => x.name === goParam);
    if (l) { camera.position.copy(l.view.position); controls.target.copy(l.view.target); controls.update(); tabs.setActive(l.name); }
    else if (goParam === '全景') { camera.position.copy(overview.position); controls.target.copy(overview.target); controls.update(); tabs.setActive('全景'); }
  }

  const clock = new THREE.Clock();
  // 按需渲染（2026-12-04，docs/proposals/proposal-gpu-2026-12-04.md）：停下 1 秒降到每秒 10 帧（只画主画面），10 秒后定格；?idle=off 回到原来每帧全套画
  const qn = (k: string, d: number) => (query.get(k) !== null && Number.isFinite(Number(query.get(k))) ? Number(query.get(k)) : d);
  const IDLE_OFF = query.get('idle') === 'off';
  const BG_FULL = query.has('bgfull');
  const idle = createIdleRender(camera, { lowAfter: qn('idleLow', 1000), stopAfter: qn('idleStop', 10000), lowFps: qn('lowFps', 10), maxFps: qn('maxFps', 60) }, controls.target, () => renderer.domElement.clientHeight);
  // 不监听 OrbitControls 的 change：它的门槛极小，松手后阻尼惯性每帧都发，会一直拉回全速（12-04 第三方复测）。镜头动没动由 idle 按屏幕像素判断
  afterMark = () => idle.kick();
  quietBg = () => !BG_FULL && !IDLE_OFF && idle.mode() !== 'full' && autoTier.settled();
  let renderCount = 0; // 实际画了几帧（按需渲染以后帧回调次数不等于画的帧数，测帧率用这个）
  // 黑瓦等材质：three.js 里没自带环境贴图的材质一律用场景天光强度，材质上的 envMapIntensity 不起作用。
  // 带 userData.envScale 的材质改成自带环境贴图、天光按比例降（屋面朝天，天光照上去泛蓝；杭州是黑瓦）
  const setupEnvScale = () => scene.traverse((o) => { // 杭州城后加进来时再调一次（!m.envMap：已经接过的不重复）
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) {
        m.envMap = scene.environment;
        m.envMapIntensity = scene.environmentIntensity * m.userData.envScale;
        m.needsUpdate = true;
      }
    }
  });
  setupEnvScale();
  // ---- 演示片（?demo 实时预览；?demo=frames 时由外部逐帧调用 window.renderAt(t)）----
  // 分镜（用户 2026-12-01 定）：俯冲断桥 → 断桥环绕 → 沿白堤到锦带桥 → 锦带桥环绕 → 到平湖秋月 → 平湖秋月环绕 →
  // 飞苏堤 → 苏堤低飞 → 飞雷峰塔、拉近环绕 → 飞保俶塔、环绕、拉开淡出。约 77 秒（白堤一段是行人视角）
  // 镜头不钻地：机位抬到地面（灵隐寺局部地面、城里路面、河水面）上 1.5 米，目标点不低于地面。实时循环和逐帧出片共用
  // （2026-12-05 十景出片：逐帧模式原来没做这一步，雷峰夕照机位离地只有几米，转起来钻到地下，地面不见、池墙悬空）
  const keepCamAboveGround = () => {
      const lyAt = lingyin?.userData.surfaceAt as ((x: number, z: number) => number) | undefined, hAt = (x: number, z: number) => { const v = lyAt?.(x, z); if (v !== undefined && Number.isFinite(v)) return v; const v2 = (liuzhuang?.userData.surfaceAt as ((x: number, z: number) => number) | undefined)?.(x, z); return v2 !== undefined && Number.isFinite(v2) ? v2 : terrain.heightAt(x, z); }; // 灵隐寺一带按局部地面（后院削低了十来米）
      const gC = Math.max(hAt(camera.position.x, camera.position.z), 0, citySurfaceAt(camera.position.x, camera.position.z)) + 1.5; // 城里按路面、河水面（12-03）
      if (camera.position.y < gC) camera.position.y = gC;
      const gT = Math.max(hAt(controls.target.x, controls.target.z), 0, citySurfaceAt(controls.target.x, controls.target.z));
      if (controls.target.y < gT) controls.target.y = gT;
  };
  const demoMode = query.get('demo');
  const film = query.get('film'); // ?demo&film=shijing：视频系列第一集西湖十景；film=mingyuan：第二集西湖名园；film=hangzhou：第三集杭州城（12-06）；不给 = 12-01 的老演示片
  let demo: ReturnType<typeof createDemo> | null = null;
  if (demoMode !== null) {
    const view = (n: string) => landmarks.find((x) => x.name === n)!.view;
    const keys: DemoKey[] = [];
    const key = (t: number, pos: THREE.Vector3, target: THREE.Vector3) => keys.push({ t, pos: pos.clone(), target: target.clone() });
    // 绕目标点转：从景点预设视角出发，水平转 sweep 度
    const orbit = (v: { position: THREE.Vector3; target: THREE.Vector3 }, sweepDeg: number, t0: number, dur: number, steps = 4, rScale = 1) => {
      const c = v.target, rx = v.position.x - c.x, rz = v.position.z - c.z;
      const r = Math.hypot(rx, rz) * rScale, h = v.position.y, a0 = Math.atan2(rz, rx);
      for (let k = 0; k <= steps; k++) {
        const a = a0 + THREE.MathUtils.degToRad(sweepDeg) * (k / steps);
        key(t0 + (dur * k) / steps, V(c.x + r * Math.cos(a), h, c.z + r * Math.sin(a)), c);
      }
    };
    // 白堤上距东端 s 米处，往外湖（南）一侧偏 side 米、高 y；目标在前方 ahead 米
    const baidiAt = (s: number) => {
      let acc = 0;
      for (let i = 0; i < geo.baidi.length - 1; i++) {
        const [ax, az] = geo.baidi[i], [bx, bz] = geo.baidi[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (acc + len >= s || i === geo.baidi.length - 2) {
          const t = (s - acc) / len, dx = (bx - ax) / len, dz = (bz - az) / len;
          let sx = -dz, sz = dx;
          if (sz < 0) { sx = -sx; sz = -sz; }
          return { x: ax + t * (bx - ax), z: az + t * (bz - az), dx, dz, sx, sz };
        }
        acc += len;
      }
      return { x: 0, z: 0, dx: 1, dz: 0, sx: 0, sz: 1 };
    };
    const glideBaidi = (s: number, t: number, side = 28, y = 9, ahead = 90) => {
      const q = baidiAt(s), f = baidiAt(s + ahead);
      key(t, V(q.x + q.sx * side, y, q.z + q.sz * side), V(f.x, 3, f.z));
    };
    const glideSudi = (s: number, t: number, side = -30, y = 8, ahead = -70) => {
      const q = sudiPoint(s), f = sudiPoint(s + ahead);
      key(t, V(q.x + q.sx * side, y, q.z + q.sz * side), V(f.x, 3, f.z));
    };
    const high = (a: THREE.Vector3, b: THREE.Vector3, t: number, y: number) => {
      const m = a.clone().lerp(b, 0.5);
      key(t, V(m.x, y, m.z), b.clone().setY(Math.max(b.y, 0)));
    };

    if (film === 'mingyuan') {
      // ---- 视频系列第二集：西湖名园（2026-12-05 用户定）----
      // 顺序（用户）：天上俯冲到郭庄 → 刘庄 → 蒋庄 → 漪园 → 坚匏别墅 → 抱青别墅 → 孤云草舍。
      // 每园 6 秒（用户："园子比西湖十景少，能不能压缩一下……太慢了"）：前 2.5 秒从湖上（北山三处从路边）低空推进园子到人眼高度，
      // 后 3.5 秒原地升起、中距离转 60°。方向取各园按钮视角的方向。全片约 57 秒。字幕右边竖排园名，漪园写"漪园"。
      const caps: { text: string; t0: number; t1: number }[] = [];
      const gardens: [string, string][] = [['郭庄', '郭庄'], ['刘庄', '刘庄'], ['蒋庄', '蒋庄'], ['白云庵', '漪园'], ['坚匏别墅', '坚匏别墅'], ['抱青别墅', '抱青别墅'], ['孤云草舍', '孤云草舍']];
      const transit = [6, 7, 2.5, 4, 1.5, 1.5]; // 郭庄→刘庄 2 → 6 秒、刘庄→蒋庄 2 → 7 秒（经花港观鱼）：要从侧面湖上绕到正面（12-16 用户：两处“迅速飞过”）
      let t = 3;
      gardens.forEach(([name, text], gi) => {
        const L = landmarks.find((x) => x.name === name)!, v = view(name), R = L.radius;
        const c = V(L.x, v.target.y, L.z), d = v.position.clone().sub(v.target).setY(0).normalize();
        // 刘庄、蒋庄：正面（按钮视角）在东南湖上，上一园在西北。原来直线转场横穿园子上空飞到正面再掉头 180°（12-16 用户：“迅速飞过去，转了一下，拉远再靠近”）。
        // 从背面进场用户也不要（“为什么都是从背后望过去的”）。改成：转场不穿园子，从侧面湖上绕一段弧到正面，一路看着园子，再照常推进、升起、转
        const arcIn = name === '刘庄';
        const at = (r: number, y: number) => V(c.x + d.x * r, y, c.z + d.z * r);
        if (gi === 0) { const far = at(R * 8, 0).add(V(120, 0, 160)).setY(220); key(0, far, c); }
        else { // 转场半路：飞高一点，看着这一园（不然横穿湖面时镜头对着水面发黑）
          const a = keys[keys.length - 1], nx = at(R * 1.6, c.y + 6), dd = Math.hypot(nx.x - a.pos.x, nx.z - a.pos.z);
          // 半路只比两头高一点（原来最多高 120 米，刘庄到蒋庄先蹿高再一头扎下去，用户："蒋庄的转镜太凶了，像一下子俯冲下去"）
          if (name === '蒋庄') {
            // 刘庄 → 蒋庄：飞过西里湖、从花港观鱼上空经过、沿蒋庄东边湖面绕到正面（12-16 用户：“为什么不从花港观鱼那边绕过去？……假草地那边一点景色都没有”；不打字幕）。
            // 刘庄转完镜头朝北，要转到朝东南看花港、再一路看着蒋庄绕到正面，转得多，这段给 7 秒
            const H = landmarks.find((x) => x.name === '花港观鱼')!, T = transit[gi - 1], t0 = t - T, hc = V(H.x, c.y, H.z);
            const hy2 = (q: THREE.Vector3, h: number) => { q.y = Math.max(q.y, terrainExact(q.x, q.z) + h); return q; };
            // 离开刘庄先升高、视线放平，2.4 秒里均匀转向花港（直接把目标点从刘庄换到花港，半秒转 90°）
            const pt = keys[keys.length - 1].target, y0 = Math.atan2(pt.z - a.pos.z, pt.x - a.pos.x);
            const p24 = hy2(a.pos.clone().lerp(V(H.x, 0, H.z), 0.38).setY(45), 35), y1 = Math.atan2(H.z - p24.z, H.x - p24.x);
            let dyw = y1 - y0; while (dyw > Math.PI) dyw -= 2 * Math.PI; while (dyw < -Math.PI) dyw += 2 * Math.PI;
            for (const f of [1 / 3, 2 / 3]) {
              const q = hy2(a.pos.clone().lerp(V(H.x, 0, H.z), 0.38 * f * f).setY(a.pos.y + 15 * f), 30), yw = y0 + dyw * f;
              key(t0 + 2.4 * f, q, V(q.x + 300 * Math.cos(yw), q.y - 25, q.z + 300 * Math.sin(yw)));
            }
            key(t0 + 2.4, p24, hc); // 西里湖上空，看着花港
            key(t0 + 3.6, hy2(V(H.x + 5, 32, H.z - 45), 25), c); // 花港观鱼上空（北边一点），往南看蒋庄
            const ae = Math.atan2(d.z, d.x) - THREE.MathUtils.degToRad(42);
            key(t0 + 5.3, hy2(V(c.x + R * 2 * Math.cos(ae), 28, c.z + R * 2 * Math.sin(ae)), 20), c); // 蒋庄东边湖上
          } else if (arcIn) {
            // 绕弧：从上一园那一侧的方位角转到正面，取较短的方向；半径 2.2 倍园子半径，离地 30 米以上（刘庄半路有丁家山）
            const ap = Math.atan2(a.pos.z - c.z, a.pos.x - c.x), af = Math.atan2(d.z, d.x);
            let da = af - ap; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
            const r2 = R * 2.2, n = 3, T = transit[gi - 1], t0 = t - T;
            // 镜头朝向：上一园转完的朝向 → 到正面时看园子的朝向，往近的一边转（郭庄→刘庄只差十几度）。侧着飞绕过去，园子从画面一侧滑进来
            // （12-16 用户：“镜头突然往水里晃了一下”。先试过一路盯着园子：从郭庄背对刘庄掉头加绕弧，一共转了近 340°）
            const pt = keys[keys.length - 1].target, yaw0 = Math.atan2(pt.z - a.pos.z, pt.x - a.pos.x), yawF = Math.atan2(-d.z, -d.x);
            let dy = yawF - yaw0; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
            for (let k = 1; k <= n; k++) {
              const f = k / (n + 1), ang = ap + da * f, q = V(c.x + r2 * Math.cos(ang), 0, c.z + r2 * Math.sin(ang));
              q.y = Math.max(c.y + 35, terrainExact(q.x, q.z) + 30);
              const yw = yaw0 + dy * f, L2 = Math.hypot(q.x - c.x, q.z - c.z);
              key(t0 + T * f, q, V(q.x + L2 * Math.cos(yw), c.y, q.z + L2 * Math.sin(yw)));
            }
          } else {
          const m = a.pos.clone().lerp(nx, 0.5); key(t - transit[gi - 1] / 2, V(m.x, Math.max(a.pos.y, nx.y) + Math.min(40, 10 + dd * 0.012), m.z), c);
          }
        }
        // 第二版（用户："拉远景拉得非常远，而且转的秒数太少……看得我都头晕了，转要转得慢一点"）：
        // 推进 3 秒 → 原地慢慢升 1.5 秒（不往外退）→ 贴近园子（0.7 倍半径、高 15–30 米）5.5 秒转 45°（每秒约 8°）。每园 10 秒
        const a0 = Math.atan2(d.z, d.x), rr = R * 0.7, hy = c.y + THREE.MathUtils.clamp(R * 0.25, 15, 30);
        key(t, at(R * 1.6, c.y + 6), c); // 湖上低空（北山是路边）
        key(t + 3, at(R * 0.75, c.y + 3), V(c.x, c.y + 2, c.z)); // 推进到园子边上，人眼高度（推到 0.35 倍半径时郭庄钻进房子、漪园被墙和树挡住）
        key(t + 4.5, V(c.x + rr * Math.cos(a0), hy, c.z + rr * Math.sin(a0)), c); // 慢慢升起
        for (let k = 1; k <= 4; k++) { const a = a0 + THREE.MathUtils.degToRad(45) * (k / 4); key(t + 4.5 + 1.375 * k, V(c.x + rr * Math.cos(a), hy, c.z + rr * Math.sin(a)), c); }
        caps.push({ text, t0: t + 0.2, t1: t + 9.8 });
        t += 10 + (transit[gi] ?? 0);
      });
      // 结尾（用户："最后一个房子之后，再拉一个西湖的中景或者远景"）：从孤云草舍升到北山上空，朝南看整个西湖，慢慢漂 4 秒再淡出
      { const lake = V(-350, 0, 1750); key(t + 3, V(-780, 150, 420), lake); key(t + 7, V(-700, 165, 470), lake); }
      demo = createDemo(keys, caps);
    } else if (film === 'hangzhou') {
      // ---- 视频系列第三集：杭州城（2026-12-06 用户定路线："前面的全场开场骨架和民居可以，满城和湖滨就不需要……保留南山路（吴山不要了），
      // 南山路之后直接去胡庆余堂、胡雪岩故居，然后再去鼓楼，再去城站火车站。最后从城站拉高回到西湖远景"）。分镜表见对话 12-06；约 75 秒。
      // 开场湖上推向全城 → 沿西墙北段贴墙低飞过武林门（城楼外有桥跨护城河）→ 翻过城墙贴浣纱河往南 → 升高在院落屋顶上横移 →
      // 西出涌金门接南山路往南低飞（左城墙右西湖）→ 胡庆余堂 → 胡雪岩宅 → 鼓楼（沿御街迎着城台拱门推过去、到门前升起越过白楼）→ 城站 → 拉高回望西湖淡出
      const caps: { text: string; t0: number; t1: number }[] = [];
      const gy = (x: number, z: number) => terrainExact(x, z);
      const at = (x: number, dy: number, z: number) => V(x, gy(x, z) + dy, z);
      const eff = (v: { position: THREE.Vector3; target: THREE.Vector3 }) => {
        camera.position.copy(v.position); controls.target.copy(v.target);
        for (let k = 0; k < 3; k++) { controls.update(); keepCamAboveGround(); }
        return { position: camera.position.clone(), target: controls.target.clone() };
      };
      // 景点：从按钮视角到达，再原地慢慢降一点、绕目标转 sweep 度（每秒约 8°）
      const visit = (name: string, text: string, t: number, dur: number, sweep: number) => {
        const v = eff(view(name)), c = v.target, rx = v.position.x - c.x, rz = v.position.z - c.z, r = Math.hypot(rx, rz) * 0.85, a0 = Math.atan2(rz, rx);
        key(t, v.position, c);
        const steps = 4, h = c.y + (v.position.y - c.y) * 0.8;
        for (let k = 1; k <= steps; k++) { const a = a0 + THREE.MathUtils.degToRad(sweep) * (k / steps); key(t + 1 + ((dur - 1) * k) / steps, V(c.x + r * Math.cos(a), h, c.z + r * Math.sin(a)), c); }
        caps.push({ text, t0: t + 0.3, t1: t + dur - 0.3 });
      };
      const W = V(388, 0, -1229); // 武林门（城楼外桥跨护城河）
      // 0–6 开场：西湖西南上空推向全城
      key(0, V(-500, 330, 900), V(1500, 0, -500));
      key(3.5, V(0, 200, -150), V(700, 0, -900));
      // 6–13 武林门：在城墙外（护城河上空）贴墙往北低飞，过城楼
      // 12-16 用户：“武林门飞得太快了……要稍微在武林门停顿一下，也不用飞走那么远”“沿着护城河走了太久……快速走到武林门停顿一下就行”
      // 改成：从南边护城河上空快速贴过来（2 秒），城楼西南前停 3 秒（只微微挪），然后直接翻城墙去浣纱河，不再往北飞
      key(6, at(420, 18, -1040), at(W.x, 12, W.z));
      key(8, at(352, 16, -1170), at(W.x, 13, W.z));
      key(11, at(346, 16, -1182), at(W.x, 13, W.z));
      caps.push({ text: '武林门', t0: 6.5, t1: 11.3 });
      // 13–19 翻过城墙，贴浣纱河往南。12-16 用户：“我们不是已经有块地方做过了吗？……要让他看到做精细的地方”——原来 18 米高、3 秒、看着狮虎桥以南没做的那片。
      // 改成：翻过城墙到斜桥南边，离水 4.5 米沿中线（huanshaPlace 的 userData.path）往南慢飞 12 秒，看前面 40 米的河道和两岸，到狮虎桥前升起越过桥。后面整体往后挪 HS 秒
      const hsPath = (window as unknown as { __hsPath?: [number, number, number][] }).__hsPath; // huanshaPlace 存的（组会被合并网格收走）
      let HS = 0;
      if (hsPath && hsPath.length > 20) {
        // 超出狮虎桥那头：顺着最后一段的方向往外推（不然取到的点都是终点，升起时镜头朝正下方）
        const P = (s: number) => { const n = hsPath.length - 1, k = Math.round(s / 5); if (k < 0) { const a = hsPath[2], b = hsPath[0], l = Math.hypot(b[0] - a[0], b[2] - a[2]); return [b[0] + (b[0] - a[0]) / l * -s, b[1], b[2] + (b[2] - a[2]) / l * -s] as [number, number, number]; } if (k <= n) return hsPath[k]; const a = hsPath[n - 2], b = hsPath[n], l = Math.hypot(b[0] - a[0], b[2] - a[2]), e = s - n * 5; return [b[0] + (b[0] - a[0]) / l * e, b[1], b[2] + (b[2] - a[2]) / l * e] as [number, number, number]; };
        const pv = (s: number, dy: number) => { const q = P(s); return V(q[0], q[1] + dy, q[2]); };
        // 12-16 用户：“浣纱河的时间太长了，可以短一点，没说要把整个走过的地方都走一遍”——只飞北段河房最密的约 150 米（6 秒），然后升起往南
        const s0 = 20, s1 = 170, T0 = 13.5, T1 = 19.5;
        // 12-16 用户：“从武林门穿到浣纱河的时候，是不是穿到几个房子中间去了”——原来从房顶斜着降到河面，13.4 秒切进河边房子。
        // 改成翻过城墙先飞到河道北头正上方（离水 28 米），再顺着河中线往下降到水面
        key(12.4, pv(s0 - 70, 28), pv(s0 + 10, 2));
        key(13, pv(s0 - 30, 13), pv(s0 + 30, 2));
        for (let k = 0; k <= 4; k++) { const ss = s0 + (s1 - s0) * (k / 4); key(T0 + (T1 - T0) * (k / 4), pv(ss, 4.5), pv(ss + 40, 2.5)); }
        key(T1 + 2, pv(s1 + 70, 22), pv(s1 + 160, 4));
        caps.push({ text: '浣纱河', t0: T0 + 0.3, t1: T1 + 0.8 });
        HS = T1 + 2 + 2 - 19; // 升起后留 4 秒飞到原来 21 秒那一点（院落屋顶上空）
      } else {
      key(14, at(620, 26, -1250), at(845, 8, -1100));
      key(16, at(842, 18, -1060), at(860, 6, -820)); // 18 米：12 米擦到河房山墙（试拍 17.5 秒）
      key(19, at(875, 18, -720), at(900, 6, -480));
      caps.push({ text: '浣纱河', t0: 16, t1: 19.5 });
      }
      const kHS = keys.length, cHS = caps.length;
      // 19–26 升高，在院落屋顶上空往南横移，镜头朝东往下看
      key(21, at(930, 45, -520), at(1130, 4, -470));
      key(26, at(965, 45, -230), at(1165, 4, -180));
      // 26–29 往南飞到涌金门外，高度不蹿
      key(29, at(900, 60, 950), at(800, 6, 1320));
      // 29–36 南山路：贴路往南低飞，左边城墙、右边西湖
      key(31, at(828, 13, 1290), at(745, 8, 1470));
      key(33.5, at(752, 13, 1455), at(668, 8, 1650));
      key(36, at(668, 13, 1640), at(612, 8, 1850));
      caps.push({ text: '南山路', t0: 31, t1: 36 });
      // 36–38.5 往东飞向胡庆余堂
      key(38.5, V(1250, 75, 1980), V(1632, 8, 2084));
      // 38.5–44.5 胡庆余堂；46–52 胡雪岩宅；53–59 鼓楼；61.5–68 城站
      visit('胡庆余堂', '胡庆余堂', 40, 6, 45);
      visit('胡雪岩宅', '胡雪岩宅', 47.5, 6, 45); // 12-16 用户：字幕“胡雪岩故居”改“胡雪岩宅”（同按钮名）
      // 鼓楼：从按钮视角（御街北边上空）斜着往下推到城台拱门前（试拍：贴御街低飞钻进了路边房子），再升起绕着白楼转 40°，镜头一直对着白楼
      { const G = eff(view('鼓楼')), c = G.target, top = V(c.x, c.y + 6, c.z);
        key(54.5, G.position, c);
        key(57, V(c.x - 0.4, c.y + 3, c.z - 26), V(c.x, c.y + 3, c.z));
        const r = 34, a0 = Math.atan2(-1, 0.15);
        for (let k = 0; k <= 3; k++) { const a = a0 + THREE.MathUtils.degToRad(40) * (k / 3); key(58.3 + 0.8 * k, V(top.x + r * Math.cos(a), top.y + 14, top.z + r * Math.sin(a)), top); }
        caps.push({ text: '鼓楼', t0: 54.8, t1: 60.6 }); }
      key(63, V(2550, 90, 1950), V(3154, 2, 1555));
      // 城站火车站（12-06 用户："将城站改成城站火车站"）。12-16 用户：“再低空飞一下，现在太高了，全是鸟瞰俯视”——
      // 原来按钮视角 50 米高往下 18°。改成从站前广场西北贴地（离地 12 → 7 米）推向站房，再低空转 40°，镜头平视站房
      { const v = eff(view('城站')), c = v.target, d = V(v.position.x - c.x, 0, v.position.z - c.z).normalize(), cy = gy(c.x, c.z);
        const tg = V(c.x, cy + 5, c.z), lo = (r: number, h: number, a = 0) => { const ca = Math.cos(a), sa = Math.sin(a), x = c.x + r * (d.x * ca - d.z * sa), z = c.z + r * (d.z * ca + d.x * sa); return V(x, Math.max(gy(x, z), cy) + h, z); };
        key(64.5, lo(180, 12), tg);
        key(67, lo(80, 7), tg);
        for (let k = 1; k <= 3; k++) key(67 + 1.5 * k, lo(80, 8, THREE.MathUtils.degToRad(40) * (k / 3)), tg);
        caps.push({ text: '城站火车站', t0: 64.8, t1: 71.2 }); }
      // 吴山天风（12-16 用户：“最后拉到吴山，从吴山上去看西湖远景”“从吴山顶上十二生肖石那里”，字幕“吴山天风”）。代替原来“从城站拉高看西湖”的结尾。
      // 12-16 第三版（用户：“在整个城里旋转绕得有点晕，在吴山上面差不多角度转好，镜头逐渐拉向西湖就行了”）：
      // 城站往西飞上吴山的路上，朝向按角度匀匀地从城站转到西湖（72–76 秒，smoothstep，每 0.5 秒一个关键帧），到山顶小庙、十二生肖石后上空时已经朝着西湖；
      // 之后不再转，镜头朝西湖方向慢慢往前推 10 秒，停住淡出
      { const lake = V(-350, 10, 1750), p0 = keys[keys.length - 1].pos.clone(), q0 = keys[keys.length - 1].target.clone();
        // 12-16 用户：“山顶在哪里？假山和那个地方，你知道吗？”——原来停在生肖石南边 50 米、高 20 多米，石头在画面下面看不见。
        // 改成落到山顶：十二生肖石那片石峰（小庙 WS_TEMPLE 东边 11–22 米）东南 22 米、离地 8 米，朝西湖看；石峰、小庙在前景，后面是满城屋顶和西湖
        const RK = V(1270 + 16, 0, 2694) /* WS_TEMPLE + 东 16 米（wushan.ts 是按需加载的，不 import） */, fl = lake.clone().sub(RK).setY(0).normalize(), ax = RK.x - fl.x * 30 - fl.z * 8, az = RK.z - fl.z * 30 + fl.x * 8; // 再往右挪 8 米，避开左边近处那棵树
        // 试拍：22 米、离地 8 米时石峰小庙挡住西湖，正前方还有棵树；改 30 米、离地 15 米，镜头往下压 12°，石峰在画面下部前景，上部是城和西湖
        const A = V(ax, Math.max(gy(ax, az), gy(RK.x, RK.z)) + 15, az);
        const dir = (p: THREE.Vector3, q: THREE.Vector3) => { const d = q.clone().sub(p); return { yaw: Math.atan2(d.z, d.x), pit: Math.atan2(d.y, Math.hypot(d.x, d.z)) }; };
        const D0 = dir(p0, q0), D1 = { yaw: dir(A, lake).yaw, pit: THREE.MathUtils.degToRad(-12) }; let dy = D1.yaw - D0.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
        const LL = A.distanceTo(lake), t0 = 71.5, n = 9;
        for (let k = 1; k <= n; k++) { const u = k / n, e = u * u * (3 - 2 * u), p = p0.clone().lerp(A, e); p.y += Math.sin(Math.PI * u) * 60; // 中途抬高越过城里房顶
          const yw = D0.yaw + dy * e, pt = D0.pit + (D1.pit - D0.pit) * e;
          key(t0 + 0.5 * k, p, p.clone().add(V(Math.cos(yw) * Math.cos(pt) * LL, Math.sin(pt) * LL, Math.sin(yw) * Math.cos(pt) * LL))); }
        const f = lake.clone().sub(A).setY(0).normalize();
        // 12-16 用户：“出（吴山天风字幕）的时候，已经从山顶飞走了”——到山顶先停 4 秒（只往前挪 6 米），字幕在停的时候出、停完收，然后再往西湖推
        const dn = V(Math.cos(D1.yaw) * Math.cos(D1.pit) * LL, Math.sin(D1.pit) * LL, Math.sin(D1.yaw) * Math.cos(D1.pit) * LL);
        key(80, A.clone().add(f.clone().multiplyScalar(6)), A.clone().add(f.clone().multiplyScalar(6)).add(dn)); // 停的时候一直往下压着看石峰；往前推时再抬到西湖
        // 12-16 用户：“吴山天风之后，镜头慢慢拉到西湖，渐渐隐去……或者 5 秒吧”——字幕收掉后只推 5 秒（约 110 米，镜头抬到西湖），后 2.5 秒边推边隐去，不停住
        key(85, A.clone().add(f.clone().multiplyScalar(110)).add(V(0, 5, 0)), lake);
        caps.push({ text: '吴山天风', t0: 76.2, t1: 80.2 }); }
      for (let i = kHS; i < keys.length; i++) keys[i].t += HS;
      for (let i = cHS; i < caps.length; i++) { caps[i].t0 += HS; caps[i].t1 += HS; }
      demo = createDemo(keys, caps, 0.8, 2.5); // 结尾 2.5 秒淡出（边推边隐去）
    } else if (film === 'trailer') {
      // ---- 宣传片（trailer，12-17）：产品展示，一镜到底，约 64 秒。路线（用户和另一个 Claude 讨论定的，12-17）：
      // 净慈寺院里近景（黑屏渐入，横排楷体“1915年的西湖”）→ 升起越过殿脊露出老雷峰塔 → 从塔身侧面掠过，西湖展开 → 顺夕照山下降掠过夕照寺 →
      // 贴水飞向三潭印月（字“每一座亭，每一道桥，按老照片重建”）→ 湖心亭 → 越过白堤升向宝石山保俶塔 → 绕塔右转，全城展开 → 武林门 → 浣纱河低飞 → 边飞边隐去。
      // 只有这两处字（用户：“不要其他字幕”）。配乐《清波门》（另定）
      const caps: { text: string; t0: number; t1: number; style?: 'title'; size?: number; at?: THREE.Vector3; r?: number; font?: string }[] = [];
      const KAI = '"Kaiti SC","STKaiti",serif'; // 全片统一楷体（12-17 用户：“你已经是从仿宋体半开体了”）
      const J = view('净慈寺').target, L = view('雷峰塔').target.clone().add(V(0, -18, 0)), X = view('夕照寺').target, S = view('三潭印月').target;
      const H = view('湖心亭').target, B = view('保俶塔').target.clone().add(V(0, -20, 0)), W = view('武林门').target;
      const hs = (window as unknown as { __hsPath?: [number, number, number][] }).__hsPath;
      const pv = (s: number, dy: number) => { if (!hs) return V(840, 4 + dy, -1171 + s); const k = Math.max(0, Math.min(hs.length - 1, Math.round(s / 5))), q = hs[k]; const e = s < 0 ? -s : 0;
        const a = hs[2], b0 = hs[0], l = Math.hypot(b0[0] - a[0], b0[2] - a[2]); return s < 0 ? V(b0[0] + (b0[0] - a[0]) / l * e, b0[1] + dy, b0[2] + (b0[2] - a[2]) / l * e) : V(q[0], q[1] + dy, q[2]); };
      // 0–6 净慈寺院里：往北看大殿，慢慢往前、抬高
      // 12-17 用户：“屋顶太近了，稍微远一点……稍微在上面一点，不要出现那么大的屋顶”：退后 40 米、抬高 12 米
      key(0, V(J.x + 6, J.y + 16, J.z + 95), V(J.x, J.y + 9, J.z - 30));
      key(3, V(J.x + 4, J.y + 30, J.z + 58), V(J.x, J.y + 14, J.z - 60)); // 试拍：22 米高时前殿屋顶还占下三分之一，再抬高
      // 6 越过殿脊，老雷峰塔露出来
      key(6.5, V(J.x, J.y + 38, J.z - 30), V(L.x, L.y + 32, L.z));
      // 6.5–11 飞向雷峰塔，从塔西侧掠过；过塔后朝北，西湖展开
      key(9, V(L.x - 48, L.y + 34, L.z + 55), V(L.x, L.y + 30, L.z));
      key(11, V(L.x - 42, L.y + 22, L.z - 45), V(X.x - 60, 4, X.z - 200));
      // 11–15 顺夕照山往下，掠过夕照寺
      key(13.5, V(X.x - 28, 24, X.z + 8), V(X.x - 150, 3, X.z - 170)); // 试拍：离寺 8 米、15 米高时擦过一根木杆和树，往西挪、抬高
      // 15–25 贴水飞向三潭印月，低飞越过岛（同十景片那几帧）
      key(16.5, V(X.x - 130, 6, X.z - 140), V(S.x, 3, S.z));
      key(20.5, V(-730, 5, 2452), V(-702, 2.5, 2392));
      key(22.5, V(-705, 3.8, 2402), V(-678, 3, 2345));
      key(24.5, V(-675, 9, 2340), V(-660, 4, 2250));
      // 25–33 往北飞向湖心亭，从东边掠过，保俶塔在前方
      key(29.5, V(H.x + 45, 14, H.z + 160), V(H.x, 4, H.z));
      key(32.5, V(H.x + 50, 18, H.z - 40), V(B.x, B.y + 40, B.z));
      // 33–42 越过白堤，升向宝石山保俶塔，从塔西侧上去
      key(37.5, V((H.x + B.x) / 2 + 20, 30, (H.z + B.z) / 2), V(B.x, B.y + 40, B.z));
      key(41.5, V(B.x - 60, B.y + 42, B.z + 70), V(B.x, B.y + 32, B.z));
      // 42–48 绕到塔后往右转，全城展开（往东北看）
      // 试拍：朝东北看，城只是远处一条线。改成转向正东、压低，满城屋顶铺开
      key(44.5, V(B.x - 50, B.y + 60, B.z - 45), V(B.x + 400, B.y - 40, B.z - 120));
      key(48, V(B.x + 120, B.y + 120, B.z - 150), V(900, 0, -500)); // 试拍：压低平看时城只是远处一条线（中间隔着城外空地），改升高往下看，屋顶铺满下半幅
      // 48–56 飞向武林门，越过城楼，翻进城到浣纱河北头
      // 武林门：城楼西南前平视掠过（同杭州城片的机位），再翻城墙（试拍：从城楼上空直接翻过，看不到城楼）
      key(51.5, V(W.x - 60, 17, W.z + 45), V(W.x, 14, W.z));
      key(53, V(W.x - 30, 22, W.z + 5), V(W.x + 60, 12, W.z - 20));
      key(54.8, pv(-70, 28), pv(10, 2));
      key(55.5, pv(-30, 13), pv(30, 2));
      // 56–64 浣纱河贴水，边飞边隐去
      key(57, pv(20, 4.5), pv(60, 2.5));
      key(60.5, pv(95, 4.5), pv(135, 2.5));
      key(64, pv(170, 5), pv(210, 2.5));
      // 竖排地名出、收的时刻对着景点在画面里出现、离开的时刻（按镜头朝向和距离算过，12-17）
      // 字（12-17 用户定）：横排大字是广告语，右边竖排是地名（和三部片子一样）；两种字不同时出。净慈寺、夕照寺、湖心亭不打
      caps.push({ text: '1915年的西湖', t0: 0.4, t1: 4.8, style: 'title' });
      // 12-17 样图：地名改成竖排小字标在景物旁边（用户：“宝石流霞就写在宝石塔边上”“雷峰夕照就写在雷峰塔边上”）
      caps.push({ text: '雷峰夕照', t0: 5.5, t1: 9.4, at: V(L.x, L.y + 22, L.z), r: 12 }); // 标在塔外侧，不碰塔身
      caps.push({ text: '夕照寺', t0: 10, t1: 12.6, at: V(X.x, X.y + 6, X.z), r: 26 });
      { const by = view('白云庵').target; caps.push({ text: '白云庵', t0: 6, t1: 10.5, at: V(by.x + 11, by.y + 4, by.z + 7), r: 24 }); } // 用户：“白云庵都路过了还不给标出来”——过雷峰塔时在画面左边湖岸
      caps.push({ text: '三潭印月', t0: 16.5, t1: 21.8, at: V(S.x, S.y + 8, S.z), r: 60 });
      caps.push({ text: '每一座亭，每一道桥，按老照片重建', t0: 24, t1: 30, style: 'title' });
      caps.push({ text: '湖心亭', t0: 27.3, t1: 31, at: V(H.x, H.y + 8, H.z), r: 30 }); // 27 秒前湖心亭还被三潭岛上的树挡着
      caps.push({ text: '孤山', t0: 27.3, t1: 32, at: V(-1080, 30, 800), r: 20 }); // 从南边看孤山正好在湖心亭后面，标在孤山西半边（湖心亭左边），两条字不挤在一起
      { const ph = view('平湖秋月').target; caps.push({ text: '平湖秋月', t0: 34.6, t1: 36.6, at: V(ph.x, ph.y + 6, ph.z), r: 18 }); } // 用户：“一闪而过……让这个字也跟着去掉”——36 秒从旁边掠过，字只留 2 秒
      caps.push({ text: '宝石流霞', t0: 38.5, t1: 43.3, at: V(B.x, B.y + 26, B.z), r: 14 });
      caps.push({ text: '昭庆寺', t0: 42.5, t1: 47.5, at: V(250, 8, -390), r: 115 });
      // 清波门（配乐唱的是清波门）：进城那一刻点名，城楼在镜头右后方、不在画面里，用老办法右边竖排（12-17 用户选 A）
      caps.push({ text: '清波门', t0: 45, t1: 49, size: 4.2, font: KAI }); // 用户：“要写得和昭庆寺一样大”
      caps.push({ text: '还有整座杭州城', t0: 44.6, t1: 50, style: 'title' });
      caps.push({ text: '武林门', t0: 50.8, t1: 53.4, at: V(W.x, W.y + 8, W.z), r: 18, size: 6 }); // 用户：“武林门直接写到城门边上去……写得再大一点”
      caps.push({ text: '浣纱河', t0: 56, t1: 61.2, size: 10, font: KAI }); // 用户：“浣纱河可以写大一点，最大就跟老的一样大”
      // 结尾：浣纱河画面隐去变黑以后，黑底上出广告语和网址（用户：“是淡出之后写这个东西”“带网址”）
      caps.push({ text: '浏览器打开，随处可去\nxihu4d.com', t0: 64.2, t1: 69.5, style: 'title' });
      demo = createDemo(keys, caps, 3, 2.5, 5.5, (p) => { const v = p.clone().project(camera); return v.z > 1 ? null : { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }); // 开场 3 秒黑屏渐入（字先出来），浣纱河 2.5 秒隐去，之后 5.5 秒黑场出广告语
    } else if (film === 'shijing') {
      // ---- 视频系列第一集：西湖十景（2026-12-05 用户定）----
      // 顺序（用户："从断桥开始……到双峰插云的北高峰视角结束"，按总飞行距离最短排）：断桥 → 平湖秋月 → 柳浪闻莺 → 雷峰夕照 → 南屏晚钟 →
      // 花港观鱼 → 三潭印月 → 苏堤春晓 → 曲院风荷 → 双峰插云。每景从按钮视角出发转一段弧（不转满），苏堤贴堤往北低飞，最后从北高峰拉高拉远淡出。
      // 字幕：右边竖排。断桥写"断桥残雪"（12-16 用户改：没有雪也用正式名字；12-05 定的只写"断桥"作废）。全片约 73 秒（用户："不要太长否则没人看"）
      // 按钮视角在实时模式里会被 OrbitControls 的俯仰限制和"不钻地"改一下（雷峰夕照：机位 y 6 → 27.9，目标 y 5 → 25.4），
      // 用户审过的是改过以后的样子。这里照实时模式走两遍，拿到实际机位再用（2026-12-05 出片：不这样雷峰夕照钻到石板地上）
      const eff = (v: { position: THREE.Vector3; target: THREE.Vector3 }) => {
        camera.position.copy(v.position); controls.target.copy(v.target);
        for (let k = 0; k < 3; k++) { controls.update(); keepCamAboveGround(); }
        return { position: camera.position.clone(), target: controls.target.clone() };
      };
      const tv = (label: string) => { const v = tabViews.get(label)!; return eff({ position: V(...v.position), target: V(...v.target) }); };
      const lv = (n: string) => eff(view(n));
      const caps: { text: string; t0: number; t1: number }[] = [];
      // 一景：从视角 v 出发转 sweep 度，t0 开始、停 dur 秒；字幕跟着这一景
      const stop = (text: string, v: { position: THREE.Vector3; target: THREE.Vector3 }, sweep: number, t0: number, dur: number, steps = 3) => {
        orbit(v, sweep, t0, dur, steps); caps.push({ text, t0: t0 + 0.2, t1: t0 + dur - 0.2 });
      };
      // 转场：上一景最后一帧 → 半空一点（高度按距离：越远飞得越高）→ 下一景第一帧
      const fly = (next: THREE.Vector3, nextTarget: THREE.Vector3, t0: number, t1: number, minY = 0) => {
        const a = keys[keys.length - 1], d = Math.hypot(next.x - a.pos.x, next.z - a.pos.z);
        const y = Math.max(a.pos.y, next.y, minY) + Math.min(120, 20 + d * 0.05);
        const m = a.pos.clone().lerp(next, 0.5);
        // 半路已经看着下一景（原来看两景目标点之间，正下方是水，画面一片黑）
        key((t0 + t1) / 2, V(m.x, y, m.z), nextTarget);
      };
      const first = (v: { position: THREE.Vector3; target: THREE.Vector3 }) => v.position;
      const vDq = lv('断桥'), vPh = lv('平湖秋月'), vLl = lv('柳浪闻莺'), vLf = tv('雷峰夕照'), vJc = lv('净慈寺'),
        vHg = lv('花港观鱼'), vSt = lv('小瀛洲'), vQy = lv('曲院风荷'), vBg = tv('双峰插云');
      stop('断桥残雪', vDq, 40, 0, 6);
      fly(first(vPh), vPh.target, 6, 8.5); stop('平湖秋月', vPh, -90, 8.5, 6, 5);
      fly(first(vLl), vLl.target, 14.5, 17.5); stop('柳浪闻莺', vLl, 40, 17.5, 4);
      fly(first(vLf), vLf.target, 21.5, 25); stop('雷峰夕照', vLf, 25, 25, 4, 2);
      fly(first(vJc), vJc.target, 29, 30.5); stop('南屏晚钟', vJc, 40, 30.5, 4);
      fly(first(vHg), vHg.target, 34.5, 37); stop('花港观鱼', vHg, -40, 37, 4);
      // 三潭印月：低空飞进小瀛洲（12-16 用户："小瀛洲……你没有进去，要稍微低空飞过去一下"；原来停在岛西南 70 米高转弧，vSt 不再用）。
      // 从南边湖面贴水（离水约 4 米）擦过近处那座石塔（−714, 2416），过三塔中间，抬高飞过我心相印亭、御碑亭，沿中轴到亭亭亭上空看九曲桥。
      // 比原来长 4 秒，后面整体往后挪 4 秒（全片 76 → 80 秒）
      void vSt;
      fly(V(-730, 5, 2452), V(-702, 2.5, 2392), 41, 43.5);
      key(43.5, V(-730, 5, 2452), V(-702, 2.5, 2392));
      key(45.5, V(-705, 3.8, 2402), V(-678, 3, 2345));
      key(47.2, V(-680, 8, 2350), V(-648, 5, 2296));
      key(49, V(-652, 17, 2302), V(-622, 4, 2244));
      key(50.8, V(-618, 18, 2232), V(-590, 3, 2168));
      key(52.5, V(-590, 19, 2172), V(-596, 2, 2098));
      caps.push({ text: '三潭印月', t0: 43.7, t1: 52.3 });
      // 苏堤春晓：停在压堤桥（桥和桥头的房子），按钮视角出发环绕（12-05 用户看了第一版："苏堤要在一条桥和房子那里停留，而不是草草走过整个苏堤"）
      const vSd = lv('苏堤');
      fly(first(vSd), vSd.target, 52.5, 54); stop('苏堤春晓', vSd, 45, 54, 4.5, 3);
      fly(first(vQy), vQy.target, 58.5, 60.5); stop('曲院风荷', vQy, 40, 60.5, 4);
      fly(first(vBg), vBg.target, 64.5, 69); stop('双峰插云', vBg, -25, 69, 5, 2);
      // 收尾：从北高峰慢慢拉高拉远，全湖入画，淡出
      { const l = keys[keys.length - 1]; key(77, l.pos.clone().add(l.pos.clone().sub(l.target).setY(0).multiplyScalar(1.2)).add(V(0, 160, 0)), l.target.clone().lerp(V(-500, 0, 1700), 0.5)); }
      // 开头补一个俯冲（照老演示片：从断桥东南半空 220 米降到断桥视角；12-05 用户："从西湖远的地方 zoom in 到断桥……"，"老视频用了 4 秒，那你这里也用 3 秒也行"）：
      // 整片往后挪 3 秒
      const ZOOM = 3;
      for (const k of keys) k.t += ZOOM;
      for (const c of caps) { c.t0 += ZOOM; c.t1 += ZOOM; }
      { const out = vDq.position.clone().sub(vDq.target).setY(0).multiplyScalar(5); keys.unshift({ t: 0, pos: vDq.target.clone().add(out).add(V(120, 0, 160)).setY(220), target: vDq.target.clone() }); }
      demo = createDemo(keys, caps);
    } else {
    // 0–4 俯冲断桥：从断桥东南半空降到断桥视角
    const dq = view('断桥');
    const out = dq.position.clone().sub(dq.target).setY(0).multiplyScalar(5);
    key(0, dq.target.clone().add(out).add(V(120, 0, 160)).setY(220), dq.target);
    // 4–10 断桥环绕 40°
    orbit(dq, 40, 4, 6, 3);
    // 12–19 行人视角：落到断桥西桥脚的石径上，人眼高度（堤面 0.8 + 1.7 米）往西走约 150 米（用户 2026-12-01）
    const walk = (s: number, t: number) => {
      const q = baidiAt(s), f = baidiAt(s + 40);
      key(t, V(q.x, 2.5, q.z), V(f.x, 2.3, f.z));
    };
    const s0 = sDq + st.length / 2 + 12;
    // 每 25 米一个关键帧，曲线贴着石径走，不拐出去
    for (let k = 0; k <= 6; k++) walk(s0 + 25 * k, 12 + (7 * k) / 6);
    // 19–23 缓缓升起，飞到锦带桥
    // 先在石径正上方升起（避开两边的树冠），再往外湖一侧飞出去
    { const q = baidiAt(s0 + 165), f = baidiAt(s0 + 260); key(20, V(q.x, 12, q.z), V(f.x, 4, f.z)); }
    glideBaidi((s0 + 150 + sJd) / 2 + 30, 21.5, 30, 18, 120);
    const jdv = view('锦带桥');
    // 23–28 锦带桥环绕 60°
    orbit(jdv, 60, 23, 5, 3);
    // 28–33 沿白堤西段到平湖秋月
    glideBaidi(sJd + 140, 30.5, 30, 10, 120);
    const pq = view('平湖秋月');
    // 33–42 平湖秋月环绕 150°（从临湖一面转到白堤一侧）
    orbit(pq, -150, 33, 9, 6, 1.15);
    // 42–47 升高，斜穿湖面飞往苏堤
    const yadiS = sudiS[yadiI];
    const sd0 = sudiPoint(yadiS + 100);
    high(keys[keys.length - 1].pos, V(sd0.x, 8, sd0.z), 44.5, 140);
    // 47–54 苏堤低飞，经过压堤桥和碑亭（往南）
    glideSudi(yadiS + 100, 47);
    glideSudi(yadiS + 20, 50.5);
    glideSudi(yadiS - 60, 54);
    // 54–58 飞往雷峰塔；58–65 拉近到约 75 米、塔身中段高度，绕塔转 120°，看残塔芯一面面转过去（用户 2026-12-01）
    const L = leifeng.position, lfv = view('雷峰塔');
    const ld = lfv.position.clone().sub(L).setY(0).normalize();
    const lfNear = { position: V(L.x + ld.x * 75, L.y + 26, L.z + ld.z * 75), target: V(L.x, L.y + 18, L.z) };
    high(keys[keys.length - 1].pos, lfNear.position, 56, 150);
    orbit(lfNear, 120, 58, 7, 6);
    // 65–71 往北横跨湖面飞到保俶塔；从塔北边往南看，西湖和白堤做背景（标签栏的保俶塔视角朝北，背后是空平地和地形边缘）
    const bc = { position: V(pg.x - 40, pg.y + 30, pg.z - 115), target: V(pg.x, pg.y + 18, pg.z) };
    high(keys[keys.length - 1].pos, bc.position, 68, 220);
    // 71–75 环绕 30°；75–77 拉开
    orbit(bc, -30, 71, 4, 2);
    const last = keys[keys.length - 1];
    key(77, last.target.clone().add(last.pos.clone().sub(last.target).multiplyScalar(1.6)).add(V(0, 40, 0)), last.target);

    demo = createDemo(keys, [
      { text: '断桥', t0: 3.5, t1: 9.5 },
      { text: '白堤', t0: 12, t1: 19 },
      { text: '锦带桥', t0: 23, t1: 27.5 },
      { text: '平湖秋月', t0: 33, t1: 40 },
      { text: '苏堤', t0: 47, t1: 53 },
      { text: '老雷峰塔', t0: 58, t1: 64.5 },
      { text: '保俶塔', t0: 71, t1: 76 },
    ]);
    }
    for (const id of ['tabs', 'compass', 'hud', 'toast']) {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    }
    controls.enabled = false;
  }
  const demoPose = (t: number) => {
    const p = demo!.pose(t);
    camera.position.copy(p.pos);
    controls.target.copy(p.target);
    camera.lookAt(p.target);
    camera.updateMatrixWorld(); // 景物旁标注要用这一帧的镜头算屏幕位置
    demo!.overlay(t);
  };
  // 逐帧出片：外部按时间调用，画面完全由 t 决定（湖面、云、镜头）
  (window as unknown as { renderAt: (t: number) => void; DURATION: number }).renderAt = (t: number) => {
    if (!demo) return;
    water.update(t);
    atmo.update(t);
    demoPose(t);
    keepCamAboveGround(); camera.lookAt(controls.target);
    csm.update();
    renderWithMirrors(renderer, scene, camera);
  };
  (window as unknown as { DURATION: number }).DURATION = demo ? demo.duration : 0;
  (window as unknown as { __demoCam: () => number[] }).__demoCam = () => [camera.position.x, camera.position.y, camera.position.z, controls.target.x, controls.target.y, controls.target.z].map((v) => +v.toFixed(1)); // 出片调试：当前机位和目标点
  // ---- 给自查脚本（tools/check.mjs）用的口子 ----
  {
    const orig = new Map<THREE.Object3D, boolean>();
    const isRoof = (o: THREE.Mesh) => (Array.isArray(o.material) ? o.material : [o.material]).some((m) => m.userData?.roof);
    // 植被：树叶、杂草都是透明贴图裁出来的（alphaTest > 0）
    const isVege = (o: THREE.Mesh) => (Array.isArray(o.material) ? o.material : [o.material]).some((m) => m.alphaTest > 0 || m.userData?.vege);
    const isLeaf = (o: THREE.Mesh) => (Array.isArray(o.material) ? o.material : [o.material]).some((m) => m.alphaTest > 0);
    const kindGroups = () => {
      const out: THREE.Object3D[] = [];
      scene.traverse((o) => { if (o.userData?.kind) out.push(o); });
      return out;
    };
    (window as unknown as { __xihu: unknown }).__xihu = {
      get landmarks() { return landmarks.map((l) => ({ name: l.name, x: l.x, z: l.z, radius: l.radius, view: { position: l.view.position.toArray(), target: l.view.target.toArray() } })); }, // 读的时候现算（?stream 后台补完会改碑亭的镜头）
      heightAt: (x: number, z: number) => terrain.heightAt(x, z),
      /** 测试：像点标签一样插队生成某处（12-13 验证出错重试） */
      jump: (name: string) => jumpTo(name),
      /** 测试：场景里叫这个名字的东西有几个（12-13 查重试以后有没有重复） */
      countNamed: (name: string) => { let n = 0; scene.traverse((o) => { if (o.name === name) n++; }); return n; },
      /** 测试：按场景下两层分组的顶点数（查重试以后多在哪一组） */
      vertsByGroup: () => { const r: Record<string, number> = {}; const add = (k: string, o: THREE.Object3D) => o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && m.geometry?.attributes.position) r[k] = (r[k] ?? 0) + m.geometry.attributes.position.count * ((c as THREE.InstancedMesh).isInstancedMesh ? (c as THREE.InstancedMesh).count : 1); }); for (const c of scene.children) { if (c.children.length) for (const d of c.children) add((c.name || c.type) + '/' + (d.name || d.type), d); else add(c.name || c.type, c); } return r; },
      /** 测试：场景里所有网格的顶点数之和（实例化的乘上个数），查重试以后有没有多出东西 */
      vertsTotal: () => { let v = 0; scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry?.attributes.position) v += m.geometry.attributes.position.count * ((o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1); }); return v; },
      /** 调试：地形叠加颜色图（北山、吴山）逐像素的 FNV 指纹（2026-12-08 北山颜色图挪进 Worker，几何指纹管不到贴图，用这个对） */
      overlayHash() {
        const u = (terrain.mesh.material as THREE.MeshStandardMaterial).userData.overlay as Record<string, { value: THREE.Texture | null }> | undefined;
        return ['tOverlay', 'tOverlay2'].map((k) => {
          const im = u?.[k]?.value?.image as HTMLCanvasElement | undefined; if (!im || !im.getContext) return null;
          const d = im.getContext('2d')!.getImageData(0, 0, im.width, im.height).data; let h = 0x811c9dc5;
          for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
          return `${im.width}x${im.height} ${(h >>> 0).toString(16)}`;
        });
      },
      /** 调试：从相机穿过屏幕上一点（nx, ny ∈ [0, 1]，左上为 0）打射线，返回打到的前几个网格名、世界坐标、面的法线（12-03 查城墙条纹） */
      pickScreen(nx: number, ny: number) {
        const rc = new THREE.Raycaster();
        rc.layers.enableAll();
        rc.setFromCamera(new THREE.Vector2(nx * 2 - 1, 1 - ny * 2), camera);
        return rc.intersectObjects(scene.children, true).slice(0, 3).map((h) => ({ name: h.object.name || h.object.type, p: h.point.toArray().map((v) => +v.toFixed(1)), n: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).toArray().map((v) => +v.toFixed(2)) : null }));
      },
      /** 调试：从 (x, 500, z) 往下打射线，返回打到的前几个网格名字和高度（排查"这块是什么"，12-03） */
      pick(x: number, z: number) {
        const rc = new THREE.Raycaster(new THREE.Vector3(x, 500, z), new THREE.Vector3(0, -1, 0));
        rc.layers.enableAll();
        return rc.intersectObjects(scene.children, true).slice(0, 4).map((h) => ({ name: h.object.name || h.object.parent?.name || h.object.type, y: +h.point.y.toFixed(2) }));
      },
      /** 请重画（按需渲染：改了画面但镜头没动的地方要调；截图脚本截前也调一次） */
      invalidate: () => idle.invalidate(),
      /** 按需渲染现在处在哪一档：full / low / stop */
      idleMode: () => (IDLE_OFF ? 'off' : idle.mode()),
      /** 到现在一共画了几帧（测帧率：隔一段时间取两次相减） */
      renderCount: () => renderCount,
      /** 镜头位置、朝向四元数、视角（只读，测惯性滑行用） */
      camPose: () => ({ p: camera.position.toArray(), q: camera.quaternion.toArray(), fov: camera.fov, h: renderer.domElement.clientHeight }),
      /** 开场镜头自己转（12-11）：现在在哪一段、转到几度（只读，测量用） */
      attract: () => (attract ? { st: attract.state(), deg: +attract.angleDeg().toFixed(2) } : null),
      /** 调试：镜头放到开场机位绕断桥转 deg 度的位置（找转的路线用） */
      attractAt: (deg: number) => { attract?.peek(deg); idle.invalidate(); },
      setCam(p: number[], t: number[]) {
        attract?.stop(); // 测试工具放镜头：开场自己转的那个停下，不然会把镜头转走
        idle.invalidate();
        camera.position.fromArray(p);
        controls.target.fromArray(t);
        camera.lookAt(controls.target);
        controls.update();
      },
      /** all = 正常；roof = 只画屋顶（瓦、脊、山花）和天空；none = 只画天空（两张一减就是屋顶的像素）；novege = 不画植被 */
      /** 调试（12-03 用户："为什么……loading 这么久，之后这么卡"）：一帧里（含倒影、阴影各遍）一共画了几次、多少三角形 */
      /** 调试：一帧里每一遍 renderer.render（主画面、倒影、阴影图不走 render）的绘制次数、三角形数 */
      /** 调试（12-04 用户："测试占了多少内存"）：几何体、贴图、渲染目标、阴影图各估多少 MB（按显存估，未压缩 RGBA、有 mipmap 乘 4/3） */
      memStats() {
        const geos = new Set<THREE.BufferGeometry>(), texs = new Set<THREE.Texture>(), byBlock: Record<string, number> = {};
        const gBytes = (g: THREE.BufferGeometry) => { let b = g.index ? g.index.array.byteLength : 0; for (const k in g.attributes) { const at = g.attributes[k] as THREE.BufferAttribute; b += at.array ? at.array.byteLength : 0; } return b; };
        const addTex = (v: unknown) => { if (v && (v as THREE.Texture).isTexture) texs.add(v as THREE.Texture); };
        for (const ch of scene.children) {
          let b = 0;
          ch.traverse((o) => {
            const m = o as THREE.Mesh; if (!m.geometry) return;
            if (!geos.has(m.geometry)) { geos.add(m.geometry); b += gBytes(m.geometry); }
            const im = o as THREE.InstancedMesh; if (im.isInstancedMesh) b += im.instanceMatrix.array.byteLength;
            for (const mat of ([] as THREE.Material[]).concat(m.material as THREE.Material)) { if (!mat) continue; for (const k in mat) addTex((mat as unknown as Record<string, unknown>)[k]); const u = (mat as THREE.ShaderMaterial).uniforms; if (u) for (const k in u) addTex(u[k].value); }
          });
          const key = ch.name || ch.type; byBlock[key] = (byBlock[key] || 0) + b;
        }
        let tex = 0, rt = 0; const big: string[] = [];
        for (const t of texs) { const im = t.image as { width?: number; height?: number } | undefined; const w = im?.width || 0, h = im?.height || 0; const b = w * h * 4 * (t.generateMipmaps !== false && !t.isRenderTargetTexture ? 4 / 3 : 1); if (t.isRenderTargetTexture) rt += b; else tex += b; if (b > 8e6) big.push(`${t.name || (t.isRenderTargetTexture ? '倒影目标' : '贴图')} ${w}×${h}`); }
        let shadow = 0; scene.traverse((o) => { const l = o as THREE.DirectionalLight; if (l.isLight && l.castShadow && l.shadow) shadow += l.shadow.mapSize.x * l.shadow.mapSize.y * 4; });
        const sz = renderer.getDrawingBufferSize(new THREE.Vector2()); const canvas = sz.x * sz.y * (4 + 4) * 4 * 2; // 颜色 + 深度，4 倍抗锯齿，双缓冲（粗估）
        const MB = (b: number) => Math.round(b / 1048576);
        const blocks = Object.entries(byBlock).filter(([, b]) => b > 2e6).sort((a, b) => b[1] - a[1]).map(([k, b]) => `${k} ${MB(b)}`);
        return { 几何体MB: MB([...geos].reduce((a, g) => a + gBytes(g), 0)), 几何体个数: geos.size, 贴图MB: MB(tex), 贴图个数: texs.size, 倒影渲染目标MB: MB(rt), 阴影图MB: MB(shadow), 画布MB: MB(canvas), 画布: `${sz.x}×${sz.y}`, 大贴图: big, 各块几何体MB: blocks };
      },
      /** 调试：场景里每一大块（scene 的直接子物件）有多少个网格、多少三角形（实例网格按实例数乘），投不投影 */
      meshStats() {
        const rows: { name: string; meshes: number; ktris: number; cast: number }[] = [];
        for (const ch of scene.children) {
          let meshes = 0, tris = 0, cast = 0;
          ch.traverse((o) => { if (!(o instanceof THREE.Mesh) || !o.visible) return; meshes++; if (o.castShadow) cast++; const g = o.geometry as THREE.BufferGeometry; const n = (g.index ? g.index.count : g.getAttribute('position')?.count ?? 0) / 3; tris += n * ((o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1); });
          if (meshes) rows.push({ name: ch.name || ch.type, meshes, ktris: Math.round(tris / 1000), cast });
        }
        return rows.sort((a, b) => b.meshes - a.meshes).slice(0, 30);
      },
      framePasses() {
        return new Promise((res) => {
          const passes: { cam: string; layers: number; calls: number; tris: number }[] = [];
          const r0 = renderer.render.bind(renderer);
          renderer.info.autoReset = false; renderer.info.reset();
          let c0 = 0, t0 = 0;
          renderer.render = (sc: THREE.Object3D, cam: THREE.Camera) => { const a = renderer.info.render.calls, b = renderer.info.render.triangles; r0(sc, cam); passes.push({ cam: (cam as THREE.Camera).name || cam.type, layers: cam.layers.mask, calls: renderer.info.render.calls - a, tris: Math.round((renderer.info.render.triangles - b) / 1000) }); c0 = renderer.info.render.calls; t0 = renderer.info.render.triangles; };
          requestAnimationFrame(() => { renderer.info.reset(); passes.length = 0; requestAnimationFrame(() => { renderer.render = r0; const total = { calls: renderer.info.render.calls, ktris: Math.round(renderer.info.render.triangles / 1000) }; renderer.info.autoReset = true; void c0; void t0; res({ total, passes }); }); });
        });
      },
      frameInfo() {
        return new Promise((res) => { renderer.info.autoReset = false; renderer.info.reset(); requestAnimationFrame(() => requestAnimationFrame(() => { const r = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, programs: renderer.info.programs?.length }; renderer.info.autoReset = true; res(r); })); });
      },
      show(mode: 'all' | 'roof' | 'none' | 'novege') {
        idle.invalidate();
        scene.traverse((o) => {
          if (!(o instanceof THREE.Mesh) || o === atmo.sky) return;
          if (!orig.has(o)) orig.set(o, o.visible);
          const v = orig.get(o)!;
          o.visible = mode === 'all' ? v : mode === 'roof' ? v && isRoof(o) : mode === 'novege' ? v && !isVege(o) : false;
        });
      },
      /** 自查：桥端接没接上 */
      bridgeJoints: () => bridgeJoints,
      /** 自查：栏杆两端离桥面端的距离 */
      railJoints: () => railJoints,
      /** 自查：桥头两侧驳岸砌到水下没有（返回没打到石头的点） */
      headCheck: () => headCheck(),
      /** 自查：玉带桥桥头接岸 */
      yudaiCheck: () => yudaiCheck(),
      /** 自查：驳岸、桥台、堤端墙的下沿（应低于湖面） */
      revetBottoms: () => { const out: [string, number][] = []; const bb = new THREE.Box3(); scene.traverse((o) => { if (o instanceof THREE.Mesh && o.userData.revet) { bb.setFromObject(o); out.push([o.parent?.name || o.name || '驳岸', +bb.min.y.toFixed(2)]); } }); return out; },
      /** 调试：(x, z) 附近 r 米内的树叶网格（普通网格的位置、缩放；实例化网格的实例） */
      leavesNear(x: number, z: number, r: number) {
        const out: unknown[] = [];
        const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
        scene.traverse((o) => {
          if (!(o instanceof THREE.Mesh) || !isLeaf(o)) return;
          const each = (mw: THREE.Matrix4, i: number) => { mw.decompose(p, q, s); if (Math.hypot(p.x - x, p.z - z) < r) out.push({ inst: i, x: +p.x.toFixed(1), z: +p.z.toFixed(1), y: +p.y.toFixed(1), s: +s.x.toFixed(2), parent: o.parent?.name ?? '' }); };
          if (o instanceof THREE.InstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); each(m4.premultiply(o.matrixWorld), i); }
          else each(o.matrixWorld.clone(), -1);
        });
        return out;
      },
      /** 景点附近（水平 r 米内）有哪几类构件（userData.kind） */
      kindsNear(x: number, z: number, r: number) {
        const ks = new Set<string>();
        const p = new THREE.Vector3();
        for (const o of kindGroups()) {
          o.getWorldPosition(p);
          const box = new THREE.Box3().setFromObject(o);
          const cx = Math.max(box.min.x, Math.min(x, box.max.x)), cz = Math.max(box.min.z, Math.min(z, box.max.z));
          if (Math.hypot(cx - x, cz - z) < r) ks.add(o.userData.kind);
        }
        return [...ks];
      },
      /** 檐角近景（自查用，2026-12-02：硬山房墀头和封檐板同平面闪烁，固定机位太远查不出）：
       *  r 以内每栋房屋、亭，按它自己的朝向取四个檐角（屋顶外沿、离地约六成高处），返回 [名字, 角点, 往外的方向] */
      eaveCorners(x: number, z: number, r: number) {
        const out: [string, number[], number[]][] = [];
        const inv = new THREE.Matrix4(), m = new THREE.Matrix4(), bb = new THREE.Box3(), loc = new THREE.Box3();
        for (const o of kindGroups()) {
          if (o.userData.kind !== '房屋' && o.userData.kind !== '亭') continue;
          let up = o.parent, nested = false; while (up) { if (up.userData.kind) nested = true; up = up.parent; } if (nested) continue; // 嵌套的只算最外层
          o.updateWorldMatrix(true, true);
          bb.setFromObject(o);
          const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
          if (Math.hypot(cx - x, cz - z) > r) continue;
          inv.copy(o.matrixWorld).invert();
          loc.makeEmpty();
          o.traverse((q) => { if (q instanceof THREE.Mesh && q.visible) { q.geometry.computeBoundingBox(); m.multiplyMatrices(inv, q.matrixWorld); loc.union(q.geometry.boundingBox!.clone().applyMatrix4(m)); } });
          const g0 = Math.max(terrain.heightAt(cx, cz), 0);
          for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const lp = new THREE.Vector3(sx > 0 ? loc.max.x : loc.min.x, 0, sz > 0 ? loc.max.z : loc.min.z).applyMatrix4(o.matrixWorld);
            const ld = new THREE.Vector3(sx, 0, sz).transformDirection(o.matrixWorld);
            const top = bb.max.y;
            lp.y = g0 + (top - g0) * 0.6;
            out.push([o.name || o.userData.kind, [+lp.x.toFixed(2), +lp.y.toFixed(2), +lp.z.toFixed(2)], [+ld.x.toFixed(3), 0, +ld.z.toFixed(3)]]);
          }
        }
        return out.slice(0, 40);
      },
      /** 叠面（踩坑清单 Z01）：r 以内每栋房屋、亭，找"在同一平面上、又互相盖住一块"的两个三角形（来自不同的面）。
       *  做法：三角形按平面（法线、到原点距离，1 厘米、1° 量化）分桶；同桶里两两投到平面上，各往里收 1 厘米后还重叠就算。
       *  返回 [房子名, 重叠对数, 一处的位置]。2026-12-02 硬山房墀头和封檐板同平面，截图抖动查不出（格子窗也会抖），改查几何 */
      coplanar(x: number, z: number, r: number, kinds: string[] = ['房屋', '亭']) {
        const out: [string, number, number[]][] = [];
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), bb = new THREE.Box3();
        for (const o of kindGroups()) {
          if (!kinds.includes(o.userData.kind)) continue;
          let up = o.parent, nested = false; while (up) { if (up.userData.kind) nested = true; up = up.parent; } if (nested) continue;
          o.updateWorldMatrix(true, true);
          bb.setFromObject(o);
          if (Math.hypot((bb.min.x + bb.max.x) / 2 - x, (bb.min.z + bb.max.z) / 2 - z) > r) continue;
          type Tri = { p: THREE.Vector3[]; id: number; n: THREE.Vector3; m: string; n0: THREE.Vector3; ds: boolean };
          const buckets = new Map<string, Tri[]>();
          let id = 0;
          o.traverse((q) => {
            if (!(q instanceof THREE.Mesh) || !q.visible || q instanceof THREE.InstancedMesh) return;
            const mat = q.material as THREE.Material;
            if ((mat as THREE.MeshStandardMaterial).alphaTest > 0 || mat.transparent) return;
            const pos = q.geometry.getAttribute('position'), idx = q.geometry.getIndex();
            const cnt = idx ? idx.count : pos.count;
            for (let t = 0; t + 2 < cnt; t += 3) {
              const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
              a.fromBufferAttribute(pos, i0).applyMatrix4(q.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(q.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(q.matrixWorld);
              n.subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
              const area = n.length() / 2; if (area < 1e-4) continue;
              n.normalize();
              // 法线朝向统一（正反面同平面也算叠）
              const sgn = (n.x || n.y || n.z) && (Math.abs(n.x) > 1e-6 ? n.x : Math.abs(n.y) > 1e-6 ? n.y : n.z) < 0 ? -1 : 1;
              const nn = n.clone().multiplyScalar(sgn), d = nn.dot(a);
              const key = `${Math.round(nn.x * 60)},${Math.round(nn.y * 60)},${Math.round(nn.z * 60)},${Math.round(d * 100)}`;
              (buckets.get(key) ?? buckets.set(key, []).get(key)!).push({ n0: n.clone(), ds: mat.side === THREE.DoubleSide, p: [a.clone(), b.clone(), c.clone()], id, n: nn, m: (mat as THREE.MeshStandardMaterial).color ? '#' + (mat as THREE.MeshStandardMaterial).color.getHexString() + ((mat as THREE.MeshStandardMaterial).map ? '+tex' : '') : mat.type });
            }
            id++;
          });
          let pairs = 0; let where: number[] = []; const detail: string[] = [];
          for (const list of buckets.values()) {
            if (list.length < 2 || list.length > 400) continue;
            for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
              const A = list[i], B = list[j];
              if (A.id === B.id) continue; // 同一个面（同一网格）里相邻的三角形本来就共面
              if (A.n0.dot(B.n0) < 0 && !A.ds && !B.ds) continue; // 背对背贴着（两面都朝里、被挡住），不会闪
              // 投到平面坐标系
              const nn = A.n, u = Math.abs(nn.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(nn).normalize() : new THREE.Vector3(1, 0, 0).cross(nn).normalize(), v = nn.clone().cross(u);
              const P = (t: Tri) => { const cx = (t.p[0].dot(u) + t.p[1].dot(u) + t.p[2].dot(u)) / 3, cy = (t.p[0].dot(v) + t.p[1].dot(v) + t.p[2].dot(v)) / 3; return t.p.map((q) => { const px = q.dot(u), py = q.dot(v), L = Math.hypot(px - cx, py - cy) || 1; const k = Math.max(0, L - 0.01) / L; return [cx + (px - cx) * k, cy + (py - cy) * k]; }); };
              const ta = P(A), tb = P(B);
              // 分离轴：两个三角形的 6 条边法向
              let sep = false;
              for (const tri of [ta, tb]) for (let e = 0; e < 3 && !sep; e++) {
                const [x0, y0] = tri[e], [x1, y1] = tri[(e + 1) % 3], ax = -(y1 - y0), ay = x1 - x0;
                const pa = ta.map(([px, py]) => px * ax + py * ay), pb = tb.map(([px, py]) => px * ax + py * ay);
                if (Math.max(...pa) <= Math.min(...pb) + 1e-6 || Math.max(...pb) <= Math.min(...pa) + 1e-6) sep = true;
              }
              if (!sep) { pairs++; if (!where.length) where = [+A.p[0].x.toFixed(2), +A.p[0].y.toFixed(2), +A.p[0].z.toFixed(2)]; const k2 = `${A.m}×${B.m} n=${A.n.x.toFixed(1)},${A.n.y.toFixed(1)},${A.n.z.toFixed(1)} y≈${A.p[0].y.toFixed(1)} @${A.p[0].x.toFixed(0)},${A.p[0].z.toFixed(0)}`; if (!detail.includes(k2) && detail.length < 24) detail.push(k2); }
            }
          }
          if (pairs) out.push([o.name || o.userData.kind, pairs, where, detail] as unknown as [string, number, number[]]);
        }
        return out;
      },
      /** 树冠穿进房子：房屋、亭的墙身（去掉屋檐出挑、只到墙高）和树冠球相交就报。返回 [房子中心, 树冠中心, 树冠半径] */
      treeClash(x: number, z: number, r: number) {
        // 房子的墙身：在房子自己的坐标系里算（房子斜着放时，按正南正北的方框会比房子大一圈，误报）
        const walls: { box: THREE.Box3; inv: THREE.Matrix4; scale: number }[] = [];
        for (const o of kindGroups()) {
          if (o.userData.kind !== '房屋' && o.userData.kind !== '亭') continue;
          let up = o.parent, nested = false; while (up) { if (up.userData.kind) nested = true; up = up.parent; } if (nested) continue; // 嵌套的只算最外层
          o.updateWorldMatrix(true, true);
          const inv = o.matrixWorld.clone().invert(), b = new THREE.Box3(), tmp = new THREE.Box3();
          o.traverse((m) => {
            if (!(m instanceof THREE.Mesh)) return;
            m.geometry.computeBoundingBox();
            tmp.copy(m.geometry.boundingBox!).applyMatrix4(inv.clone().multiply(m.matrixWorld));
            b.union(tmp);
          });
          const wc = new THREE.Vector3((b.min.x + b.max.x) / 2, 0, (b.min.z + b.max.z) / 2).applyMatrix4(o.matrixWorld);
          if (Math.hypot(wc.x - x, wc.z - z) > r) continue;
          // 屋檐出挑约 1.3 米、屋顶约占上部四成：只留墙身
          b.min.x += 1.3; b.max.x -= 1.3; b.min.z += 1.3; b.max.z -= 1.3; b.max.y = b.min.y + (b.max.y - b.min.y) * 0.6;
          if (b.min.x < b.max.x && b.min.z < b.max.z) walls.push({ box: b, inv, scale: o.getWorldScale(new THREE.Vector3()).x });
        }
        const hits: number[][] = [];
        const m4 = new THREE.Matrix4(), c = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion();
        scene.traverse((o) => {
          if (!(o instanceof THREE.Mesh) || !isLeaf(o) || !o.visible) return;
          o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox!;
          const test = (mw: THREE.Matrix4) => {
            mw.decompose(c, q, sc);
            // 树冠的水平半径（包围盒半宽，按六成半算——柳树树冠边上稀疏）和高度范围；用包住整棵树的球会把树干高度也算进半径
            const s0 = Math.max(sc.x, sc.z), rh = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2 * s0 * 0.65;
            if (rh < 1 || rh > 12) return; // 杂草、远山合成一块的灌木，不算树
            const cx = c.x + (bb.min.x + bb.max.x) / 2 * s0, cz = c.z + (bb.min.z + bb.max.z) / 2 * s0;
            const y0 = c.y + bb.min.y * sc.y, y1 = c.y + bb.max.y * sc.y;
            for (const { box: w, inv, scale } of walls) {
              const lc = new THREE.Vector3(cx, (y0 + y1) / 2, cz).applyMatrix4(inv), ly0 = lc.y - (y1 - y0) / 2 / scale, ly1 = lc.y + (y1 - y0) / 2 / scale;
              const dx = Math.max(w.min.x - lc.x, 0, lc.x - w.max.x), dz = Math.max(w.min.z - lc.z, 0, lc.z - w.max.z);
              if (Math.hypot(dx, dz) * scale < rh && ly0 < w.max.y && ly1 > w.min.y) { hits.push([+cx.toFixed(1), +cz.toFixed(1), +cx.toFixed(1), +cz.toFixed(1), +rh.toFixed(1)]); return; }
            }
          };
          if (o instanceof THREE.InstancedMesh) {
            for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); test(m4.premultiply(o.matrixWorld)); }
          } else test(o.matrixWorld);
        });
        return hits;
      },
    };
  }
  await hillOverlayP; // 北山颜色图（Worker）要在第一帧之前叠上
  const demoStart = performance.now();
  (lingyin?.userData.restoreNormals as (() => void) | undefined)?.(); // ?stream 时灵隐寺还没生成，后台补完再还原。灵隐寺局部地面四周主地形的法线：净慈寺等后来重算过，再还原一次
  (liuzhuang?.userData.restoreNormals as (() => void) | undefined)?.();
  // 逐帧模式不跑实时循环。加载封面（"正在生成西湖和景点……"）原来在第一帧画完时撤，逐帧模式不画那一帧，封面一直盖着，
  // 截出来全是封面（2026-12-05 出十景静帧时发现）：这里直接撤掉；上面两处法线还原也挪到这句前面，逐帧模式也要做
  if (demoMode === 'frames') { const el = document.getElementById('loading'); el?.remove(); loadingMsg(null); return; }
  tmark('build 结束（开始画第一帧）');
  let firstFrame = true;
  let farTrees: { update: (c: THREE.Camera) => void } | null = null; // 精简版远处的树（scene/farTrees.ts）
  let farProxies: { update: (c: THREE.Camera) => void } | null = null; // 精简版远看版（scene/farProxy.ts），全部景点补完以后才有
  const WATCHDOG = (MOBILE && !query.has('nowatchdog')) || query.has('watchdog');
  let wdLast = 0, wdSlow = -1, wdBreak = true; const wdCamM = new Float64Array(16); // 手机兜底：上一帧“活动”档的时刻、从什么时候开始一直慢
  const lastCamM = new Float64Array(16); // 上一帧镜头（精简版判断在不在拖动，见下面阴影）
  const DBG_NOREFL = query.get('dbg') === 'norefl' || query.get('dbg') === 'none', DBG_NOSHADOW = query.get('dbg') === 'noshadow' || query.get('dbg') === 'none'; // 性能调试：倒影、阴影不更新（2026-12-06，只用来量各占多少）
  /**
   * 自动降档（2026-12-08 Part IX 的 F）：跑起来以后一帧画得太慢，就降一档（高 → 中 → 低）。12-09 起降错了能升回来，最多回到开场判断的那一档。
   * 看三样，取大的：
   * - 按“画一次要多久”估整个场景一帧要多久：renderer.render 花的时间 ÷ 这一帧画了几次 × 这一档景点补齐以后大约画几次（高 1.5 万、中 6000）。
   *   加载早期景点没补齐，一帧画得少、看着不慢（12-08 第一版按 render 时间判，普通电脑模拟到第 39 秒才降），按每次的成本估，开场几秒就看得出机器快慢
   * - renderer.render 实际花多久（不含后台生成）
   * - 全部出齐以后两帧之间隔多久（显卡慢时 render 很快返回，要看间隔）
   * 每 12 帧取一次中位数，连续三次超过门槛才降（12-09 由两次改），降完 2 秒内不再判断。全部出齐以后不外推、只看实际，降错了能升回来（12-09，见下面 sample 里）（慢电脑上一帧 0.2–0.3 秒，12 帧就 3 秒）。从高档降时估一下中档够不够快，不够直接到低档。?quality= 指定了档位、?noauto、演示片都不降。
   * 门槛：高 → 中 看 ?autoHigh（默认 90 毫秒，约 11 帧），中 → 低 看 ?autoMid（默认 50 毫秒，20 帧）。
   * 用户的电脑高档主要视角 15–19 帧，12-08 实量这个数是 50–62 毫秒，离 90 还有余地，不会被降（用户的电脑画质不动）。普通电脑模拟高档约 230 毫秒
   */
  const drawCalls = { n: 0 }; // 一帧画了几次（含阴影、倒影；renderer.info 每次 render 都清零，嵌套的倒影会把主画面的数清掉，只能自己数）
  { const f0 = renderer.renderBufferDirect.bind(renderer); renderer.renderBufferDirect = (...a: Parameters<typeof f0>) => { drawCalls.n++; return f0(...a); }; }
  const autoTier = (() => {
    let tier = QUALITY, over = 0, under = 0, holdUntil = 0, lastAt = 0, quietUntil = 0, downs = 0, wins = 0;
    const START = QUALITY, ORDER = ['low', 'mid', 'high'] as const, DPR0 = renderer.getPixelRatio();
    const rs: number[] = [], gaps: number[] = [], per: number[] = [], cs: number[] = [];
    const on = !QUALITY_Q && !demo && !query.has('noauto');
    const TH = { high: qn('autoHigh', 90), mid: qn('autoMid', 50), low: Infinity } as Record<typeof QUALITY, number>;
    const FULL_CALLS = { high: 15000, mid: 6000, low: 4000 } as Record<typeof QUALITY, number>; // 12-08 实量：主要视角全开 1.3–1.6 万次，中档平均约 6000，低档约 4000
    const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1] ?? 0; };
    const st = { tier, last: 0, log: [] as string[] }; // last：最近一次量到的一帧毫秒数（看门槛定得对不对）
    (window as unknown as { __autoTier: unknown }).__autoTier = st;
    // 不该算的帧（2026-12-09 手机精简 3D 和加载 Part I 第 1 步，第三方意见）：页面在后台、窗口没焦点、窗口改大小或挪屏以后 2 秒、
    // 镜头飞行中和飞完 1.5 秒。这些时候慢一阵子不是机器慢
    let blurred = false, flyEnd = 0;
    const quiet = (ms: number) => { quietUntil = Math.max(quietUntil, performance.now() + ms); };
    window.addEventListener('blur', () => { blurred = true; });
    window.addEventListener('focus', () => { blurred = false; quiet(2000); });
    window.addEventListener('resize', () => quiet(2000));
    document.addEventListener('visibilitychange', () => quiet(2000));
    const set = (next: typeof QUALITY, at: number, m: number) => {
      st.log.push(`${Math.round(at / 100) / 10} 秒：一帧 ${Math.round(m)} 毫秒，${tier} → ${next}`);
      console.log('[自动降档]', st.log[st.log.length - 1]);
      tier = next; st.tier = tier;
      if (tier === 'low' && !lowNow && !query.has('nolowcanvas')) { lowNow = true; preUploadDirty = true; } // 降到低档以后补的景点也缩画布（?nolowcanvas 对照：照原来只看开场档位）
      perf.apply(fxWithQuery(TIER_FX[tier], query));
      if (!(DPR_Q > 0)) renderer.setPixelRatio(tier === 'high' ? DPR0 : 1);
      over = 0; under = 0; rs.length = 0; gaps.length = 0; per.length = 0; cs.length = 0; lastAt = 0;
    };
    return {
      /** 开场判断做完没有：判断过 4 轮（约 48 帧）或已经到低档，或指定了档位。做完以前加载期间照旧全速画，好让它早点看出机器慢（12-09 第 2 步） */
      settled: () => !on || tier === 'low' || wins >= 4,
      skip() { lastAt = 0; },
      sample(ms: number, at: number, calls: number) {
        if (nav.flying) flyEnd = at;
        if (blurred || document.hidden || at < quietUntil || at - flyEnd < 1500) { lastAt = 0; return; }
        if (at < holdUntil) { lastAt = at; return; }
        const allDone = !!(window as unknown as { __xihuAllDone?: boolean }).__xihuAllDone;
        // 全部出齐以前按“画一次要多久 × 补齐以后大约画几次”估（景点没补齐，一帧画得少，看着不慢）。
        // 全部出齐以后场景是完整的，只看实际：12-09 查出来，龙井、灵隐寺这类画得少但每次画得重的视角，外推估成 90–105 毫秒，
        // 实际只要 17–35 毫秒，用户的电脑开大窗口就是这样被误降的
        rs.push(allDone ? ms : Math.max(ms, calls > 200 ? ms / calls * FULL_CALLS[tier] : 0)); cs.push(calls); if (calls > 200) per.push(ms / calls); if (lastAt && at - lastAt < 1500) gaps.push(at - lastAt); lastAt = at;
        if (rs.length < 12) return;
        wins++;
        const m = Math.max(med(rs), allDone ? med(gaps) : 0);
        const pc = med(per), mc = med(cs); rs.length = 0; gaps.length = 0; per.length = 0; cs.length = 0; st.last = Math.round(m);
        if (!on) return; // 指定了档位：只量不降
        // 升回来：降过档、全部出齐以后，在画得多的视角上（绘制次数够这一档的一半，灵隐寺、郭庄这类轻视角不算），按“这一档实际 × 上一档大约慢几倍”
        // 估上一档，连续 4 次低于上一档门槛就升一档，最多回到开场那一档。倍数按 12-09 两台机器实量取偏保守的：低 → 中 1.8，中 → 高 2。
        // 用户的电脑低档断桥 24 毫秒估 43、中档 33 估 66，能升回去。普通电脑低档主要视角 48–68 毫秒估 86 以上，不升。降过 3 次不再升（免得来回跳）
        const up = ORDER[ORDER.indexOf(tier) + 1], UPX = { mid: 1.8, high: 2 } as Record<string, number>;
        if (up && ORDER.indexOf(up) <= ORDER.indexOf(START) && allDone && downs < 3 && mc >= FULL_CALLS[tier] / 2) {
          under = m * UPX[up] < TH[up] ? under + 1 : 0;
          if (under >= 4) { set(up, at, m); holdUntil = at + 5000; return; }
        }
        if (tier === 'low') return;
        over = m > TH[tier] ? over + 1 : 0;
        if (over < 3) return; // 连续 3 次超过门槛才降（原来 2 次，12-09 定稳一些）
        holdUntil = at + 2000; downs++;
        // 高档降的时候按每次成本估一下中档：中档也过不了门槛就直接到低档
        set(tier === 'high' && pc * FULL_CALLS.mid <= TH.mid ? 'mid' : 'low', at, m);
      },
    };
  })();
  let cloudPaused = 0, pauseStart = -1; // 云的时间：只在活动档往前走。低频、定格时倒影不更新，云要停下才和倒影对得上，醒来接着走、不跳
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime();
    if (firstFrame) { // 第一帧画完（含着色器编译）再记一笔
      firstFrame = false;
      if (!demo) stat('加载/画面出来'); // 访问统计：3D 第一帧画完（12-17）
      requestAnimationFrame(() => { loadingDone(OV?.prepare() ?? false); if (!stageCity) loadingMsg(null); tmark('第一帧画完'); const rows = timing.map(([l, ms], k) => `${l} ${ms} ms（+${k ? ms - timing[k - 1][1] : ms}）`); console.log('[timing]\n' + rows.join('\n')); (window as unknown as { __timing: unknown }).__timing = timing; });
    }
    // 自查截图时冻住云和湖面（三张图之间云会飘，云边会被误当成屋顶像素）
    const freezeAt = (window as unknown as { __xihuFreezeAt?: number }).__xihuFreezeAt; // 回归截图：云和湖面冻在固定时间点（tools/snap.mjs），两次截图逐像素相同
    const frozen = !!(window as unknown as { __xihuFrozen?: boolean }).__xihuFrozen;
    // 镜头每帧都更新（不画的帧也要走：飞行、松手后的惯性、演示）
    if (demo) {
      demoPose(((performance.now() - demoStart) / 1000) % (demo.duration + 2));
    } else {
      attract?.update(performance.now());
      nav.update(performance.now());
      controls.update();
    }
    // 不许钻到地下：相机至少在地面（或水面）以上 1.5 米，目标点不低于地面。
    // 否则往下一拖就进了山体，从背面看山是透明的，只剩树浮在空中（用户 2026-12-01）
    keepCamAboveGround();
    // 后台补景点期间（2026-12-09 手机精简 3D 和加载 第 2 步）：原来一直全速画，人不动也画，普通电脑模拟上 70 秒里有 17 秒花在画帧上。
    // 现在开场判断做完以后就和加载完一样按需画：人在动全速，停下 1 秒每秒 10 帧，10 秒后定格。补上一个景点画两帧全套（tmark → idle.kick）。?bgfull 回到原来一直全速
    const loading = !(window as unknown as { __xihuReady?: boolean }).__xihuReady;
    const legacy = IDLE_OFF || freezeAt !== undefined || frozen || (loading && (firstFrame || !STREAM || BG_FULL || !autoTier.settled())) || !!demo;
    // 镜头自己转的时候每秒最多画 30 帧（加载时少抢后台补景点的时间）。下面 WATCHDOG 手机兜底也不算这些帧：只看用户拖的时候卡不卡
    if (OV?.showing() && attract?.state() === 'off') OV.takeover(); // 开场视频放着的时候用户碰了：换成实时 3D 交给用户
    if (attract?.moving()) idle.invalidate(); // 摆到两头很慢，一帧挪不到 1 像素，按需渲染会当成没动、一帧都不画（12-11 手机模拟上来回摆时画面定住）
    if (!legacy && attract?.shouldSkipFrame()) return;
    const mode = idle.tick(legacy);
    if (!legacy && idle.mode() !== 'full') wdBreak = true; // 手机兜底：降过档（人停下了）就算断开
    if (mode === null) return;
    const full = mode === 'full';
    if (full && pauseStart >= 0) { cloudPaused += t - pauseStart; pauseStart = -1; }
    else if (!full && pauseStart < 0) pauseStart = t;
    if (freezeAt !== undefined) { water.update(freezeAt); atmo.update(freezeAt); } else if (!frozen) {
      water.update(t + animShift.w); // 水波低频档也动
      if (full) atmo.update(t - cloudPaused + animShift.a);
    }
    // 低频档：倒影（所有水面）、阴影都不重算——镜头没动，上一帧的倒影图、阴影图仍然对
    if (full && renderCount % 60 === 0) perf.tag(scene); // 不分批、杭州城等别的路径加进来的东西也挂上图层（挂过的跳过）
    const skipRefl = perf.beforeRender(full); // B 远处阴影该不该画这一帧、D 小东西进不进倒影、E 这一帧倒影更不更新
    reflections.paused = !full || DBG_NOREFL || skipRefl;
    // 手机精简版（?lite）：拖动、转镜头的时候不重画阴影图，停下来再画（12-10 Part VI 第 2 节第 1 项）。太阳不动，没重画的阴影图
    // 和它自己的投影矩阵一起留着，地上的影子位置照旧对，只是镜头转到原来阴影图外面的地方暂时没有影子，停下来那一帧补上。
    // 按手机速度模拟，拖动时每帧少画约四成（断桥 2471 → 1536 次）。?liveshadow 照旧每帧画
    let camMoving = false;
    if (LITE && !query.has('liveshadow')) { camera.updateMatrixWorld(); const e = camera.matrixWorld.elements; camMoving = e.some((v, i) => Math.abs(v - lastCamM[i]) > 1e-6); lastCamM.set(e); }
    renderer.shadowMap.autoUpdate = full && !DBG_NOSHADOW && !camMoving;
    // 手机兜底只算镜头在动的帧（12-10 模拟器：转屏以后镜头不动、还在活动档，每帧连阴影一起画，软件显卡一帧一百多毫秒，10 秒后被误退回静帧。人没在拖不算卡）
    let wdMove = false;
    if (WATCHDOG) { camera.updateMatrixWorld(); const e = camera.matrixWorld.elements; wdMove = e.some((v, i) => Math.abs(v - wdCamM[i]) > 1e-6); wdCamM.set(e); if (!wdMove) wdBreak = true; }
    farProxies?.update(camera);
    farTrees?.update(camera);
    compass.update();
    if (full) csm.update();
    const r0 = performance.now(), c0 = drawCalls.n, mem0 = renderer.info.memory.geometries + renderer.info.memory.textures + renderer.info.programs!.length;
    renderWithMirrors(renderer, scene, camera);
    // 这一帧有新东西传上显卡、或编了新着色器的不算（加载时新景点第一次画的那几帧特别慢，12-08 用户的电脑被这种帧误判降过一次）
    if (full && !firstFrame && freezeAt === undefined && !frozen && renderer.info.memory.geometries + renderer.info.memory.textures + renderer.info.programs!.length === mem0) autoTier.sample(performance.now() - r0, r0, drawCalls.n - c0);
    else autoTier.skip(); // 不算的帧：下一帧和它之间的间隔也不算（截图工具、冻住画面时不判断，12-08 截图之间的停顿被当成卡，降过一次）
    renderCount++;
    // 手机兜底：加载完以后，拖动（镜头在动）时连续 10 秒每帧都超过 0.1 秒（低于 10 帧）就退回静帧（12-10 Part VI 第 4 步）。只看“活动”档、镜头在动、连着画的帧（中间降过档或镜头停过就算断开，
    // 镜头停下以后降档不算），有新东西传上显卡、编着色器的那一帧不算。?nowatchdog 关掉，?watchdog 在电脑上也打开（测试用）
    if (WATCHDOG && full && wdMove && !attract?.moving() && !firstFrame && freezeAt === undefined && !frozen && (window as unknown as { __xihuReady?: boolean }).__xihuReady) {
      // 中间一直在“活动”档（没降过档）的两帧才算连着，不管隔多久：很慢的手机一帧两三秒也要算进去，人不动降档的空当不算。
      // 120 Hz 的手机按 60 帧上限隔一圈画一次，也算连着
      const now = performance.now(), dt = now - wdLast, consec = !wdBreak; wdLast = now; wdBreak = false;
      const fresh = renderer.info.memory.geometries + renderer.info.memory.textures + renderer.info.programs!.length !== mem0;
      if (!consec || dt <= 100) wdSlow = -1; else if (!fresh) { if (wdSlow < 0) wdSlow = now - dt; else if (now - wdSlow > 10000) phoneFallback(`这台${DEV_NAME}跑 3D 太吃力，先看静帧。`); }
    }
  });
  /**
   * 全部出齐以后放掉 JS 里用不到的那份（2026-12-07 省内存第 1、2 项，docs/performance/普通电脑和手机优化-2026-12-07.md Part II）：
   * - 程序画的贴图背后的画布：传上显卡以后就用不到了（实测约 0.9 GB，网页和显卡那边各一份）。同一张画布被几张贴图用，要几张都传完才放。
   * - 几何数据：传上显卡以后 JS 里那份只剩打射线、读高度用（实测约 0.9 GB）。留下：能点的景点（双击飞过去打射线）、
   *   灵隐刘庄局部地面（镜头不钻地每帧读）、主地形、实例网格、积云、会变的。放之前先算好包围球、包围盒（判断在不在画面里要用）。
   * 还没传上显卡的（还没被画到的），等传完再放。生成过程中各景点要互相读，所以只能等全部出齐。
   * 代价：浏览器把显卡数据清掉（内存紧时可能发生）以后没法重传，只能整页刷新。
   * ?keepcpu、?nostage、?nomerge、?demo 不放（几何指纹、自查、出片要读）
   */
  const releaseCpuCopies = () => {
    if (query.has('keepcpu') || query.has('nostage') || query.has('nomerge') || query.has('demo')) return;
    cpuReleased = true; // 从这里起显卡掉线就传不回去了，要刷新页面（见上面 webglcontextlost）
    // 杭州城还没生成（12-11 第 7 步）：主地形整块留着，地形法线底本、做旧墙底本、共用照片、太湖石的缓存也留着，城生成完再调一次放掉
    const partial = cityPending;
    if (!partial) {
    clearAgedCache(); // 做旧墙的底本画布（不再生成新景点，用不到了）
    clearSharedTextures(); setTextureUploadOnLoad(null);
    clearTaihuCache(); // 太湖石：后台线程算好的数组（就是石头几何体那份，不清的话放几何体也放不掉）
    untrackTerrainNormals(terrain.mesh.geometry); // 地形法线的底本：不再改地形了
    }
    const keepObj = new Set<THREE.Object3D>(), keepGeo = new Set<THREE.BufferGeometry>(), pickGeo = new Set<THREE.BufferGeometry>();
    // ?lite（2026-12-09 手机第 2 步 B 项）：能点的景点不整块留，只留打射线要用的顶点位置和三角形索引，法线、贴图坐标等放掉。
    // 双击落点和原来一模一样（三角形没变），JS 里这一块少掉一大半。电脑上照旧整块留
    if (LITE) { for (const o of pickList()) o.traverse((c) => { const g = (c as THREE.Mesh).geometry; if (g) pickGeo.add(g); }); }
    else for (const o of pickList()) o.traverse((c) => keepObj.add(c));
    keepObj.add(terrain.mesh);
    for (const g of [lingyin, liuzhuang]) { const pch = g?.children[0]; if (pch) keepObj.add(pch); }
    scene.traverse((o) => { if (o.name === '积云') o.traverse((c) => keepObj.add(c)); });
    for (const o of keepObj) { const g = (o as THREE.Mesh).geometry; if (g) keepGeo.add(g); }
    type Arr = THREE.TypedArray & { constructor: new (n: number) => THREE.TypedArray };
    let geoN = 0, geoMB = 0, geoLater = 0;
    const freeAttr = (a: THREE.BufferAttribute) => { const b = a.array.byteLength; a.array = new (a.array as Arr).constructor(0); return b; };
    const seen = new Set<THREE.BufferGeometry>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (o as THREE.InstancedMesh).isInstancedMesh || keepObj.has(o)) return;
      const g = m.geometry;
      if (!g || seen.has(g) || keepGeo.has(g)) return;
      seen.add(g);
      if (Object.keys(g.morphAttributes).length) return;
      const attrs = [...Object.values(g.attributes), ...(g.index ? [g.index] : [])] as THREE.BufferAttribute[];
      if (attrs.some((a) => (a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute || a.usage !== THREE.StaticDrawUsage)) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (!g.boundingBox) g.computeBoundingBox();
      const pickKeep = pickGeo.has(g) ? new Set<THREE.BufferAttribute | null>([g.getAttribute('position') as THREE.BufferAttribute, g.index]) : null;
      for (const a of attrs) {
        if (pickKeep?.has(a)) continue;
        if (upToDate(a)) geoMB += freeAttr(a);
        else { a.onUploadCallback = function (this: THREE.BufferAttribute) { freeAttr(this); }; geoLater++; }
      }
      geoN++;
    });
    // 主地形和灵隐、刘庄局部地面（2026-12-10 手机第 2 步 F 项）：整块留着是为了镜头不钻地、双击落点，只用得到位置和三角形索引。
    // 法线、颜色、混合权重只有生成时各景点改地形要读写，全部出齐以后没人再碰，传上显卡就放（主地形约 30 MB，刘庄约 10 MB）。
    // 还原法线的函数拿着一份法线底本（约 9 MB），也不再用了，一起放掉
    for (const g of keepGeo) {
      if (partial && g === terrain.mesh.geometry) continue;
      if (g !== terrain.mesh.geometry && ![lingyin, liuzhuang].some((p) => (p?.children[0] as THREE.Mesh | undefined)?.geometry === g)) continue;
      for (const [k, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
        if (k === 'position' || a.usage !== THREE.StaticDrawUsage || (a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) continue;
        if (upToDate(a)) geoMB += freeAttr(a);
        else { a.onUploadCallback = function (this: THREE.BufferAttribute) { freeAttr(this); }; geoLater++; }
      }
    }
    if (!partial) for (const p of [lingyin, liuzhuang]) if (p) delete p.userData.restoreNormals; // 城还没生成：城生成完还要再还原一次
    if (!partial) for (const k of ['__liuSeam', '__liuMismatch', '__liuT', '__lingyinContact', '__lingyinSeam']) delete (window as unknown as Record<string, unknown>)[k];
    // 画布：按画布分组，组里每张贴图都传上显卡了才放（还没传的每 2 秒再看一次）
    const groups = new Map<HTMLCanvasElement, Set<THREE.Texture>>();
    scene.traverse((o) => {
      for (const mat of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) {
        if (!mat) continue;
        for (const k in mat) { const t = (mat as unknown as Record<string, unknown>)[k] as THREE.Texture | undefined; if (t?.isTexture && t.image instanceof HTMLCanvasElement) { let st = groups.get(t.image); if (!st) groups.set(t.image, (st = new Set())); st.add(t); } }
      }
    });
    const uploaded = (t: THREE.Texture) => (renderer.properties.get(t) as { __version?: number }).__version === t.version;
    let cvN = 0, cvMB = 0;
    const sweep = () => { for (const [cv, ts] of groups) if ([...ts].every(uploaded)) { cvMB += cv.width * cv.height * 4; cv.width = cv.height = 1; groups.delete(cv); cvN++; } return groups.size; };
    sweep();
    const stat = () => ({ 几何个数: geoN, 几何MB: Math.round(geoMB / 1048576), 几何等传完: geoLater, 画布张数: cvN, 画布MB: Math.round(cvMB / 1048576), 画布等传完: groups.size });
    (window as unknown as { __cpuRelease: () => unknown }).__cpuRelease = stat;
    console.log('[省内存] 全部出齐后放掉 JS 那份', JSON.stringify(stat()));
    if (groups.size) { const iv = setInterval(() => { if (!sweep()) clearInterval(iv); }, 2000); }
  };
  if (stageCity) {
    // 杭州城后加载：先等西湖头两帧画出来，再分段生成；每段之间等一帧（浏览器先画一帧、处理拖动，再接着生成）
    const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    await nextFrame(); await nextFrame();
    // 用户在操作（按着拖、滚轮、键盘、标签飞行中，或刚停不到 0.8 秒）就先不补：补一个景点要占住浏览器 0.05–0.9 秒，补的时候画面不动（12-07 用户：“可以点标签，就是比较卡”）
    let pressing = false, lastInput = 0;
    const touch = () => { lastInput = performance.now(); };
    window.addEventListener('pointerdown', () => { pressing = true; touch(); }, true);
    window.addEventListener('pointerup', () => { pressing = false; touch(); }, true);
    // 被系统打断（侧滑返回、下拉通知栏、来电，电脑上按住开场照片拖）浏览器发的是“取消”不是“松手”，原来没认，以为手一直按着，后台一直不补景点（第三方 12-12 查出）
    window.addEventListener('pointercancel', () => { pressing = false; touch(); }, true);
    window.addEventListener('pointermove', () => { if (pressing) touch(); }, true);
    window.addEventListener('wheel', touch, { capture: true, passive: true });
    window.addEventListener('keydown', touch, true);
    const busy = () => pressing || nav.flying || performance.now() - lastInput < 800;
    const yieldBusy = async () => { await (quietBg() ? taskYield() : nextFrame()); while (busy()) await nextFrame(); }; // 杭州城分段之间也一样
    if (STREAM) { // ?stream：西湖其余景点和杭州城排成一队在后台补；点标签时那个景点插到最前面（小步 6）
      type Task = { name: string; run: () => Promise<void>; done: boolean };
      let jumping = false, cityWant: string | null = null, cityUrgent = false, cityItemsDone = 0, cityN = 8;
      // 2026-12-08 Part XI：杭州城里面的让帧点加密了（地形让位每 8 行、院落每条路），这里改成和 streamSlice 一样跟着设备快慢走：
      // 离上次让完帧算的时间还不到上次等那一帧花的时间，就先不停。原来每次都等一整帧，慢设备一帧 200 多毫秒，加密以后全部出齐从 66 秒拖到 150 多秒
      let cyWait = 0, cyEnd = 0;
      const cityYield = async () => {
        const t0 = performance.now();
        // 插队补城（点了城、镜头进了城）：连着算满 50 毫秒才让一帧（12-11 第 7 步：原来每段都让一帧，城的底子要切上千段，一段只有零点几毫秒，一秒只走 60 段，城要好几分钟才出来）
        if (jumping || cityUrgent ? t0 - cyEnd < 50 : t0 - cyEnd < Math.min(cyWait, SLICE_CAP) && !busy()) return;
        await (jumping || cityUrgent ? nextFrame() : yieldBusy()); // 插队补杭州城、或用户点了城里某处时不等用户停手
        cyEnd = performance.now(); cyWait = cyEnd - t0;
      };
      // 进度条按实际用时分（12-07 第二方：原来按处数平均，孤山路卡 4 秒、杭州城占三分之一时间却只占 2%；用户：到杭州城时 90%）：
      // 第一帧之前 0–20%，西湖其余按每处大约要多少毫秒分 20–90%，杭州城底子 90–95%，城里 8 处 95–100%，最后一处做完才到 100%
      const STREAM_MS: Record<string, number> = { '钱塘江': 320, '柳浪闻莺': 200, '郭庄': 300, '灵隐寺': 900, '刘庄': 900, '岳王庙': 400, '俞楼': 300, '韬光寺': 260, '孤山公园': 450, '张公祠·房子': 300, '抱朴道院': 240, '下天竺': 250, '中天竺': 250, '上天竺': 300, '昭庆寺': 150, '三生石': 150, '之江大学': 150, '龙井': 220, '孤山路': 2000, '花港观鱼、玉带桥、金沙堤': 200 };
      let wlDone = 0, wlTotal = 0;
      const msOf = (name: string) => STREAM_MS[name] ?? 80;
      const cityFrac = (f: number) => loadingFrac(0.9 + 0.1 * f); // 杭州城里的进度（0–1）→ 总进度 90–100%
      const CITY_TAB_ITEM: Record<string, string> = { '胡雪岩宅': '胡雪岩故居', '艮山门站': '铁路', '南星桥站': '铁路' }; // 城里标签名 → 城里那一处（同名的不用列）
      // 出齐以后才生成城（12-11 第 7 步）：加载提示已经拿掉了，用底下那行提示说一声，城生成完再收起
      const citySay = (t: string) => { if (document.getElementById('loading-msg')) return loadingMsg(t); toast.textContent = t; toast.style.opacity = '1'; clearTimeout(toastTimer); };
      // 城生成中新放进来的东西接影子、调天光（原来九处全做完才一起接，中间约 4 秒屋顶、路面没压天光、没影子，整片发白，12-16 录屏亮度 152 → 183）
      const cityLook = () => { setupShadows(); setupEnvScale(); idle.invalidate(); };
      const cityHooks: CityHooks = {
        want: () => cityWant,
        onBase: () => { cityFrac(0); citySay('正在生成 杭州城：城墙、河道、街巷、院落……'); },
        onAdded: () => {
          cityLook(); // 12-16 用户：城生成时“瞬间白一白，然后又变回去”——城的底子放进来就接影子、调天光，不等九处全做完。放在下面的判断前面：西湖没出齐就点城时简化的城可能还没放，原来会跳过（Codex 复查查出）
          if (!cityLite) return;
          const cl = cityLite; cityLite = null;
          for (const o of [cl, ...scene.children.filter((c) => c.name === '合并网格（简化的城）')]) { scene.remove(o); o.traverse((c) => (c as THREE.Mesh).geometry?.dispose()); }
        },
        onItem: (name, k, n) => { cityN = n; cityFrac(0.5 + 0.5 * (k - 1) / n); citySay(`正在生成 杭州城·${name}（城里 ${k} / ${n}）`); },
        onDone: (name) => { cityLook(); if (name === cityWant) { cityWant = null; cityUrgent = false; } cityItemsDone++; cityFrac(0.5 + 0.5 * cityItemsDone / cityN); },
      };
      const laterSorted = query.has('nearfirst') ? [...later.filter((t) => NEAR_FIRST.includes(t.name)), ...later.filter((t) => !NEAR_FIRST.includes(t.name))] : later; // 近处的之间保持原来的先后（暗中有依赖）
      const queue: Task[] = [...laterSorted.map((t) => ({ ...t, done: false })),
        { name: '杭州城', done: false, run: async () => {
          // 简化的城刷过的地面颜色先逐位还原（城生成时按原来的地面改），简化的城本身留着，等城的底子放进场景再拿掉（onAdded）：等的时候东岸不空
          if (cityGroundUndo) { restoreCityGround(terrain.mesh.geometry, cityGroundUndo); cityGroundUndo = null; }
          const late = !!(window as unknown as { __xihuAllDone?: boolean }).__xihuAllDone;
          if (late) citySay('正在生成 杭州城……');
          tmark('开始生成杭州城（西湖已能拖动）'); await buildCityStage(cityYield, cityHooks); tmark('杭州城');
          if (late) { // 出齐时已经把灵隐寺、刘庄局部地面四周的主地形法线还原过，城改地形时重算法线又冲掉了，再还原一次（和原来城在出齐前生成逐位相同）
            (lingyin?.userData.restoreNormals as (() => void) | undefined)?.();
            (liuzhuang?.userData.restoreNormals as (() => void) | undefined)?.();
          }
          // cityPending 和 __xihuCityDone 挪到 runOneBody：合并、传贴图都成功以后再改（12-13）
          if (late) { // 出齐以后才生成的：收尾在 runOne 里（合并、传贴图）做完以后，再放一遍 JS 那份（见 cityLateDone）
            cityLateDone = () => { perf.tag(scene); releaseCpuCopies(); citySay('杭州城生成好了'); toastTimer = window.setTimeout(() => (toast.style.opacity = '0'), 1800); };
          }
        } }].filter((t) => !LITE || !LITE_SKIP.has(t.name)); // ?lite：不生成的直接不排队
      let cityLite: THREE.Object3D | null = null, cityGroundUndo: CityGroundUndo | null = null, cityLateDone: (() => void) | null = null;
      const cityPart = (n: string) => (STREAM_TAB_TASK[n] ?? n) === '杭州城';
      if ((LITE || DEFER_CITY) && !query.has('nocitylite')) queue.push({ name: '简化的城', done: false, run: async () => { // ?lite：湖东岸放一层简化的城代替整座杭州城（12-10 Part V 7.6）。电脑上城没生成以前也放（12-11 第 7 步）
        if (!LITE && byName.get('杭州城')?.done) return; // 用户已经先去了城里

        const lakeRing = geo.lake.outer.reduce((a, r) => (r.length > a.length ? r : a), geo.lake.outer[0]) as [number, number][];
        const keep = landmarks.filter((l) => !liteSkipped(l.name) && !(DEFER_CITY && cityPart(l.name))); // 电脑上城里那几处也还没生成，和手机一样不避让
        // 按 200 米分格先挑出可能挨得上的景点（12-10 加载停顿：原来每个点和全部景点比，手机速度 0.2 秒）。判断式不变，顺序不变，结果一样
        const KG = 200, kGrid = new Map<string, typeof keep>();
        for (const l of keep) { const r = l.radius + 15; for (let gx = Math.floor((l.x - r) / KG); gx <= Math.floor((l.x + r) / KG); gx++) for (let gz = Math.floor((l.z - r) / KG); gz <= Math.floor((l.z + r) / KG); gz++) { const k = gx + ',' + gz; let a = kGrid.get(k); if (!a) kGrid.set(k, (a = [])); a.push(l); } }
        const nearKeep = (x: number, z: number) => kGrid.get(Math.floor(x / KG) + ',' + Math.floor(z / KG)) ?? [];
        const cl = createCityLite(cityData as unknown as CityData, { heightAt: terrain.heightAt, inLake: pip(lakeRing), avoid: (x, z) => nearKeep(x, z).some((l) => Math.hypot(x - l.x, z - l.z) < l.radius + 15) });
        await streamSlice();
        if (DEFER_CITY) cityGroundUndo = { k: [], s: [], c: [] };
        cl.userData.stat.地面格点 = paintCityGround(cityData as unknown as CityData, terrain.mesh.geometry, { inLake: pip(lakeRing), avoid: (x, z) => nearKeep(x, z).some((l) => Math.hypot(x - l.x, z - l.z) < l.radius), undo: cityGroundUndo ?? undefined });
        if (!LITE && byName.get('杭州城')?.done) { restoreCityGround(terrain.mesh.geometry, cityGroundUndo!); cityGroundUndo = null; return; } // 让帧的时候用户点进了城
        scene.add(cl); if (DEFER_CITY) cityLite = cl; console.log('[简化的城]', JSON.stringify(cl.userData.stat));
      } });
      const byName = new Map(queue.map((t) => [t.name, t] as const));
      wlTotal = queue.filter((t) => t.name !== '杭州城').reduce((a, t) => a + msOf(t.name), 0);
      const finish = (name: string) => {
        mergeNow(name); setupShadows(); setupEnvScale(); perf.tag(scene); navPick.splice(0, navPick.length, ...pickList());
        const bt = landmarks.find((l) => l.name === '碑亭'); if (bt) { bt.view.position.copy(pavPos).add(V(14, 4, 12)); bt.view.target.copy(pavPos).add(V(0, 2, 0)); } // 张公祠按自己的地面把碑亭往下挪过（pavPos），镜头按挪过的重算，同不分批时
      };
      // 新景点的贴图分几帧传上显卡（12-10 加载停顿：原来等它第一次被画时一口气传完，孤山公园、俞楼那一帧光传贴图 0.2 秒多，手机速度）。
      // 先照常做传之前的处理（preUpload：低档缩小画布），再一张张 initTexture，张和张之间看要不要让一帧。传的内容不变，只是提前、分开
      const upMatSeen = new WeakSet<THREE.Material>();
      const uploadNewTextures = async () => {
        preUpload();
        const list: THREE.Texture[] = [];
        scene.traverse((o) => {
          for (const mat of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) {
            if (!mat || upMatSeen.has(mat)) continue;
            upMatSeen.add(mat);
            for (const k in mat) {
              const tx = (mat as unknown as Record<string, unknown>)[k] as THREE.Texture | undefined;
              if (!tx?.isTexture || (tx as THREE.CubeTexture).isCubeTexture || (tx as unknown as { isRenderTargetTexture?: boolean }).isRenderTargetTexture || !tx.image || tx.version === 0) continue;
              if ((renderer.properties.get(tx) as { __version?: number }).__version === tx.version || list.includes(tx)) continue;
              list.push(tx);
            }
          }
        });
        for (const tx of list) { renderer.initTexture(tx); await streamSlice(); }
      };
      const runOne = async (t: Task): Promise<void> => {
        if (phoneFell) return HALT;
        if (t.done) return;
        t.done = true;
        // 出错以后能重试（GPT 12-13 反馈：原来一开始就标成做完，中途出错这一处就永远缺着，再点标签也不补）。
        // 出错时标回没做、拿掉这一处已经放进场景的东西，点它的标签会重新生成。地形上已经改过的没法退回，重做一遍是同样的改法
        try { await runOneBody(t); } catch (e) { t.done = false; throw e; }
      };
      const failOnce = new Set((query.get('failonce') ?? '').split(',').filter(Boolean)); // 测试用：?failonce=景点名 让这一处第一次生成完故意报错一次
      const runOneBody = async (t: Task): Promise<void> => {
        for (const d of STREAM_DEPS[t.name] ?? []) { const dt = byName.get(d); if (dt) await runOne(dt); }
        if (!LITE_LATE.has(t.name)) for (const n of LITE_LATE) { const dt = byName.get(n); if (dt) await runOne(dt); } // 手机：先出湖时挪后的几处先补完
        const k = queue.filter((q) => q.done).length; // 含正在做的这一处（12-07 用户：原来“还剩 n 处”到杭州城显示 0，像没在动）
        loadingMsg(jumping ? `正在生成 ${t.name}……` : `正在生成 ${t.name}（${k} / ${queue.length}）`);
        await streamSlice(); // 上一处的收尾和这一处的开头别挤在同一帧里（12-10 加载停顿）
        // 出错时拿掉这一处新加的东西：只记下现在的物体编号（three.js 每新建一个物体编号加一），出错时编号更大的整棵拿掉，多深都管得到。
        // 12-13 原来是把场景和下面每一组的东西各记一遍，树组里成千上万棵，每处都记，手机上费时间，而且管不到更深的（杭州城往吴山里加的）。用户：不卡、加载快最硬
        const idMark = new THREE.Object3D().id, sceneHad = new Set(scene.children);
        // 生成、合并网格、传贴图三步都包进来（12-13 Codex 复测：原来只包了生成，合并、传贴图出错时新放的东西不拿掉，重试会重复）
        try {
          await t.run();
          if (t.name === '简化的城') tmark('简化的城');
          finish(t.name);
          tmark(`合并网格（${t.name}）`);
          if (!query.has('noprestage')) { await uploadNewTextures(); tmark(`传贴图（${t.name}）`); }
          if (failOnce.delete(t.name)) throw new Error('测试：故意报错一次（?failonce）'); // 放在最后：三步都做完再报错，收尾也一起测到
        } catch (e) {
          const drop: THREE.Object3D[] = [];
          scene.traverse((o) => { if (o !== scene && o.parent && (o.id > idMark || (o.parent === scene && !sceneHad.has(o))) && (o.parent === scene || o.parent.id <= idMark)) drop.push(o); });
          for (const o of drop) o.removeFromParent();
          if (t.name === '杭州城') { cityPending = true; cityLateDone = null; } // 城没好：出齐时主地形、几个缓存照旧先不放，重试还要用
          console.error('[后台补景点] 生成出错，点标签会重试：', t.name);
          // 页面上也告诉用户（12-13 Codex 建议：原来只写在开发者控制台里，用户看不到）。只在出错时走到，不影响正常加载
          toast.textContent = `${t.name}没生成出来，请再点一次它的标签重试`; toast.style.opacity = '1';
          clearTimeout(toastTimer); toastTimer = window.setTimeout(() => (toast.style.opacity = '0'), 6000);
          throw e;
        }
        if (t.name !== '杭州城') { wlDone += msOf(t.name); loadingFrac(0.2 + 0.7 * wlDone / wlTotal); }
        // “杭州城生成好了”的记号等合并、传贴图都成功以后再立（12-13 Codex 复测：原来生成一结束就立，后面出错也说好了，测试工具会被骗过去）
        if (t.name === '杭州城') { cityPending = false; (window as unknown as { __xihuCityDone: boolean }).__xihuCityDone = true; }
        if (cityLateDone) { const f = cityLateDone; cityLateDone = null; f(); }
      };
      let chain: Promise<void> = Promise.resolve();
      const exclusive = (f: () => Promise<void>) => (chain = chain.then(f).catch((e) => console.error('[后台补景点]', e))); // 一次只补一个
      jumpTo = (name) => {
        const tn = STREAM_TAB_TASK[name] ?? name;
        if (tn === '杭州城' && name !== '杭州城') { cityWant = CITY_TAB_ITEM[name] ?? name; cityUrgent = true; } // 城里某处：城的底子好了先做它
        const t = byName.get(tn);
        if (!t || t.done) return;
        void exclusive(async () => { jumping = true; try { await runOne(t); } finally { jumping = false; } });
      };
      tmark('开始后台补景点'); bgPhase = true;
      if (!query.has('noxyt')) prefetchXiaoyoutianGround(); // 小有天园荒园地面先交给 Worker 算（12-14 v6）
      if (DEFER_CITY) { // 镜头靠近城也生成城，不只靠点标签（12-11 第三方：拖过去、双击飞过去的人看到的是一堆灰瓦方块）。
        // 按到城墙一圈的距离（城里算 0）：镜头离城 350 米以内、离地 400 米以下，或者镜头对着的那一点（拖动、双击飞行的目标）离城 200 米以内。
        // 城里五处、湖滨公园、铁路、钱王祠、柳浪闻莺、昭庆寺的机位会触发，张公祠（370 米）、断桥（480 米）和湖上别的机位不会
        const ring: [number, number][] = [];
        for (const w of (cityData as unknown as CityData).wall) for (const q of w.pts) { const l = ring[ring.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 0.5) ring.push([q[0], q[1]]); }
        const inRing = pip(ring);
        const distCity = (x: number, z: number) => {
          if (inRing(x, z)) return 0;
          let d = Infinity;
          for (let i = 0; i < ring.length; i++) { const [a, b] = ring[i], [c, e] = ring[(i + 1) % ring.length], L = (c - a) ** 2 + (e - b) ** 2 || 1e-9, u = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (e - b)) / L)); d = Math.min(d, Math.hypot(x - a - u * (c - a), z - b - u * (e - b))); }
          return d;
        };
        const iv = window.setInterval(() => {
          if (byName.get('杭州城')?.done) return clearInterval(iv);
          const p = camera.position, t = controls.target;
          if ((p.y < 400 && distCity(p.x, p.z) < 350) || distCity(t.x, t.z) < 200) { clearInterval(iv); jumpTo('杭州城'); }
        }, 500);
      }
      if (!query.has('noprestage')) setTextureUploadOnLoad((tx) => renderer.initTexture(tx)); // 照片加载完就传（12-10 加载停顿，scene/sharedTextures.ts）
      if (query.has('coreonly')) return; // 量内存用（12-09 手机第 1 步）：只要核心部分，不补别的景点
      for (const t of queue) {
        if (t.done) continue;
        if (DEFER_CITY && t.name === '杭州城') continue; // 等用户去了再生成（jumpTo）
        while (busy() || (SW_PAUSE && attract?.state() === 'swing')) await nextFrame();
        await exclusive(() => runOne(t));
        if (!swingNearOk && NEAR_FIRST.every((n) => !byName.get(n) || byName.get(n)!.done)) { swingNearOk = true; tmark('开场景点补完'); trySwing(); }
        await nextFrame();
      }
      await chain;
      (lingyin?.userData.restoreNormals as (() => void) | undefined)?.();
      (liuzhuang?.userData.restoreNormals as (() => void) | undefined)?.();
      if (LITE && query.has('coarse')) { // ?lite&coarse：0.5 米一格的局部地面隔行隔列抽掉，大多变成 1 米一格（12-10 Part V 8.5，scene/coarsenPatch.ts）。等用户看过对比图再定要不要默认打开
        let saved = 0, cnt = 0; const list: THREE.Mesh[] = [];
        scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && /局部地面（0\.5 米）$/.test(o.name)) list.push(o as THREE.Mesh); });
        for (const m of list) { const b = coarsenGridPatch(m, terrain.meta); if (b > 0) { saved += b; cnt++; } }
        console.log(`[局部地面变粗] ${cnt} / ${list.length} 块，省 ${Math.round(saved / 1048576)} MB`);
      }
      if (LITE && !query.has('nofar')) { // ?lite：远处的景点画简单版（12-10 Part VI 第 2 节第 2 项，scene/farProxy.ts）。?nofar 关掉
        // 先让贴图都到最终样子（12-10：远看版的颜色取贴图平均色，原来跟着照片加载完没有、画布缩没缩变，几何指纹每次不一样）：
        // 低档缩画布这一步先做完，照片等加载完（最多 10 秒）
        preUpload();
        for (let k = 0; k < 600 && pendingTextureLoads() > 0; k++) await nextFrame();
        const fp = await createFarProxies(scene, terrain.mesh.material as THREE.Material, (o) => !o.name || /^(Mesh|Group)$|简化的杭州城|积云|西湖$|天空|湖面/.test(o.name), streamSlice); // 让帧用 streamSlice（12-10：原来 setTimeout 不一定让得出一帧，而且每块都停）
        farProxies = fp; console.log('[远看版]', JSON.stringify(fp.stat)); tmark('远看版');
      }
      if (LITE && !query.has('nofartree')) { // ?lite：远处的树减量（12-10 Part VI 第 2 节第 3 项，scene/farTrees.ts）。?nofartree 关掉
        const ft = createFarTrees(scene, (m) => /简化的城|远看版/.test(m.name));
        farTrees = ft; console.log('[远处的树]', JSON.stringify(ft.stat)); tmark('远处的树');
      }
      tmark('后台补景点完');
    } else {
      loadingMsg('正在生成杭州城……', 0.6);
      tmark('开始生成杭州城（西湖已能拖动）');
      // 2026-12-08 Part XI：杭州城里面让帧点加密了，这里也跟着设备快慢走（同 streamSlice），不然每个点都等一整帧，加载拖几分钟
      let nsWait = 0, nsEnd = 0;
      await buildCityStage(async () => { const t0 = performance.now(); if (t0 - nsEnd < Math.min(nsWait, SLICE_CAP)) return; await nextFrame(); nsEnd = performance.now(); nsWait = nsEnd - t0; });
      (lingyin?.userData.restoreNormals as (() => void) | undefined)?.();
      (liuzhuang?.userData.restoreNormals as (() => void) | undefined)?.();
      tmark('杭州城');
      mergeNow('杭州城');
      tmark('合并网格（杭州城）');
      setupShadows();
      setupEnvScale();
    }
  }
  perf.tag(scene);
  releaseCpuCopies();
  (window as unknown as { __xihuReady: boolean; __xihuAllDone: boolean }).__xihuReady = true;
  if (!demo) stat('加载/全部出齐'); // 访问统计（12-17）
  (window as unknown as { __xihuAllDone: boolean }).__xihuAllDone = true; // 自动降档从这里起也看两帧间隔
  attract?.allDone(); // 出齐以后用户还没碰过：摆完接着一直慢慢转
  { const w = document.getElementById('loading-wait'); if (w) { w.classList.remove('on'); setTimeout(() => w.remove(), 800); } } // 12-16：开场视频放完到出齐中间那段的“加载中”，出齐就淡出
  loadingMsg(null);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

build();

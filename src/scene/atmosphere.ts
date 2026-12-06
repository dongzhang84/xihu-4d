import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export interface AtmosphereOptions {
  /** 太阳高度角（度） */
  elevation: number;
  /** 太阳方位角（度，北起顺时针） */
  azimuth: number;
  /** 大气浑浊度：越大越灰白，老照片里多是阴天或薄雾 */
  turbidity: number;
  rayleigh: number;
  /** 米氏散射系数：越大薄雾越重、天空越白 */
  mie: number;
  /** 云量 0–1 */
  clouds: number;
  /** 看得见的天空在色调映射前乘的系数：物理天空很亮，ACES 把高亮压成发白的浅蓝，乘小一点蓝才饱和（不影响环境光） */
  skyGain: number;
  /** 看得见的天空：'painted'（2026-12-05 sky-v2）画的蓝天 + 成团白云；'preetham' 原来的物理天空（?sky=old 对照）。环境光两种都用物理天空，地面光影不变 */
  style?: 'painted' | 'preetham';
  /** 物理天空上叠照片积云、去掉物理天空自己的着色器云（2026-12-05 晚：天色回第一版、白云保持现在的） */
  photoClouds?: boolean;
}

export interface Atmosphere {
  sky: THREE.Mesh;
  /** 指向太阳的单位向量（本地坐标） */
  sunDir: THREE.Vector3;
  /** 与地平线天色一致的雾色（输出色彩空间，直接赋给 fog.color） */
  fogColor: THREE.Color;
  update(time: number): void;
}

export const DEFAULT_ATMOSPHERE: AtmosphereOptions = {
  // 太阳位置实际由 sun.ts 按日期时刻算（默认 1915 年春天上午 10 点），这里只是占位
  elevation: 50,
  azimuth: 125,
  // 2026-12-01 用户：天空应该是蓝天白云和太阳，现在像阴天。原来按"江南薄雾天"取 10 / 3 / 0.05、无云，整片灰白。
  // 改成晴天：浑浊度、米氏散射调低，开云；看得见的天空乘 0.45 让蓝色饱和（不影响环境光）
  turbidity: 2,
  rayleigh: 1.5,
  mie: 0.003,
  clouds: 0.4,
  skyGain: 0.45,
};

/** 本地坐标：x 东、z 南。方位角北起顺时针 → 向量 */
export function sunVector(elevationDeg: number, azimuthDeg: number): THREE.Vector3 {
  const el = THREE.MathUtils.degToRad(elevationDeg);
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
}

function makeSky(o: AtmosphereOptions, sunDir: THREE.Vector3): Sky {
  const sky = new Sky();
  sky.scale.setScalar(50000);
  const u = (sky.material as THREE.ShaderMaterial).uniforms;
  u.turbidity.value = o.turbidity;
  u.rayleigh.value = o.rayleigh;
  u.mieCoefficient.value = o.mie;
  u.mieDirectionalG.value = 0.7;
  u.sunPosition.value.copy(sunDir);
  u.cloudCoverage.value = o.clouds;
  u.cloudDensity.value = 0.5;
  return sky;
}

/**
 * 物理天空（Preetham 模型，带云）。同时：
 * - 用天空生成环境贴图（scene.environment），给所有 PBR 材质提供天光；
 * - 读出地平线的天色作为雾色，远山和天空融在一起，不会出现一条边。
 */
/** 物理天空上照片云的亮度倍数（走色调映射；12-05 晚按画面调） */
export const CLOUD_HDR = Number(new URLSearchParams(location.search).get('cloudhdr') ?? 9);

export function createAtmosphere(renderer: THREE.WebGLRenderer, scene: THREE.Scene, o: AtmosphereOptions): Atmosphere {
  const sunDir = sunVector(o.elevation, o.azimuth);
  if (o.style === 'painted') return createPaintedAtmosphere(renderer, scene, o, sunDir);
  const sky = makeSky(o, sunDir);
  if (o.photoClouds) (sky.material as THREE.ShaderMaterial).uniforms.cloudCoverage.value = 0; // 看得见的天上不画着色器云（环境光那份不动，地面光影和第一版一样）
  scene.add(sky);

  // 环境光：天空 → PMREM
  // 环境贴图里不要太阳圆盘：圆盘亮得惊人，等于多了一个不投影的太阳，把真正的影子冲淡到看不见（2026-12-01 查出）
  const envScene = new THREE.Scene();
  const envSky = makeSky(o, sunDir);
  (envSky.material as THREE.ShaderMaterial).uniforms.showSunDisc.value = 0;
  envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0, 1, 30000).texture;
  // 天光：薄雾晴天，水平面上约为直射阳光的八成多（影子里约为阳光下的 0.45）。
  // 2026-12-01 从 0.11 提到 0.16：用户两次说背光面太黑（西泠桥、雷峰塔）
  // 2026-12-01 前是 0.24、直射 2.8：天光比阳光强 6 倍，影子被冲得看不见、画面发平偏蓝
  scene.environmentIntensity = 0.9; // 晴天的天空本身暗得多，天光强度相应提高，地面颜色和改天空前一致（泥土路 174/163/153） // 0.32 回到 0.22（用户：整个屏幕好亮） // 再 0.22 → 0.32（阳面背光面统一） // 2026-12-01 0.16 → 0.22，直射光 13 → 10.5：整体反差降一档，背光面不再发黑
  pmrem.dispose();

  // 雾色：把天空画到画布上，读地平线一圈的平均颜色
  const fogColor = sampleHorizon(renderer, envScene);

  // 看得见的天空：贴近地平线的一窄条过渡到雾色，和雾里的远处地面接上，不留白边
  const skyMat = sky.material as THREE.ShaderMaterial;
  skyMat.uniforms.uFogOut = { value: fogColor };
  skyMat.uniforms.uSkyGain = { value: o.skyGain };
  skyMat.fragmentShader = skyMat.fragmentShader
    .replace('void main() {', 'uniform vec3 uFogOut;\nuniform float uSkyGain;\nvoid main() {')
    .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= uSkyGain;\n\t#include <tonemapping_fragment>')
    .replace(
      '#include <colorspace_fragment>',
      '#include <colorspace_fragment>\n\tgl_FragColor.rgb = mix( gl_FragColor.rgb, uFogOut, smoothstep( 0.05, 0.0, direction.y ) );',
    );

  const cloudGroup = o.photoClouds ? cloudSprites(sunDir, { value: 1 }, { value: 1 }, CLOUD_HDR) : null;
  if (cloudGroup) scene.add(cloudGroup);
  return {
    sky,
    sunDir,
    fogColor,
    update(time: number) {
      (sky.material as THREE.ShaderMaterial).uniforms.time.value = time;
      if (cloudGroup) cloudGroup.rotation.y = time * 0.0004;
    },
  };
}

function sampleHorizon(renderer: THREE.WebGLRenderer, skyScene: THREE.Scene): THREE.Color {
  const gl = renderer.getContext();
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const cam = new THREE.PerspectiveCamera(60, size.x / size.y, 1, 40000);
  const px = new Uint8Array(4);
  const sum = [0, 0, 0];
  let n = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    // 取紧贴地平线的天色：远处的地面完全没入雾里时，要和这里的天接上
    cam.lookAt(Math.sin(a), 0.004, -Math.cos(a));
    renderer.render(skyScene, cam);
    for (const fy of [0.48, 0.5, 0.52]) {
      gl.readPixels(Math.floor(size.x / 2), Math.floor(size.y * fy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      sum[0] += px[0]; sum[1] += px[1]; sum[2] += px[2];
      n++;
    }
  }
  // three.js 在色调映射和 sRGB 转换之后才混雾，所以雾色要按输出值原样存进去
  return new THREE.Color().setRGB(sum[0] / n / 255, sum[1] / n / 255, sum[2] / n / 255, THREE.LinearSRGBColorSpace);
}

/** 天光（环境贴图）照旧用物理天空：地面、房子的明暗和颜色不变，只换看得见的天 */
function physicalEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene, o: AtmosphereOptions, sunDir: THREE.Vector3): void {
  const envScene = new THREE.Scene();
  const envSky = makeSky(o, sunDir);
  (envSky.material as THREE.ShaderMaterial).uniforms.showSunDisc.value = 0;
  envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0, 1, 30000).texture;
  scene.environmentIntensity = 0.9;
  pmrem.dispose();
}

/**
 * 画的天空（2026-12-05 用户：天边太白像有污染，云很假，应该是蓝天白云，太阳不变；选方案 2：蓝天、少量白云）：
 * - 头顶深蓝往下渐浅，到天边是浅蓝（不发白）；太阳圆盘和光晕照旧在原来的位置。
 * - 少量成团的积云：每朵是几团叠起来的软球、边缘用分形噪声啃出絮状，平底；朝太阳那面亮白、底下带一点蓝灰。云在天穹上慢慢飘。
 * - 雾：淡淡的蓝灰（远山有一点空气感，不发白），天边一窄条接雾色。
 * 颜色按线性算，toneMapped 关掉（天不经过 ACES，蓝不会被压成灰白）。
 */
function createPaintedAtmosphere(renderer: THREE.WebGLRenderer, scene: THREE.Scene, o: AtmosphereOptions, sunDir: THREE.Vector3): Atmosphere {
  physicalEnvironment(renderer, scene, o, sunDir);
  // 雾色：three 是在 sRGB 转换之前混雾的（实测：按输出值给 0.72/0.8/0.88，屏上出来是 221/231/241，发白），所以按 sRGB 颜色给、让 three 转成线性；天的着色器在转换之后混，另给一份 sRGB 值
  const HAZE = '#b4cbe2', fogColor = new THREE.Color(HAZE), hs = fogColor.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace), hazeOut = new THREE.Color().setRGB(hs.r, hs.g, hs.b, THREE.LinearSRGBColorSpace);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false,
    uniforms: {
      sunDir: { value: sunDir.clone() }, showSunDisc: { value: 1 }, time: { value: 0 },
      zenith: { value: new THREE.Color('#2f6cc0') }, mid: { value: new THREE.Color('#5d96d8') }, horizon: { value: new THREE.Color('#b3cfe8') },
      uFogOut: { value: hazeOut }, uExposure: { value: Math.max(0.05, renderer.toneMappingExposure) * 1.6 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize( position ); vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform vec3 sunDir; uniform float showSunDisc; uniform float time;
      uniform vec3 zenith; uniform vec3 mid; uniform vec3 horizon; uniform vec3 uFogOut; uniform float uExposure;
      varying vec3 vDir;
      float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
      float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      float fbm( vec2 p ) { float v = 0.0, a = 0.5; for ( int k = 0; k < 5; k++ ) { v += a * noise( p ); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
      // 积云密度（>0 是云）：大形状定哪里有云（阈值高 → 少量），中形状鼓出一团团，细节啃出絮边；用 1-|n| 的“鼓包”噪声做菜花顶
      float billow( vec2 p ) { float v = 0.0, a = 0.5; for ( int k = 0; k < 4; k++ ) { v += a * ( 1.0 - abs( noise( p ) * 2.0 - 1.0 ) ); p = mat2( 0.8, -0.6, 0.6, 0.8 ) * p * 2.1 + 5.3; a *= 0.5; } return v; }
      float cumulus( vec2 p, vec2 w ) {
        float big = fbm( p * 0.16 + w * 0.3 + 3.7 );
        float mid = billow( p * 0.55 + w );
        float det = fbm( p * 2.4 + w * 1.6 );
        return ( big - 0.67 ) * 1.8 + ( mid - 0.6 ) * 0.9 + ( det - 0.5 ) * 0.25; // 阈值高：晴天少量；鼓包噪声权重大：一团团鼓起
      }
      void main() {
        vec3 d = normalize( vDir );
        float h = max( d.y, 0.0 );
        // 天色：天边浅蓝 → 中间 → 头顶深蓝
        vec3 col = mix( horizon, mid, smoothstep( 0.0, 0.25, h ) );
        col = mix( col, zenith, smoothstep( 0.2, 0.9, h ) );
        // 太阳：光晕 + 圆盘（位置不变）
        float sd = max( dot( d, normalize( sunDir ) ), 0.0 );
        col += vec3( 1.0, 0.95, 0.85 ) * ( 0.25 * pow( sd, 12.0 ) + 0.5 * pow( sd, 200.0 ) );
        // 云不画在天空着色器里了：照片抠出来的积云贴片另放（cloudSprites，2026-12-05 用户：云一条条像飞机拉线，要正常的蓝天白云）
        if ( showSunDisc < 0.5 ) { // 画水面倒影时（water.ts 这时关掉太阳圆盘）：倒影图之后还要过一遍色调映射和曝光（0.42），天要先提亮，倒影里的天才和天上一样亮
          gl_FragColor = vec4( col / uExposure, 1.0 );
          return;
        }
        gl_FragColor = vec4( col, 1.0 );
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix( gl_FragColor.rgb, uFogOut, smoothstep( 0.04, 0.0, d.y ) ); // 天边一窄条接雾色（和雾里的远处地面接上）
      }`,
  });
  // showSunDisc = 0（画倒影时）也关掉光晕里的圆盘
  mat.fragmentShader = mat.fragmentShader.replace('0.5 * pow( sd, 200.0 )', '0.5 * showSunDisc * pow( sd, 200.0 )');
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  const cloudGroup = cloudSprites(sunDir, mat.uniforms.showSunDisc, mat.uniforms.uExposure);
  sky.scale.setScalar(25000); sky.frustumCulled = false; sky.renderOrder = -1; sky.name = '天空（画的）';
  scene.add(sky, cloudGroup);
  return { sky, sunDir, fogColor, update(t: number) { mat.uniforms.time.value = t; cloudGroup.rotation.y = t * 0.0004; } }; // 云慢慢绕着转（约 4 小时一圈）
}

/**
 * 积云贴片（2026-12-05）：公有领域照片（Wikimedia Commons “Cumulus mediocris 3.JPG”，PD）里抠出来的七朵积云，
 * 摆在大约 18 公里外的一圈天上，每张贴片朝着地图中心。少量（约一成多天空）：头顶附近两三朵大的，远处一圈小的，越近天边越小越扁、越淡（空气）。
 * 不受雾和色调映射影响（和画的天一样），地面挡得住它（depthTest）。水面倒影里也照得到。
 */
/** hdr：叠在物理天空上（12-05 晚）时，云和天一样走色调映射，亮度乘 hdr（物理天空是高动态范围的，不乘就比天灰、倒影里成黑团） */
function cloudSprites(sunDir: THREE.Vector3, reflFlag: { value: number }, exposure: { value: number }, hdr = 0): THREE.Group {
  const grp = new THREE.Group(); grp.name = '积云';
  const L = new THREE.TextureLoader(), base = import.meta.env.BASE_URL;
  const ASPECT = [1.687, 1.231, 2.0, 2.294, 1.048, 1.214, 2.286];
  const tex = ASPECT.map((_, i) => { const t = L.load(`${base}textures/clouds/cu${i}.png`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
  // [贴图, 方位角（度，北起顺时针）, 高度角（度）, 宽（度）, 左右翻]
  const sunAz = THREE.MathUtils.radToDeg(Math.atan2(sunDir.x, -sunDir.z));
  const C: [number, number, number, number, number][] = [
    [0, 160, 24, 30, 0], [2, 215, 17, 22, 1], [1, 95, 21, 15, 0], [3, 300, 15, 20, 1], /* 12-05 晚用户："这里有一朵大云，喧宾夺主，把它去掉"——去掉 [6, 40, 12, 18, 0] */
    [3, 250, 8, 11, 0], [2, 130, 7, 9, 1], [6, 185, 6, 10, 1], [1, 340, 9, 7, 1], [0, 70, 6, 9, 1],
    [4, 200, 30, 6, 0], [5, 120, 11, 3, 0], [4, 275, 5, 4, 1], [5, 20, 7, 3, 1], [3, 5, 5, 8, 0], [2, 235, 4, 7, 0],
  ];
  const R = 18000;
  C.forEach(([ti, az, el, wDeg, flip], k) => {
    const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
    const dir = new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a));
    const w = 2 * R * Math.tan(THREE.MathUtils.degToRad(wDeg) / 2), h = w / ASPECT[ti];
    const far = 1 - THREE.MathUtils.smoothstep(el, 4, 16); // 越近天边越淡、越扁、越蓝（空气）
    const m = new THREE.MeshBasicMaterial({ map: tex[ti], transparent: true, depthWrite: false, fog: false, toneMapped: hdr > 0, opacity: 0.97 - 0.15 * far,
      color: new THREE.Color().setRGB(1 - 0.06 * far, 1 - 0.03 * far, 1, THREE.SRGBColorSpace) });
    // 画水面倒影时（天的 showSunDisc 这时是 0）：同天一样按曝光提亮，倒影里的云才不发黑（倒影图之后还要过一遍色调映射）
    if (hdr > 0) m.color.multiplyScalar(hdr); else m.onBeforeCompile = (sh) => { sh.uniforms.uRefl = reflFlag; sh.uniforms.uExp = exposure; sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uRefl;\nuniform float uExp;\nvoid main() {').replace('#include <opaque_fragment>', '#include <opaque_fragment>\n\tif ( uRefl < 0.5 ) gl_FragColor.rgb /= uExp;'); };
    m.customProgramCacheKey = () => (hdr > 0 ? 'cloudSpriteHdr' : 'cloudSprite');
    // 背着太阳那边的云暗一点（照片里光从左上来；云在太阳对面时整朵压暗一点、翻成光从另一边）
    const toSun = Math.cos(THREE.MathUtils.degToRad(az - sunAz));
    m.color.multiplyScalar(0.9 + 0.1 * toSun);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h * (0.75 + 0.25 * (1 - far))), m);
    p.position.copy(dir.multiplyScalar(R)); p.lookAt(0, p.position.y, 0); // 竖着立、朝向地图中心
    if (flip) p.scale.x = -1;
    p.renderOrder = 1 + k * 0.001; p.frustumCulled = false; p.name = `积云${k}`; p.userData.noCastShadow = true; p.userData.noReceiveShadow = true; // 不投影（主场景统一开阴影时跳过）
    grp.add(p);
  });
  return grp;
}


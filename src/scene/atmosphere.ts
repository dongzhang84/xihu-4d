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
}

export interface Atmosphere {
  sky: Sky;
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
export function createAtmosphere(renderer: THREE.WebGLRenderer, scene: THREE.Scene, o: AtmosphereOptions): Atmosphere {
  const sunDir = sunVector(o.elevation, o.azimuth);
  const sky = makeSky(o, sunDir);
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

  return {
    sky,
    sunDir,
    fogColor,
    update(time: number) {
      (sky.material as THREE.ShaderMaterial).uniforms.time.value = time;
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

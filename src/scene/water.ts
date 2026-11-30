import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

export interface Water {
  mesh: Reflector;
  update(time: number): void;
}

/**
 * 湖面：实时镜面反射 + 用噪声扰动反射坐标做出细波纹，再按视角混合水色（菲涅耳）和距离雾。
 * 西湖水面平静，倒影要清楚，所以扰动很弱。
 */
export function createWater(opts: {
  width: number;
  depth: number;
  waterColor: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
}): Water {
  const geometry = new THREE.PlaneGeometry(opts.width, opts.depth);
  const shader = {
    name: 'LakeShader',
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uTime: { value: 0 },
      uWaterColor: { value: opts.waterColor },
      uFogColor: { value: opts.fogColor },
      uFogDensity: { value: opts.fogDensity },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform vec3 uWaterColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec4 vUv;
      varying vec3 vWorld;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      vec2 ripple(vec2 p) {
        float t = uTime * 0.4;
        float a = noise(p * 0.35 + vec2(t, 0.0)) + 0.5 * noise(p * 0.9 - vec2(0.0, t * 1.3));
        float b = noise(p * 0.35 + vec2(5.2, t)) + 0.5 * noise(p * 0.9 + vec2(t * 1.1, 3.7));
        return vec2(a, b) - 0.75;
      }

      void main() {
        float dist = length(cameraPosition - vWorld);
        // 近处波纹明显一点，远处趋于平静，避免远处闪烁
        float strength = 0.012 * clamp(60.0 / dist, 0.15, 1.0);
        vec2 d = ripple(vWorld.xz) * strength;
        vec4 uv = vUv;
        uv.xy += d * uv.w;
        vec3 refl = texture2DProj(tDiffuse, uv).rgb;

        vec3 view = normalize(cameraPosition - vWorld);
        float fresnel = 0.25 + 0.75 * pow(1.0 - max(view.y, 0.0), 4.0);
        vec3 col = mix(uWaterColor, refl, fresnel);

        float f = 1.0 - exp(-pow(uFogDensity * dist, 2.0));
        col = mix(col, uFogColor, f);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };

  const mesh = new Reflector(geometry, {
    shader,
    textureWidth: Math.min(window.innerWidth * window.devicePixelRatio, 2048),
    textureHeight: Math.min(window.innerHeight * window.devicePixelRatio, 2048),
    clipBias: 0.003,
  });
  mesh.rotation.x = -Math.PI / 2;

  const material = mesh.material as THREE.ShaderMaterial;
  return {
    mesh,
    update(time: number) {
      material.uniforms.uTime.value = time;
    },
  };
}

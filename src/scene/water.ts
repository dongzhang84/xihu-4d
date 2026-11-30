import * as THREE from 'three';
import { Water as ThreeWater } from 'three/addons/objects/Water.js';

export interface Water {
  mesh: ThreeWater;
  update(time: number): void;
}

/**
 * 湖面：three.js 的 Water（实时反射 + 法线贴图细浪 + 太阳高光 + 菲涅耳）。
 * 西湖是平静的内湖，不是海：浪要细、扰动要小，水色偏灰绿。
 */
export function createWater(opts: {
  width: number;
  depth: number;
  normals: THREE.Texture;
  sunDir: THREE.Vector3;
  waterColor: THREE.Color;
}): Water {
  opts.normals.wrapS = opts.normals.wrapT = THREE.RepeatWrapping;
  const mesh = new ThreeWater(new THREE.PlaneGeometry(opts.width, opts.depth), {
    textureWidth: 1024,
    textureHeight: 1024,
    waterNormals: opts.normals,
    sunDirection: opts.sunDir.clone().normalize(),
    sunColor: 0x8a8578, // 压低太阳高光，薄云天
    waterColor: opts.waterColor,
    distortionScale: 0.35,
    fog: true,
  });
  mesh.rotation.x = -Math.PI / 2;
  const mat = mesh.material as THREE.ShaderMaterial;
  // 原版法线扰动是按海面调的，西湖要平得多：把水平分量压到三分之一
  mat.fragmentShader = mat.fragmentShader.replace(
    'noise.xzy * vec3( 1.5, 1.0, 1.5 )',
    'noise.xzy * vec3( 0.45, 1.0, 0.45 )',
  );
  // 水色：反射里掺一点灰绿的水体本色，不要像海那样蓝
  mat.fragmentShader = mat.fragmentShader.replace(
    'vec3 outgoingLight = albedo;',
    'vec3 outgoingLight = mix( albedo, waterColor * 1.6, 0.35 );',
  );
  const u = mat.uniforms;
  u.size.value = 6; // 浪纹尺度：越大越细
  return {
    mesh,
    update(time: number) {
      u.time.value = time / 2;
    },
  };
}

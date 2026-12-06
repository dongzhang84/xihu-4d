import * as THREE from 'three';
import { createHuqingyu, HQ_ORIGIN, HQ_ROT } from './huqingyu';

/**
 * 胡庆余堂进主地图（2026-12-06 用户："在 3D main 上找到胡庆余堂的位置，打地基"）。
 * 位置照 OSM 轮廓（design/huqingyu.html 同一套局部坐标），城里随机院落、巷子让开整座（含东边大井巷）；
 * 河坊街由城里的街画（data/geo/city-1915.json 在这一段加了两个折点，贴着北封火墙外走），这里不铺。
 * 地面高：城里地面 G′ + 0.12（city.ts 城内地面），各进地坪按这个高取。
 */
/** 局部坐标（x 东、z 南，见 huqingyu.ts）里让开的范围：整座 x −97..0、z 0..44，加大井巷 x 0..5.8，四周留 1 米 */
const L = { x0: -98.5, x1: 7, z0: -0.8, z1: 45.5 };
const toLocal = (x: number, z: number): [number, number] => {
  const c = Math.cos(HQ_ROT), s = Math.sin(HQ_ROT), dx = x - HQ_ORIGIN[0], dz = z - HQ_ORIGIN[1];
  return [dx * c - dz * s, dx * s + dz * c];
};
export const inHuqingyu = (x: number, z: number) => { const [lx, lz] = toLocal(x, z); return lx >= L.x0 && lx <= L.x1 && lz >= L.z0 && lz <= L.z1; };
export function huqingyuReserve(): { box: [number, number, number, number]; at: (x: number, z: number) => boolean } {
  return { box: [HQ_ORIGIN[0] - 110, HQ_ORIGIN[0] + 15, HQ_ORIGIN[1] - 20, HQ_ORIGIN[1] + 60], at: inHuqingyu };
}
export function placeHuqingyu(groundAt: (x: number, z: number) => number, opt: { foundation?: boolean } = {}): THREE.Group {
  const site = createHuqingyu((x, z) => groundAt(x, z) + 0.12, undefined, { foundation: opt.foundation, cityStreet: true });
  site.name = opt.foundation ? '胡庆余堂（地基）' : site.name;
  return site;
}

// 本地坐标：以断桥为原点，单位米。x 向东，y 向上，z 向南。
// 经纬度一律用 WGS84（OpenStreetMap 等），国内地图的 GCJ-02 / BD-09 坐标要先转换。

/** 断桥原点的经纬度（WGS84）。[推测] 取自今天断桥的大致位置，以后用 OSM 校准。 */
export const ORIGIN = { lon: 120.1515, lat: 30.2588 };

const R = 6378137; // WGS84 长半轴

/** 经纬度 → 本地坐标（等距圆柱近似，几公里范围内误差可以忽略） */
export function lonLatToLocal(lon: number, lat: number): { x: number; z: number } {
  const rad = Math.PI / 180;
  const x = (lon - ORIGIN.lon) * rad * R * Math.cos(ORIGIN.lat * rad);
  const z = -(lat - ORIGIN.lat) * rad * R;
  return { x, z };
}

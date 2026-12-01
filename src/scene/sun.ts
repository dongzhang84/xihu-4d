/**
 * 太阳位置：按日期时刻算高度角和方位角（简化的天文算法，精度约 0.5°，够用）。
 * 时刻按东八区（1912 年起中国沿海用的中原标准时间；杭州地方平时比它快约 35 秒，忽略）。
 */
export const LAT = 30.2609;
export const LON = 120.147;

/** 默认：1915 年春天上午 10 点（用户决定，2026-12-01） */
export const DEFAULT_TIME = '1915-04-15T10:00';

export interface SunPosition {
  /** 高度角（度） */
  elevation: number;
  /** 方位角（度，北起顺时针） */
  azimuth: number;
}

/** t 形如 "1915-04-15T10:00"（东八区） */
export function parseLocalTime(t: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - 8, mi));
}

export function sunPosition(date: Date, lat = LAT, lon = LON): SunPosition {
  const rad = Math.PI / 180;
  const jd = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 86400000; // 距 J2000 的天数
  const g = (357.529 + 0.98560028 * jd) * rad; // 平近点角
  const q = 280.459 + 0.98564736 * jd; // 平黄经
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad; // 视黄经
  const e = (23.439 - 0.00000036 * jd) * rad; // 黄赤交角
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / rad;
  const gmst = (18.697374558 + 24.06570982441908 * jd) % 24;
  const ha = (gmst * 15 + lon - ra) * rad; // 时角
  const phi = lat * rad;
  const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { elevation: el / rad, azimuth: ((az / rad) % 360 + 360) % 360 };
}

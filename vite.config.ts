import { defineConfig } from 'vite';

// GitHub Pages 上的地址是 /xihu-4d/
export default defineConfig({
  base: '/xihu-4d/',
  // 每次构建一个版本号，拼在数据文件地址后面：terrain.bin 等文件名不变，GitHub Pages 让浏览器缓存 10 分钟，
  // 改了地形后会出现“程序是新的、地形是旧的”（2026-12-01 用户看到的就是这样）
  define: { __DATA_VERSION__: JSON.stringify(Date.now().toString(36)) },
});

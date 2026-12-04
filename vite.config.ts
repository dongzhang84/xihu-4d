import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// GitHub Pages 上的地址是 /xihu-4d/
export default defineConfig({
  base: '/xihu-4d/',
  // 每次构建一个版本号，拼在数据文件地址后面：terrain.bin 等文件名不变，GitHub Pages 让浏览器缓存 10 分钟，
  // 改了地形后会出现“程序是新的、地形是旧的”（2026-12-01 用户看到的就是这样）
  define: { __DATA_VERSION__: JSON.stringify(Date.now().toString(36)) },
  // 多页面：主场景 index.html；院落样板展示页 showcase.html（2026-12-02，构件库"杭州城院落"）
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        showcase: fileURLToPath(new URL('./showcase.html', import.meta.url)),
        quyuan: fileURLToPath(new URL('./design/quyuan.html', import.meta.url)), // 曲院风荷设计稿（2026-12-03，待审）
        jingci: fileURLToPath(new URL('./design/jingci.html', import.meta.url)), // 净慈寺设计稿（2026-12-03，待审）
        baiyunan: fileURLToPath(new URL('./design/baiyunan.html', import.meta.url)), // 白云庵设计稿（2026-12-03，待审）
        pailou: fileURLToPath(new URL('./design/pailou.html', import.meta.url)), // 石牌坊样板（柳浪闻莺功德坊，2026-12-03 挪进 design/）
      },
    },
  },
});

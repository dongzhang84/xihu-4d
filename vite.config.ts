import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { cityPlanKey } from './tools/city-plan-key.mjs';

// 网站在 xihu4d.com 根目录（2026-12-16 用户接上自己的域名；原来 GitHub Pages 上的地址是 /xihu-4d/，现在 github.io 会跳到新域名）
export default defineConfig({
  base: '/',
  // 每次构建一个版本号，拼在数据文件地址后面：terrain.bin 等文件名不变，GitHub Pages 让浏览器缓存 10 分钟，
  // 改了地形后会出现“程序是新的、地形是旧的”（2026-12-01 用户看到的就是这样）
  // 杭州城布局记录的代码和数据指纹（2026-12-08，tools/city-plan-key.mjs）：和 public/data/city-plan.json 里记的不一样，程序就不用记录、现算
  define: { __DATA_VERSION__: JSON.stringify(Date.now().toString(36)), __CITY_PLAN_KEY__: JSON.stringify(cityPlanKey(fileURLToPath(new URL('.', import.meta.url)))) },
  // 多页面：主场景 index.html；杭州城房子样板 design/houses.html（2026-12-02 建在根目录 showcase.html，12-03 挪进 design/，构件库"杭州城院落"）
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        houses: fileURLToPath(new URL('./design/houses.html', import.meta.url)), // 杭州城房子样板（原 showcase.html，2026-12-03 挪进 design/）
        quyuan: fileURLToPath(new URL('./design/quyuan.html', import.meta.url)), // 曲院风荷设计稿（2026-12-03，待审）
        jingci: fileURLToPath(new URL('./design/jingci.html', import.meta.url)), // 净慈寺设计稿（2026-12-03，待审）
        baiyunan: fileURLToPath(new URL('./design/baiyunan.html', import.meta.url)), // 白云庵设计稿（2026-12-03，待审）
        qianwangci: fileURLToPath(new URL('./design/qianwangci.html', import.meta.url)), // 钱王祠设计稿（2026-12-03，待审，按 1928 年图）
        trees: fileURLToPath(new URL('./design/trees.html', import.meta.url)), // 山上五种树样板（2026-12-03，待审，还没换进主场景）
        hills: fileURLToPath(new URL('./design/hills.html', import.meta.url)), // 山上种树效果图（2026-12-04，待审：均匀撒 / 成团种）
        baoshi: fileURLToPath(new URL('./design/baoshi.html', import.meta.url)), // 宝石山上的树（2026-12-04，效果图，待审）
        baopu: fileURLToPath(new URL('./design/baopu.html', import.meta.url)), // 抱朴道院设计稿（2026-12-05，待审）
        shangtianzhu: fileURLToPath(new URL('./design/shangtianzhu.html', import.meta.url)), // 上天竺法喜寺设计稿（2026-12-05，待审）
        zhongtianzhu: fileURLToPath(new URL('./design/zhongtianzhu.html', import.meta.url)), // 中天竺法净寺设计稿（2026-12-05，待审）
        xiatianzhu: fileURLToPath(new URL('./design/xiatianzhu.html', import.meta.url)), // 下天竺法镜寺设计稿（2026-12-05，待审）
        guyun: fileURLToPath(new URL('./design/guyun.html', import.meta.url)), // 孤云草舍（新新饭店西楼）设计稿（2026-12-05，待审）
        baoqing: fileURLToPath(new URL('./design/baoqing.html', import.meta.url)), // 抱青别墅设计稿（2026-12-04，待审）
        jianpao: fileURLToPath(new URL('./design/jianpao.html', import.meta.url)), // 坚匏别墅设计稿（2026-12-04，待审）
        fanghe: fileURLToPath(new URL('./design/fanghe.html', import.meta.url)), // 放鹤亭、林和靖墓设计稿（2026-12-04，待审）
        huxin: fileURLToPath(new URL('./design/huxin.html', import.meta.url)), // 湖心亭、阮公墩设计稿（2026-12-03，待审）
        jiangzhuang: fileURLToPath(new URL('./design/jiangzhuang.html', import.meta.url)), // 蒋庄（小万柳堂）设计稿（2026-12-04，待审）
        yuewang: fileURLToPath(new URL('./design/yuewang.html', import.meta.url)), // 岳王庙设计稿（2026-12-04，第 1 步地基，待审）
        guozhuang: fileURLToPath(new URL('./design/guozhuang.html', import.meta.url)), // 郭庄设计稿（2026-12-04，v1 待审）
        xiling: fileURLToPath(new URL('./design/xiling.html', import.meta.url)), // 西泠印社早期四座设计稿（2026-12-04，v1 待审）
        yuqian: fileURLToPath(new URL('./design/yuqian.html', import.meta.url)), // 于谦墓设计稿（2026-12-04，照 1908–1910 老照片）
        taoguang: fileURLToPath(new URL('./design/taoguang.html', import.meta.url)), // 韬光寺设计稿（2026-12-04，照 1908–1910 老照片）
        beigaofeng: fileURLToPath(new URL('./design/beigaofeng.html', import.meta.url)), // 北高峰顶华光庙、残塔设计稿（2026-12-05，设计稿 3 审过）
        wushan: fileURLToPath(new URL('./design/wushan.html', import.meta.url)), // 吴山山上民居设计稿（2026-12-05，设计稿 1 待审）
        huqingyu: fileURLToPath(new URL('./design/huqingyu.html', import.meta.url)), // 胡庆余堂设计稿（2026-12-05，设计稿 1 待审）
        gulou: fileURLToPath(new URL('./design/gulou.html', import.meta.url)), // 鼓楼设计稿（2026-12-06，设计稿 1 待审）
        huxueyan: fileURLToPath(new URL('./design/huxueyan.html', import.meta.url)), // 胡雪岩故居设计稿（2026-12-05，设计稿 1 待审）
        zhanggongci: fileURLToPath(new URL('./design/zhanggongci.html', import.meta.url)), // 张公祠（今望湖楼址）设计稿（2026-12-05，设计稿 1 待审）
        baochu: fileURLToPath(new URL('./design/baochu.html', import.meta.url)), // 保俶塔边的楼和亭设计稿（2026-12-04，v1 待审，不进主场景）
        yulou: fileURLToPath(new URL('./design/yulou.html', import.meta.url)), // 俞楼（今俞曲园纪念馆）设计稿（2026-12-04，v1，已进主地图）
        gushanpark: fileURLToPath(new URL('./design/gushanpark.html', import.meta.url)), // 孤山公园和日月光華牌坊设计稿（2026-12-04，v1，已进主地图）
        gushanroad: fileURLToPath(new URL('./design/gushanroad.html', import.meta.url)), // 孤山路设计稿（2026-12-04，v4，已进主地图）
        fengxiaoqing: fileURLToPath(new URL('./design/fengxiaoqing.html', import.meta.url)), // 冯小青墓设计稿（2026-12-04，v1，已进主地图）
        sanshengshi: fileURLToPath(new URL('./design/sanshengshi.html', import.meta.url)), // 三生石设计稿（2026-12-05，v1 待审，不进主场景）
        hubinpark: fileURLToPath(new URL('./design/hubinpark.html', import.meta.url)), // 湖滨公园设计稿（2026-12-05，v1 待审，不进主场景）
        shophouse: fileURLToPath(new URL('./design/shophouse.html', import.meta.url)), // 新市场木店屋样板（2026-12-05）
        xizhaosi: fileURLToPath(new URL('./design/xizhaosi.html', import.meta.url)), // 雷峰夕照寺设计稿（2026-12-06，设计稿 1 待审）
        xiaoyoutian: fileURLToPath(new URL('./design/xiaoyoutian.html', import.meta.url)), // 小有天园设计稿（2026-12-14，设计稿 1 待审，1915 残园）
        jiaoshi: fileURLToPath(new URL('./design/jiaoshi.html', import.meta.url)), // 蕉石鸣琴设计稿（2026-12-14，1915 荒坡）
        wulinmen: fileURLToPath(new URL('./design/wulinmen.html', import.meta.url)), // 武林门设计稿（2026-12-14，1915 城楼）
        huansha: fileURLToPath(new URL('./design/huansha.html', import.meta.url)), // 浣纱河 60 米样板（2026-12-14，代码在 design/huansha/）
        zhijiang: fileURLToPath(new URL('./design/zhijiang.html', import.meta.url)), // 之江大学设计稿（2026-12-05，设计稿 1 待审）
        railway: fileURLToPath(new URL('./design/railway.html', import.meta.url)), // 铁路设计稿 1（2026-12-06）
        chengzhan: fileURLToPath(new URL('./design/chengzhan.html', import.meta.url)), // 城站设计稿（2026-12-06，设计稿 1 待审）
        longjing: fileURLToPath(new URL('./design/longjing.html', import.meta.url)), // 龙井设计稿（2026-12-05，v1 待审，不进主场景；寺不建）
        zhaoqing: fileURLToPath(new URL('./design/zhaoqing.html', import.meta.url)), // 昭庆寺设计稿（2026-12-05，v1 待审，不进主场景）
        wenlange: fileURLToPath(new URL('./design/wenlange.html', import.meta.url)), // 文澜阁设计稿（2026-12-04，已进主地图）
        zjlib: fileURLToPath(new URL('./design/zjlib.html', import.meta.url)), // 浙江图书馆孤山馆舍设计稿（2026-12-05，v1 待审，不进主场景）
        liuzhuang: fileURLToPath(new URL('./design/liuzhuang.html', import.meta.url)), // 刘庄（水竹居）设计稿（2026-12-04，待审）
        lingyin: fileURLToPath(new URL('./design/lingyin.html', import.meta.url)), // 灵隐寺设计稿（2026-12-04，先地基后建筑，待审）
        liuhe: fileURLToPath(new URL('./design/liuhe.html', import.meta.url)), // 六和塔样板（2026-12-03，待审，还没进主场景）
        pailou: fileURLToPath(new URL('./design/pailou.html', import.meta.url)), // 石牌坊样板（柳浪闻莺功德坊，2026-12-03 挪进 design/）
      },
    },
  },
});

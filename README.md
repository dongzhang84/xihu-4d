# xihu-4d：杭州西湖 4D 模型

**在线看：https://dongzhang84.github.io/xihu-4d/**

West Lake in Hangzhou as a 4D model: 3D space plus time. v1 rebuilds the 1910s Broken Bridge and Bai Causeway in the browser, every detail sourced from old photographs and archives.

做一个能在浏览器里打开的杭州西湖 4D 模型：三维空间加上时间。长远目标是能在不同年代的西湖之间切换（南宋、晚明、清末民初、今天）。

**v1 只做一个年代：1910 年代的断桥和白堤一带。** 可以自由漫游，以后还要能和当年的老照片叠在一起对照。

## 现在有什么

- **断桥**：驼峰形单孔石拱桥，20 级石阶、条石侧墙、拱石、藤蔓、桥顶桥门残基；东桥脚旁的御碑亭。
- **白堤**：外侧草地、中间泥路、正中一条条石石径；两侧草坡，水边零散乱石；两排树、杂草；东接北山路，西接孤山。
- **锦带桥**：低驼峰、宽踏步、圆形压边石。
- **西泠桥**：平滑弧形桥面、栏板望柱、“西泠橋”石匾；桥头的苏小小墓（慕才亭）。
- **苏堤**（第一版）：1915 年的窄土堤，六座单孔高拱桥（映波、锁澜、望山、压堤、东浦、跨虹），两侧各种树混种（垂柳、杨树、宽冠树），压堤桥南的“苏堤春晓”碑亭。
- **平湖秋月**（第一版）：孤山东南角临水石台上的二层重檐御书楼（翼角高翘）、回纹矮栏、白墙围院的御碑亭、平台尖的柳树。
- **两座塔**：宝石山顶的旧保俶塔（1933 年重修前：六面七层、铁刹、塔上长树）；夕照山顶的雷峰塔残塔芯（1924 年倒塌前：八角五层、赤红砖、塔脚被掏空）。
- **周边**：湖面（湖岸按 1937 年地图改回）、孤山、周边群山；太阳按时刻算，物理天空、阴影、写实水面。

**操作**：点上方的景点标签直接过去（全景、断桥、白堤、锦带桥、平湖秋月、西泠桥、苏堤、雷峰塔、保俶塔）；右上角指北针随视角转，点一下转到朝北看。拖动旋转，滚轮缩放，右键平移；双击景点飞过去，双击天空回全景。

默认时刻是 1915 年 4 月 15 日上午 10 点，太阳按天文公式算（高 55°、东南偏东），影子朝西北。

参数：`?demo` 播放演示片（约 77 秒，断桥 → 白堤（行人视角）→ 锦带桥 → 平湖秋月 → 苏堤 → 雷峰塔 → 保俶塔）；`?go=平湖秋月` 打开就到这个景点；`?t=1915-04-15T10:00` 改日期时刻（东八区）；`?cam=x,y,z,tx,ty,tz` 指定机位和目标点（本地坐标，米）；`?sun=高度角,方位角` 直接指定太阳位置（调试）。

## 怎么做的

- **考据先行**：每个要素都有考据笔记，依据哪几张老照片、哪些文献，不确定的标 [推测]。尺寸多数还是推测，计划用照片对齐来校准。
- **数据驱动**：要素参数在 `data/features/*.json`（带年代和依据），由参数化生成器（`src/generators/`）生成模型。改一座桥的拱高只改一个数字。
- **底图**：湖面轮廓来自 OpenStreetMap，地形来自 Copernicus GLO-30 高程，按 ESA WorldCover 扣掉城区房屋高度（`tools/build_geo.py` 处理）。下一步按 `docs/proposal-basemap.md` 把湖岸改回 1910 年代（按 1937 年实测地图去掉西湖西进等后来的变化）。
- **技术**：TypeScript、Vite、three.js，GitHub Pages 自动部署。代码由 AI 写，考据和“像不像”由人把关。

## 文档

| 文件 | 内容 |
|---|---|
| [`docs/README.md`](docs/README.md) | 文档索引：每份提案做什么、什么时候加的 |
| [`docs/proposal-v1.md`](docs/proposal-v1.md) | v1 总提案、里程碑、进展表 |
| [`docs/proposal-basemap.md`](docs/proposal-basemap.md) | 底图提案：1910 年代的湖形和山形 |
| [`docs/devlog.md`](docs/devlog.md) | 开发日志：每一步做了什么、为什么、踩过的坑 |
| [`docs/research/`](docs/research/) | 考据笔记：断桥、白堤、锦带桥、西泠桥、苏小小墓、保俶塔、雷峰塔、苏堤、平湖秋月 |

## 怎么建新景点（用 Claude Code）

流程和规矩见 [`docs/proposal-scaleup.md`](docs/proposal-scaleup.md)（第 11 节是使用方法），项目规矩见 [`CLAUDE.md`](CLAUDE.md)。

1. **在项目目录里启动 Claude Code**（项目的 `CLAUDE.md` 规矩和 `/new-landmark` 命令只在这个目录下才会加载）：

   ```sh
   cd ~/Projects/xihu-4d && claude
   ```

   一批景点开一个新会话，不在一个会话里从头做到尾。

2. **新建或重做一个景点**：在会话里输入

   ```
   /new-landmark 三潭印月
   ```

   Claude 按六步走：景点卡 → 补构件 → 拼装 → 自查 → 对照审阅 → 收尾。**它会在三处停下来等你审：**
   - **景点卡**（`docs/research/景点名.md` 最前面）：位置、老照片、由哪几栋建筑组成、每样用库里哪种构件、拿不准的地方；
   - **新构件样板**（只在库里缺构件时）：构件单独摆出来的四面、斜上方、檐下截图；
   - **对照图**（`checks/景点名/对照_*.jpg`）：老照片和同角度模型左右并排。你一次把意见给完。

   你提意见后，Claude 先复述理解，你确认了它才改。

3. **自查命令**（Claude 在第 ④ 步自己跑，你也可以随时跑；先 `npm run build && npx vite preview --port 4179`）：

   ```sh
   node tools/check.mjs 平湖秋月                 # 固定机位截图 + 屋顶颜色 → checks/平湖秋月/report.md、总览.jpg
   node tools/check.mjs --global                 # 全局亮度参照点，和 tools/check-baseline.json 比
   node tools/check.mjs --global --update-baseline   # 改灯光并认可后，更新基准
   python3.12 tools/compare.py --photo 老照片 --shot 截图 --out 对照.jpg   # 单独出一张对照图
   ```

   截图在 `checks/`（不进 git）。加 `--gpu` 用本机显卡，快很多（会开一个 Chrome 窗口）。

4. **改全局参数**（灯光、天空、雾、地形规则）：单独提出来，改完跑 `node tools/check.mjs --global`，并截主要景点前后对比。

## 本地运行

```sh
npm install
npm run dev
```

演示片出片（需要 Chrome 和 ffmpeg；先 `npm run build && npx vite preview --port 4179`）：

```sh
node videos/code/render_demo.mjs --gpu          # 用本机显卡，输出 videos/xihu-demo.mp4
node videos/code/render_demo.mjs --stills 6,36  # 只出几张静帧检查构图
```

重新生成地形和湖面数据（需要网络下载高程瓦片）：

```sh
python3 tools/build_geo.py
```

## 资料和授权

- 地图数据 © OpenStreetMap contributors（ODbL）。
- 地形：Copernicus DEM GLO-30，© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved。
- 土地覆盖：© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium（CC BY 4.0）。
- 贴图来自 Poly Haven（CC0），清单见 `public/textures/README.md`。
- 老照片：考据用的照片（三百多张）放在本地 `pictures/`，**不进 repo**，来源和授权逐张登记在 `pictures/index.csv`。其中部分照片有版权，只作建模参考。
- 本项目代码和数据的开源许可证还没定。

# 设计稿

新景点先在这里做成单独的设计稿页面给用户审，审过才放进主场景（`index.html`）。每个设计稿一个页面，审阅截图按景点放在子文件夹里，每一轮的图都留着。

- 本地：`npm run dev` 以后打开 `http://localhost:5173/xihu-4d/design/<页面>.html`
- 线上：`https://dongzhang84.github.io/xihu-4d/design/<页面>.html`（合进 main 以后）
- 页面脚本在 `src/design/`；构造函数在 `src/landmarks/`，主场景和设计稿用的是同一个，参数在 `data/features/`

每个景点只在这里放**最新一版**的图，**最多三张**：最新一版图多的挑最有代表性的三张，其余写成链接；最新一轮只改了局部的，三张里要有一张全貌图。旧版本只留文字（表格里的链接仍能点开旧图）。

## 目录

| 设计稿 | 页面 | 状态 | 修改记录 | 调研 |
|---|---|---|---|---|
| 净慈寺（南屏晚钟） | [jingci.html](jingci.html) | 已入库（2026-12-03，v3） | [净慈寺_修改记录](../docs/research/净慈寺_修改记录.md) | [净慈寺](../docs/调研/净慈寺.md) |
| 曲院风荷（1915） | [quyuan.html](quyuan.html) | 已入库（2026-12-03，v1） | [曲院风荷_修改记录](../docs/research/曲院风荷_修改记录.md) | [曲院风荷](../docs/调研/曲院风荷.md) |
| 白云庵（漪园，1915） | [baiyunan.html](baiyunan.html) | 已入库（2026-12-03，v1） | [白云庵_修改记录](../docs/research/白云庵_修改记录.md) | [白云庵](../docs/调研/白云庵.md) |
| 钱王祠（表忠观，约 1915） | [qianwangci.html](qianwangci.html) | 已入库（2026-12-03，v1） | [钱王祠_修改记录](../docs/research/钱王祠_修改记录.md) | [钱王祠](../docs/research/钱王祠.md) |
| 岳王庙和岳飞墓（约 1915） | [yuewang.html](yuewang.html) | 已入库（2026-12-04，v2） | [岳王庙_修改记录](../docs/research/岳王庙_修改记录.md) | [岳王庙](../docs/research/岳王庙.md) |
| 郭庄（1915 年叫宋庄、端友别墅） | [guozhuang.html](guozhuang.html) | 已入库（2026-12-04，v2） | [郭庄_修改记录](../docs/research/郭庄_修改记录.md) | [郭庄](../docs/research/郭庄.md) |
| 俞楼（今俞曲园纪念馆，约 1915） | [yulou.html](yulou.html) | 已入库（2026-12-04，v2） | [俞楼_修改记录](../docs/research/俞楼_修改记录.md) | [俞楼](../docs/research/俞楼.md) |
| 孤山公园和“日月光華”牌坊（约 1915） | [gushanpark.html](gushanpark.html) | v1 已审，已进主地图（2026-12-04） | — | [孤山公园](../docs/research/孤山公园.md) |
| 孤山路（环孤山一圈，约 1915） | [gushanroad.html](gushanroad.html) | v4 已审，已进主地图（2026-12-04） | — | [孤山路](../docs/research/孤山路.md) |
| 山上的树（五种） | [trees.html](trees.html) | 审过（2026-12-03，样板 2），还没换进主场景 | — | [山上的树](../docs/research/山上的树.md) |
| 山上种树效果图（现在 / 照老照片） | [hills.html](hills.html) | 效果图 2 待审（2026-12-04），不进主场景 | — | [山上的树](../docs/research/山上的树.md) |
| 宝石山上的树 | [baoshi.html](baoshi.html) | 已入库（2026-12-04，着色为主 C） | — | [山上的树](../docs/research/山上的树.md) |
| 柳浪闻莺功德坊（石牌坊样板） | [pailou.html](pailou.html) | 已入库（2026-12-03，柳浪闻莺 v2 待审） | [柳浪闻莺_修改记录](../docs/research/柳浪闻莺_修改记录.md) | [景点卡](../docs/research/柳浪闻莺.md) |
| 杭城房屋（杭州城里的十种房子） | [houses.html](houses.html) | 已入库（全城约 21,800 个院落在用，杭州城 v5 起） | [造城记](../docs/造城记.md) | [杭州民居类型卡](../docs/调研/杭州民居类型卡.md) |
| 杭州城（C 类背景：城墙、河道、街巷、南山路、湖岸） | 直接做在主场景里，没有单独页面（房子见上一行） | 已入库（v25） | [造城记](../docs/造城记.md) | [杭州城](../docs/调研/杭州城.md) |
| 钱塘江（杭州段） | 直接做在主场景里，没有单独页面 | 已入库（v1，2026-12-03，待审） | — | [景点卡](../docs/research/钱塘江.md) |
| 六和塔（1915） | [liuhe.html](liuhe.html) | 已入库（v1，2026-12-03，待审） | — | [景点卡](../docs/research/六和塔.md) |
| 湖心亭、阮公墩（1915） | [huxin.html](huxin.html) | 已入库（v1，2026-12-03，待审） | — | [景点卡](../docs/research/湖心亭.md) |
| 南屏晚钟碑亭（雷峰塔四周） | 直接做在主场景里，没有单独页面 | 已入库（雷峰塔 v9） | [雷峰塔_修改记录](../docs/research/雷峰塔_修改记录.md) | [雷峰塔](../docs/调研/雷峰塔.md) |
| 蒋庄（1915 年叫小万柳堂） | [jiangzhuang.html](jiangzhuang.html) | 已进主场景（2026-12-04，v2） | — | [景点卡](../docs/research/蒋庄.md) |
| 灵隐寺（约 1915） | [lingyin.html](lingyin.html) | 已进主场景（2026-12-04 合入 main，v1） | — | [景点卡](../docs/research/灵隐寺.md) |
| 刘庄（水竹居，1915） | [liuzhuang.html](liuzhuang.html) | 已进主场景（2026-12-04 合入 main，v1） | — | [景点卡](../docs/research/刘庄.md) |
| 保俶塔边的楼和亭（约 1915） | [baochu.html](baochu.html) | 已入库（2026-12-04，保俶塔 v6） | — | [保俶塔](../docs/research/保俶塔.md) |
| 放鹤亭、林和靖墓（约 1915） | [fanghe.html](fanghe.html) | 已进主场景（2026-12-04，v1） | — | [景点卡](../docs/research/放鹤亭.md) |

杭州城房屋样板（原根目录 `showcase.html`）、石牌坊样板 2026-12-03 从根目录挪进这里。

## 净慈寺

页面：[jingci.html](jingci.html)（`?view=bird|top|north|south|axis`，`?labels=0` 不显示名字）

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 地基 | 1937 年地图叠网格读院落轮廓；主场景里勾地基 | [jingci-1937-grid.jpg](净慈寺/jingci-1937-grid.jpg)、[jingci-footprint-1.jpg](净慈寺/jingci-footprint-1.jpg) |
| 设计稿 1 | 三级台地，山门 → 天王殿 → 大殿 → 后殿，厢房、济祖殿、运木古井、东院 | [jingci-design-1.jpg](净慈寺/jingci-design-1.jpg) |
| 设计稿 2 | 墙改寺院黄 | [jingci-design-2.jpg](净慈寺/jingci-design-2.jpg) |
| v3 | 岛加厚，圆肩加 45° 土坎入水，岸线 Chaikin 圆滑 | [湖心亭-主场景-3-岸坡.jpg](湖心亭/湖心亭-主场景-3-岸坡.jpg) |
| v2 | 地面用全场地形材质（草地泥地贴图）、湖心亭加 2 棵树和灌木、阮公墩中间补杂树灌木 | [湖心亭-主场景-2-地面.jpg](湖心亭/湖心亭-主场景-2-地面.jpg) |
| 入库 | 放进主场景：原来的岛压到水下，放 1937 大小的两岛，加"湖心亭"按钮 | [湖心亭-主场景-1.jpg](湖心亭/湖心亭-主场景-1.jpg) |
| 设计稿 4 | 围墙加到 8 扇门（四斜角各加一扇）；阮公墩近看 | [湖心亭-设计稿-4.jpg](湖心亭/湖心亭-设计稿-4.jpg) |
| 设计稿 3 | 墙新一点 | [jingci-design-3.jpg](净慈寺/jingci-design-3.jpg) |
| 设计稿 4 | 中轴主路、殿前台阶、厢房多门加窗 | [jingci-design-4.jpg](净慈寺/jingci-design-4.jpg) |
| 设计稿 5 | 殿门全部关上（格扇门、圆窗、槛窗、山门拱门） | [jingci-design-5.jpg](净慈寺/jingci-design-5.jpg) |
| 设计稿 6 | 山门骑在墙线上、台基缩小 | [jingci-design-6.jpg](净慈寺/jingci-design-6.jpg) |
| 入库 | 放进主场景，运行时压地形 | [jingci-main-1.jpg](净慈寺/jingci-main-1.jpg)、[jingci-main-2.jpg](净慈寺/jingci-main-2.jpg) |
| 第二轮 | 寺前广场接土路、万工池、碑亭小路、上塔石阶、东院开门、绿化 | [jingci-r2-1.jpg](净慈寺/jingci-r2-1.jpg) |
| 第三轮 | 广场贴地、万工池静水倒影 | [jingci-r3-1.jpg](净慈寺/jingci-r3-1.jpg) |
| 第四轮 | 贴图共用（不那么卡）、池子四周整平、水湾石板桥、雷峰塔顶 | [jingci-r4-1.jpg](净慈寺/jingci-r4-1.jpg) |

![净慈寺主场景第四轮](净慈寺/jingci-r4-1.jpg)

## 曲院风荷（1915）

页面：[quyuan.html](quyuan.html)（`?view=photo|bird|top|pavilion|shore`，`?labels=0`）。跨虹桥西头湖边的御碑亭（形制推测）、岳湖北岸一排白墙房子、临水白色矮栏、两层格窗楼、翘角小亭；跨虹桥、岳湖只做参照，页面里没有山。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 设计稿 1 | 按二我轩 1911 照片和 1937 年地图 | [quyuan-design-1.jpg](曲院风荷/quyuan-design-1.jpg) |
| 入库 | 放进主地图：岸线用模型的岳湖北岸，整排往北平移；坡上地基 | [quyuan-main-1.jpg](曲院风荷/quyuan-main-1.jpg) |

![曲院风荷主场景](曲院风荷/quyuan-main-1.jpg)

## 白云庵（漪园，1915）

页面：[baiyunan.html](baiyunan.html)（`?view=photo|bird|top|gate|yard`，`?labels=0`）。雷峰塔西侧下方临湖：门楼、木码头、沿水花窗白墙，院里大殿、月下老人祠、寮房、楼，古树。依据布里斯托 Ar01-026。和尚住持，不是尼姑庵。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 设计稿 1 | 按布里斯托 Ar01-026；第一次左右做反了（从湖上看门楼应在左），翻过来 | [baiyunan-design-1.jpg](白云庵/baiyunan-design-1.jpg) |
| 设计稿 2 | 院里石板小径、码头边小木船、码头木板改深木色 | [baiyunan-design-2.jpg](白云庵/baiyunan-design-2.jpg) |

![白云庵主场景 3](白云庵/baiyunan-main-3.jpg)

## 南屏晚钟碑亭（雷峰塔四周）

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| R1 | 六角碑亭、石刻白墙，位置按 1911 照片反推，挪到山脚 | [leifeng-r1-1.jpg](雷峰塔/leifeng-r1-1.jpg)、[leifeng-r1-1b.jpg](雷峰塔/leifeng-r1-1b.jpg) |

![南屏晚钟碑亭和石刻白墙](雷峰塔/leifeng-r1-1.jpg)

![碑亭近看](雷峰塔/leifeng-r1-1b.jpg)

## 柳浪闻莺功德坊（石牌坊样板）

页面：[pailou.html](pailou.html)（`?view=front|back|left|right|oblique|up|photo1922|plaque`）。钱王祠门前临湖的功德坊（雍正五年 1727 李卫立），四柱三间冲天柱式石坊，额写"功德坊"（从右往左阴刻楷书）[推测：额字]。依据二我轩 1908–1911 正面、黄炎培《西湖》1922 斜侧近景。构件 `src/generators/stonePailou.ts`（入构件库），页面脚本 `src/design/pailouPreview.ts`；柳浪闻莺其余部分（方池、御碑亭、钱王祠院墙）直接做在主场景里。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 地基草图 | 主场景里用占位方块和名字牌勾出石坊、方池、码头、碑亭、钱王祠的位置 | [柳浪闻莺-地基草图.jpg](柳浪闻莺/柳浪闻莺-地基草图.jpg) |
| 样板 | 四面、斜上方、和 1922 照片同角度；去掉比例参照的人；额上写"功德坊" | [石牌坊-样板.jpg](柳浪闻莺/石牌坊-样板.jpg) |
| 入库 | 放进主场景钱王祠门前湖边，和老照片对照 | [柳浪闻莺-对照.jpg](柳浪闻莺/柳浪闻莺-对照.jpg) |
| 第一轮 | 方池改成西湖同一套反光倒影水 | [柳浪闻莺-方池倒影.jpg](柳浪闻莺/柳浪闻莺-方池倒影.jpg) |
| 样板 2 | 立体感：暖灰石面（斑驳、雨水痕、柱脚暗）、凹处压暗、倒角、字牌凸框、线脚、浮雕凸出；样板页太阳相对牌坊的方向同主场景（上午、正面背光，`?t=1915-04-15T16:00` 看下午斜光）。图：左上 1922 照片、右上同角度、中排正面和字牌近看、下排主场景 | [石牌坊-样板-2.jpg](柳浪闻莺/石牌坊-样板-2.jpg) |

![石牌坊样板第二版](柳浪闻莺/石牌坊-样板-2.jpg)

## 杭城房屋（杭州城里的十种房子）

页面：[houses.html](houses.html)（原根目录 `showcase.html`，2026-12-03 挪进来）。`?view=everything|all|T1…T5|minor|minor-top|top|far|far2`，`?aged=0|1|2` 白墙新 / 中 / 旧，`?labels=0` 不显示名字牌。构件和城里同一份：院落 `src/generators/courtyard.ts`，小房子 `src/landmarks/cityHouses.ts`（`minorParts`、`xipengGeometry`、`TING_PARAMS`）；页面脚本 `src/design/housesPreview.ts`。

| 类 | 种类 | 变体 |
|---|---|---|
| 院落 | T1 小户 · T2 三合院 · T3 四合院（一进）· T4 两进宅院 · T5 沿街店屋排 | 4 · 4 · 3 · 3 · 4 |
| 小房子 | 木板屋（三种大小 × 瓦顶 / 草顶）· 小庙 · 凉棚（瓦 / 草）· 路亭 · 席棚（新市场） | 6 · 1 · 2 · 1 · 1 |

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 民居类型 | 老照片按类型拼图（C1–C5），定五种院落模板 | [minju-c1.jpg](杭城房屋/minju-c1.jpg) … [minju-c5.jpg](杭城房屋/minju-c5.jpg)、[yuanluo-templates.jpg](杭城房屋/yuanluo-templates.jpg) |
| 院落样板 | 五种模板三维样板、远看 | [yuanluo-3d-overview.jpg](杭城房屋/yuanluo-3d-overview.jpg)、[T1](杭城房屋/yuanluo-3d-T1.jpg)–[T5](杭城房屋/yuanluo-3d-T5.jpg)、[yuanluo-3d-far.jpg](杭城房屋/yuanluo-3d-far.jpg) |
| 院门 | 院落都有门、门头 | [yuanluo-3d-doors.jpg](杭城房屋/yuanluo-3d-doors.jpg)、[city-doors.jpg](杭城房屋/city-doors.jpg) |
| 做旧 | 第一版做旧；新、中、旧三档 | [city-aged-near.jpg](杭城房屋/city-aged-near.jpg)、[city-aged-mid.jpg](杭城房屋/city-aged-mid.jpg)、[city-aged-lake.jpg](杭城房屋/city-aged-lake.jpg)、[city-aged3-near.jpg](杭城房屋/city-aged3-near.jpg)、[city-aged3-mid.jpg](杭城房屋/city-aged3-mid.jpg) |
| 小房子 | 木板屋、凉棚、小庙、路亭 | [city-minor-4.jpg](杭城房屋/city-minor-4.jpg) |
| 进 design | 页面挪进来；十种全摆出来（院落全部 18 个变体 + 五种小房子），名字牌、做旧三档切换 | [houses-design-1.jpg](杭城房屋/houses-design-1.jpg) |

![杭城房屋样板](杭城房屋/houses-design-1.jpg)

## 杭州城（C 类背景）

直接做在主场景里，没有单独页面；房子的样板见上面"杭城房屋"。审阅截图 2026-12-03 从 `docs/research/` 挪到 `杭州城/`（54 张），每一版改了什么见 [造城记](../docs/造城记.md) 和 [更新记录](../CHANGELOG.md)。

| 主题 | 审阅图 |
|---|---|
| 骨架对齐（老地图叠模型底图） | [city-1915-oldmap-overlay-1921.jpg](杭州城/city-1915-oldmap-overlay-1921.jpg)、[city-1915-oldmap-overlay.jpg](杭州城/city-1915-oldmap-overlay.jpg)、[city-1915-overlay.jpg](杭州城/city-1915-overlay.jpg) |
| 城 1：城墙、城门、城内地面 | [city-step1.jpg](杭州城/city-step1.jpg) |
| 城 2：河道 | [city-step2-canals-v2.jpg](杭州城/city-step2-canals-v2.jpg)、[city-step2-canals.jpg](杭州城/city-step2-canals.jpg) |
| 城 3：街巷、街坊 | [city-step3-blocks.jpg](杭州城/city-step3-blocks.jpg)、[city-step3-lake.jpg](杭州城/city-step3-lake.jpg)、[city-step3-near.jpg](杭州城/city-step3-near.jpg)、[city-step3-wushan.jpg](杭州城/city-step3-wushan.jpg) |
| 城 4：铺院落 | [city-step4-duanqiao.jpg](杭州城/city-step4-duanqiao.jpg)、[city-step4-lake.jpg](杭州城/city-step4-lake.jpg)、[city-step4-mid.jpg](杭州城/city-step4-mid.jpg)、[city-step4-top.jpg](杭州城/city-step4-top.jpg)、[city-step4b-canal.jpg](杭州城/city-step4b-canal.jpg)、[city-step4b-close.jpg](杭州城/city-step4b-close.jpg)、[city-step4b-lake.jpg](杭州城/city-step4b-lake.jpg)、[city-step4b-top.jpg](杭州城/city-step4b-top.jpg) |
| 补空地 | [city-fill.jpg](杭州城/city-fill.jpg) |
| 旗营（新市场） | [city-qiying-overview.jpg](杭州城/city-qiying-overview.jpg)、[city-qiying-wall.jpg](杭州城/city-qiying-wall.jpg)、[city-qiying-wall2.jpg](杭州城/city-qiying-wall2.jpg) |
| 绿化 | [city-trees-canal.jpg](杭州城/city-trees-canal.jpg)、[city-trees-close.jpg](杭州城/city-trees-close.jpg)、[city-trees-lake.jpg](杭州城/city-trees-lake.jpg)、[city-trees-qiying.jpg](杭州城/city-trees-qiying.jpg) |
| 城墙、垛口、山上城墙 | [city-hill-wall.jpg](杭州城/city-hill-wall.jpg)、[city-hill-wall2.jpg](杭州城/city-hill-wall2.jpg)、[city-hill-wall3.jpg](杭州城/city-hill-wall3.jpg)、[city-wall-merlons.jpg](杭州城/city-wall-merlons.jpg)、[city-wall-top.jpg](杭州城/city-wall-top.jpg) |
| 城门、城门外的桥、水门、城门直街 | [city-gate-bridge.jpg](杭州城/city-gate-bridge.jpg)、[city-gate-open.jpg](杭州城/city-gate-open.jpg)、[city-gate-streets.jpg](杭州城/city-gate-streets.jpg)、[city-gates-close.jpg](杭州城/city-gates-close.jpg)、[city-gates-qingbo-yongjin.jpg](杭州城/city-gates-qingbo-yongjin.jpg)、[city-water-gates.jpg](杭州城/city-water-gates.jpg) |
| 西护城河 | [city-west-moat.jpg](杭州城/city-west-moat.jpg) |
| 河道驳岸、倒影 | [city-canal-bank.jpg](杭州城/city-canal-bank.jpg)、[city-canal-mirror-1024.jpg](杭州城/city-canal-mirror-1024.jpg)、[city-canal-mirror.jpg](杭州城/city-canal-mirror.jpg)、[city-canal-reflection.jpg](杭州城/city-canal-reflection.jpg)、[city-canal-reflection2.jpg](杭州城/city-canal-reflection2.jpg) |
| 路面（大路石板、小路泥土、满城） | [city-manchu-roads-close.jpg](杭州城/city-manchu-roads-close.jpg)、[city-manchu-roads.jpg](杭州城/city-manchu-roads.jpg)、[city-road-surfaces.jpg](杭州城/city-road-surfaces.jpg) |
| 南山路、涌金闸、湖滨路涌金段 | [南山路-涌金闸.jpg](杭州城/南山路-涌金闸.jpg)、[南山路-第二版.jpg](杭州城/南山路-第二版.jpg)、[南山路-行道柳-AB.jpg](杭州城/南山路-行道柳-AB.jpg)、[南山路-闸北衔接.jpg](杭州城/南山路-闸北衔接.jpg)、[涌金闸-湖湾驳岸.jpg](杭州城/涌金闸-湖湾驳岸.jpg)、[涌金闸-线上.png](杭州城/涌金闸-线上.png) |
| 东岸湖岸平滑 | [湖岸平滑-东岸.jpg](杭州城/湖岸平滑-东岸.jpg)、[湖岸平滑-南段.jpg](杭州城/湖岸平滑-南段.jpg) |

![从湖上看城](杭州城/city-trees-lake.jpg)

## 钱塘江（杭州段）

直接做在主场景里（v1：只画江，西湖同一套水、浪大，土坡入水；先做的位置草图 `?qiantang` 已撤）。依据 1937 日本 1:20000《杭州近傍图》，按颜色自动描出江面（`tools/qiantang_1937.py` → `data/features/qiantang.json`），西湖一带沿用原换算，江边用六和塔、凤山门遗址两点修正。考证和待定事项见 [景点卡](../docs/research/钱塘江.md)。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 位置草图 | 1937 年图描江面 → 叠模型地形核对 → 3D 草图 | [钱塘江-1937描图.jpg](钱塘江/钱塘江-1937描图.jpg)、[钱塘江-叠模型地形.jpg](钱塘江/钱塘江-叠模型地形.jpg)、[钱塘江-草图-1.jpg](钱塘江/钱塘江-草图-1.jpg) |
| v1 | 只画江：西湖同一套反光倒影水、浪大得多，水面低西湖 3 米，土坡入水 | [钱塘江-v1.jpg](钱塘江/钱塘江-v1.jpg) |
| 按钮 | 顶上加"钱塘江"按钮（上游江面上空往下游看，左边六和塔） | [钱塘江-按钮视角.jpg](钱塘江/钱塘江-按钮视角.jpg) |
| v3 | 浅黄灰 #8c8a66、本色占六成、浪面按朝向分明暗、反射率 ×0.5、扭曲 1.5、倒影图 1024。图：上 v2、下 v3 | [钱塘江-v3-清一些.jpg](钱塘江/钱塘江-v3-清一些.jpg) |
| v2 | 江水浑黄偏灰（本色 #9a8858 占八成，天光倒影压下去）。图：上 v1、下 v2 | [钱塘江-v2-水色前后.jpg](钱塘江/钱塘江-v2-水色前后.jpg) |

![钱塘江 v3](钱塘江/钱塘江-v3-清一些.jpg)

![钱塘江按钮视角](钱塘江/钱塘江-按钮视角.jpg)

## 钱王祠（表忠观，约 1915）

页面：[qianwangci.html](qianwangci.html)（`?view=front|bird|top|axis|north`，`?labels=0`）。按 1928 年 1:5000《杭州市近旁图·吴山》读格局：山门（三间硬山、八字墙）、门房和斋房、正殿（五王殿，五开间歇山、月台）、后殿、南厢、北院；院墙和分隔墙白粉墙。门前两口方池、石板道、功德坊是柳浪闻莺现成的，只作参照。各座房子的用途、形制 [推测]，见调研。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 入库 | 放进主地图：换掉柳浪闻莺的院墙门屋占位，院子整平、四周缓坡 | [qianwangci-main-1.jpg](钱王祠/qianwangci-main-1.jpg) |
| 设计稿 7 | 门前两口方池改成一样大、以中轴对称、离石板道各 2.5 米（改的是柳浪闻莺的方池数据，比 OSM 挪动不到 1 米）；门外两棵树对称（用户） | [qianwangci-design-7.jpg](钱王祠/qianwangci-design-7.jpg) |
| 设计稿 6 | 树参差不齐：高 5.5–18.5 米，大树、高树、矮阔、小树混着（用户：庭院中的树一样高） | [qianwangci-design-6.jpg](钱王祠/qianwangci-design-6.jpg) |
| 设计稿 5 | 后殿挪到中轴、正殿正后方（用户：通常应该在中轴上；图上偏 6 米在读图误差内），再往后 2 米，月台离正殿后墙留 3 米多 | [qianwangci-design-5.jpg](钱王祠/qianwangci-design-5.jpg) |
| 设计稿 4 | 院墙里整片石板铺地（用户：里面一般应该铺砖），院里的树种在方形树池里；院墙外仍是草地 | [qianwangci-design-4.jpg](钱王祠/qianwangci-design-4.jpg) |
| 设计稿 3 | 北院厢房往前挪 4.5 米，和北院正屋之间留 5 米多（用户：两座房子挨得太近）；通北院的门洞对上小路 | [qianwangci-design-3.jpg](钱王祠/qianwangci-design-3.jpg) |
| 设计稿 2 | 门前改用柳浪闻莺现成的两口方池、石板道、功德坊当参照（不改它们）；原点挪到柳浪闻莺的祠门 | [qianwangci-design-2.jpg](钱王祠/qianwangci-design-2.jpg) |
| 设计稿 1 | 按 1928 年图 | [qianwangci-design-1.jpg](钱王祠/qianwangci-design-1.jpg)、[和 1928 年图对照](钱王祠/qianwangci-1928-compare.jpg)、[1928 年图放大](钱王祠/qianwangci-1928-map.jpg) |

![钱王祠主场景 3](钱王祠/qianwangci-main-3.jpg)

## 六和塔（1915）

页面：[liuhe.html](liuhe.html)（`?view=front|back|east|oblique|up|photo1926|beach|top|eave`，`?bells=0` 不挂铃）。八角十三檐楼阁式木檐塔，通高约 60 米。颜色按今天：墙身偏红浅赭、屋檐下黑、深灰瓦。檐角挂铃。构件 `src/generators/liuhePagoda.ts`，页面脚本 `src/design/liuhePreview.ts`。样板审过后放进主场景（"可以，画到 3D 大图上吧"）。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 资料 | 1891–1926 六张老照片；尺寸取王士伦 1981 | [六和塔-老照片.jpg](六和塔/六和塔-老照片.jpg) |
| 样板 1 | 塔基、13 层墙身和窗、灰瓦檐（翼角起翘、挂铃）、攒尖顶、铁塔刹；按 1926 照片加宽、窗改小改多、木构色压暗 | [六和塔-样板-1.jpg](六和塔/六和塔-样板-1.jpg) |
| 样板 2 | 颜色按用户给的今天照片：墙身偏红浅赭（不是白墙、不是大红）、柱子窗框同色系深一些、檐底浅灰白、深灰瓦；加 `?view=ground` | [六和塔-样板-2-颜色.jpg](六和塔/六和塔-样板-2-颜色.jpg) |
| 样板 3 | 屋檐下改黑（用户："屋檐下是黑色啊，你是白色"） | [六和塔-样板-3-檐下黑.jpg](六和塔/六和塔-样板-3-檐下黑.jpg) |
| 入库 | 放进主场景月轮山半坡：整平塔基、清树、加"六和塔"按钮（江上视角） | [六和塔-主场景-1.jpg](六和塔/六和塔-主场景-1.jpg) |
| 上山路 | 江边到塔脚之字形石阶路（按 1891 照片）、下坡一侧护坡石墙 | [六和塔-上山路老照片.jpg](六和塔/六和塔-上山路老照片.jpg)、[六和塔-上山路-1.jpg](六和塔/六和塔-上山路-1.jpg) |

![六和塔主场景](六和塔/六和塔-主场景-1.jpg)

![六和塔上山路](六和塔/六和塔-上山路-1.jpg)

## 山上的树（五种）

页面：[trees.html](trees.html)（`?view=row|pine|kuzhu|sweetgum|camphor|bamboo|hill|top`，`?labels=0`）。马尾松、苦槠、枫香、樟树、毛竹，各三棵高矮不同；最右是现在山上用的树和灌木作对照；远处一座小山五种混种，看远景。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 样板 2 | 麻栎换成苦槠（今天的优势种马尾松、苦槠；用户"可以。就这么换"） | [trees-2.jpg](山上的树/trees-2.jpg) |
| 样板 1 | 五种树：树冠由挂在枝头的叶簇组成（不再是一个球），各自的分枝、叶片贴图、颜色；毛竹一丛十几根 | [trees-1.jpg](山上的树/trees-1.jpg) |

![山上的树样板 2](山上的树/trees-2.jpg)

## 湖心亭、阮公墩（1915）

页面：[huxin.html](huxin.html)（`?view=photo|bird|top|huxin|gate|tower|ruan`，`?labels=0`）。湖心亭岛：条石驳岸、白墙一圈、南门石牌坊，层楼、敞堂、水轩、画廊连成"匚"形开口朝东，碑亭、龙王庙、码头，大树盖满全岛。阮公墩：低平土墩，一圈柳树，没有房子。岛形按 1937 年面积缩小。构件 `src/landmarks/huxin.ts`，数据 `data/features/huxinting.json`，页面脚本 `src/design/huxinPreview.ts`。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 资料 | 二我轩 1908–10、亜細亜大観 1930、1916 示意图 | [湖心亭-老照片.jpg](湖心亭/湖心亭-老照片.jpg) |
| 设计稿 1 | 两岛建模；对照照片加树、矮墙、压深地面色 | [湖心亭-设计稿-1.jpg](湖心亭/湖心亭-设计稿-1.jpg) |
| 设计稿 3 | 围墙、牌坊核对（照片里看不出，只有二手资料，用户定保留）；岸边改成草坡加湿泥入水（不是白色石岸） | [湖心亭-围墙牌坊核对.jpg](湖心亭/湖心亭-围墙牌坊核对.jpg)、[湖心亭-设计稿-3.jpg](湖心亭/湖心亭-设计稿-3.jpg) |
| 设计稿 2 | 树减到 10 棵、只在两头和北边、都在岸上（第一稿有的落进水里）；围墙降到 2 米；加 tower 近看层楼 | [湖心亭-设计稿-2.jpg](湖心亭/湖心亭-设计稿-2.jpg) |

![湖心亭主场景 v3 岸坡](湖心亭/湖心亭-主场景-3-岸坡.jpg)

![湖心亭按钮视角](湖心亭/湖心亭-按钮视角.jpg)

## 山上种树效果图（均匀撒 / 成团种）

页面：[hills.html](hills.html)（`?view=lake|a|b|close|far`，`?labels=0`）。同一座假山（主脊、支脊、山坳，高约 200 米）做两份并排，湖上约 1.2–1.5 公里看（同湖上看宝石山）：左 A 是主场景现在的种法（均匀撒，含现在的灌木），右 B 成团种（山坳、山脚成林，大片坡面留空，山脊零星孤松，灌木只在林边和零星几处）。两边树数相当（A 879、B 842 棵），B 灌木少一半多。后面 4–5 公里一道远山（树影贴片），左边一样深、右边越远越淡。规则在 `src/scene/hillPlanting.ts`，审过再换进主场景（近山、远山同一套）。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 效果图 2 | B 改成照老照片：地面深浅斑驳的灌丛毯子、上坡草坡、陡处山顶露岩（着色），树只在山脚山坳成团、山脊零星孤松（B 树 236 棵）；远山 B 半边粗画，只画明暗不种树（用户：远山粗化） | [hills-2.jpg](山上的树/hills-2.jpg) |
| 效果图 1 | A 均匀撒 / B 成团种并排 | [hills-1.jpg](山上的树/hills-1.jpg) |

![山上种树效果图 2](山上的树/hills-2.jpg)

## 宝石山上的树

页面：[baoshi.html](baoshi.html)（`?view=lake|photo1918|ridge|top`；`?mode=c` 着色为主（默认）、`?mode=3d` 立体灌丛、`?now=1` 现在主地图的种法）。用主地图的真实地形（宝石山一块，东西 1.3 公里、南北 1.2 公里）。照 1906–1919 老照片分四段：山脚（北山路一侧）成团的苦槠、樟树、枫香；中下坡一层立体的深色灌丛，夹小松、小苦槠；上坡和山脊偏红的岩石堆、草坡、零星孤松；山顶保俶塔边一丛树。数量：大树 1125、小树 1045、灌木 16348、岩石 1550。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 入库 | 主地图用 C：地形叠地面颜色图，立体只留成团的树、孤松、塔边一丛、大岩石；原来的随机植被缩成 0 | [宝石山_主地图](../docs/devlog.md) |
| 效果图 2 | 加 C 着色为主（`?mode=c`，默认）：灌丛、草坡、裸岩画在 1.25 米一像素的地面颜色图上（5.3 MB 显存），立体的只留山脚成团的树、山脊孤松、塔边一丛树、山脊大岩石（树 1328、岩石 251，没有灌木）；立体灌丛版 `?mode=3d` 保留对照（用户：附近的山都一棵棵画太多） | [baoshi-2.jpg](山上的树/baoshi-2.jpg) |
| 效果图 1 | 四段种法；和现在的种法同机位对照 | [baoshi-1.jpg](山上的树/baoshi-1.jpg) |

![宝石山上的树](山上的树/baoshi-2.jpg)

## 灵隐寺（云林禅寺，约 1915）

页面 [lingyin.html](lingyin.html)（`?mode=foundation` 只看地基），状态：**已进主场景**（2026-12-04 合入 main）。景点卡 [docs/research/灵隐寺.md](../docs/research/灵隐寺.md)。

| 版本 | 内容 | 图 |
|---|---|---|
| 主场景建筑 3（lingyin 分支） | 返工：坡上不要墙（撤后墙、罗汉堂院西墙到院北角收住）；坡面回到灰色岩石地表，撤块石贴面和压顶（设计页同步） | [主场景-建筑-3.jpg](灵隐寺/主场景-建筑-3.jpg) |
| 主场景建筑 2（lingyin 分支，已返工） | 补后墙（罗汉堂院北面坡上闭合）；顺坡墙不再埋进坡里；台地边削出的坡贴块石护坡、坡顶压条石（设计页同步） | [主场景-建筑-2.jpg](灵隐寺/主场景-建筑-2.jpg) |
| 主场景建筑 1（lingyin 分支） | 主地图里放上全部建筑（同设计稿 4）、飞来峰石头灌丛、草丛 4 万株；静态网格按材质合并；配房一类台基抬出石板 | [主场景-建筑-1.jpg](灵隐寺/主场景-建筑-1.jpg) |
| 主场景地基 1（lingyin 分支） | 主地图里只放地基：局部地面接主地形、台地、台阶、甬道、寺前路、墙基、冷泉溪；位置按 OSM 核对 | [主场景-地基-1.jpg](灵隐寺/主场景-地基-1.jpg) |
| 建筑 4 | 围墙收紧：去掉东、西两道圈空地的大墙；溪边长墙东到头山门收住、西头横过寺前路砌进溪里（西小门开在路上） | [建筑-4.jpg](灵隐寺/建筑-4.jpg) |
| 建筑 3 | 一圈闭合的院墙（溪边长墙到头山门两边收住、东墙顺坡接寺院东墙、西墙接罗汉堂院、北靠后山）；西小门；后院接后山放缓；草地质感 | [建筑-3.jpg](灵隐寺/建筑-3.jpg) |
| 建筑 2 | 大殿后面三级台地（殿后院、联灯阁院、后院高台）、联灯阁、库房、方丈楼；地面去斜条纹；飞来峰石灰岩 | [建筑-2.jpg](灵隐寺/建筑-2.jpg) |
| 建筑 1 | 天王殿、三重檐大殿、罗汉堂、配房、檀越堂、方丈、禅堂、杏黄院墙、冷泉亭、壑雷亭、春淙亭和回龙桥、头山门、石塔、经幢、理公塔、石栏、香炉、树 | [建筑-1.jpg](灵隐寺/建筑-1.jpg) |
| 地基 1 | 台地（块石挡土墙 + 石板）、台阶、台明、中轴甬道、寺前路、墙基、冷泉溪驳岸和水、亭台石台、回龙桥、塔幢须弥座 | [地基-1.jpg](灵隐寺/地基-1.jpg) |

### 主场景建筑 3（lingyin 分支）

左上：景点栏视角；右上：罗汉堂院上空往后院看；左二：罗汉堂院北面坡正上方俯视；右二：罗汉堂院西南角俯视；左三：斜看坡面；右三：坡面近看；左下：整座寺俯视；右下：设计页同一机位。墙都只沿台地边走，坡上没有墙。

![灵隐寺主场景建筑 1（全套建筑）](灵隐寺/主场景-建筑-1.jpg)

![灵隐寺主场景建筑 3（坡上不砌墙、岩石坡面）](灵隐寺/主场景-建筑-3.jpg)

## 放鹤亭、林和靖墓（孤山东北麓，约 1915）

页面 [fanghe.html](fanghe.html)（`?view=bird|top|photo|lake|tomb|zig`），状态：**已进主场景**（2026-12-04，设计稿 7 定稿）。景点卡 [docs/research/放鹤亭.md](../docs/research/放鹤亭.md)。

v7（2026-12-04，最新）：用户："把折曲的桥改成木质桥，木板搭出来的。稍微有点矮的栏杆。"九曲桥桥面改成横铺木板（每块约 0.25 米），木桩墩，0.6 米矮木栏；随后用户："用浅色木色，现在太深了"，改成浅黄褐木色；拐角折角对接、两头石砌桥台照旧。左上：鸟瞰；右上：拐角；左下：湖上看；右下：东头桥头。

![放鹤亭设计稿 7](放鹤亭/设计稿-7.jpg)

- v6：石板曲桥、折角对接、无栏杆 —— [设计稿-6.jpg](放鹤亭/设计稿-6.jpg)
- v5：桥头石板平台、拐角八角转角石板和墩（用户：拐角应该折角对接，不是圆墩）—— [设计稿-5.jpg](放鹤亭/设计稿-5.jpg)
- v4：台阶落地、亭前留石径平地、九曲桥改成折四次加长直桥 —— [设计稿-4.jpg](放鹤亭/设计稿-4.jpg)
- v3：亭回到单层加外廊、抬高；九曲桥沿岸折 9 段（用户：不对）—— [设计稿-3.jpg](放鹤亭/设计稿-3.jpg)
- v2：两层重檐（用户：不对，没有第二层）、亭前石岸水池和平板桥（理解错了九曲桥）—— [设计稿-2.jpg](放鹤亭/设计稿-2.jpg)
- v1：单层加外廊做出的重檐敞亭（总高约 7 米，偏矮）、台基 1.1 米、林墓、鹤冢、梅林；九曲桥不放 —— [设计稿-1.jpg](放鹤亭/设计稿-1.jpg)

## 刘庄（水竹居，1915）

页面 [liuzhuang.html](liuzhuang.html)，状态：**已进主场景**（2026-12-04 合入 main）。景点卡 [docs/research/刘庄.md](../docs/research/刘庄.md)。只放最新一版的图（用户："图片太多了永远保持最新一版本"），旧版只留一行。

### 主场景建筑 2（最新）

只改丁家山脚那一道外围院墙（用户："外面的围墙是怎么回事？怎么在地底下转出来断断续续的感觉？"）：原来按设计地面砌，大图里没铺局部地面的地方露的是主地形，比设计地面高，墙埋进坡里只露墙帽。改成按大图实际看得见的地面砌，墙身完整露出。别的墙没动。左上：用户截图角度；右上：墙外贴坡看；左下：门楼那头；右下：墙外沿水道看。

![刘庄主场景建筑 1（全套建筑）](刘庄/主场景-建筑-1.jpg)

![刘庄主场景建筑 2（外围院墙）](刘庄/主场景-建筑-2.jpg)

### 旧版

- v8 主场景建筑 1：设计稿 6 全套放到主场景地基上 —— [主场景-建筑-1.jpg](刘庄/主场景-建筑-1.jpg)
- v7 主场景地基 1：主地图里只放地基，园中大水面就是西湖 —— [主场景-地基-1.jpg](刘庄/主场景-地基-1.jpg)
- v6 设计稿 6：驳岸顶面条石铺面；临水平台开口、石阶下水 —— [设计稿-6-平台台阶.jpg](刘庄/设计稿-6-平台台阶.jpg)
- v5 设计稿 5：主楼、临水楼二楼开窗 —— [设计稿-5-二楼窗.jpg](刘庄/设计稿-5-二楼窗.jpg)
- v4 设计稿 4：按占地控制面积，去掉远离外湖的楼，占地约 1450 m² —— [设计稿-4.jpg](刘庄/设计稿-4.jpg)
- v3 设计稿 3：今 1 号楼位置的主楼；青石板院子；草地质感；丁家山脚连续院墙、门楼骑墙；块石驳岸和土岸交替 —— [设计稿-3.jpg](刘庄/设计稿-3.jpg)
- v2 设计稿 2：园中大水面通西里湖；两层白墙长楼沿水排开；东北角石桥和门楼、两岛间石桥 —— [设计稿-2.jpg](刘庄/设计稿-2.jpg)
- v1 设计稿 1：照片 Ar01-033 的长白墙楼、门亭、内院；家祠、碑亭、水榭、望山楼、梦香阁、码头 —— [设计稿-1.jpg](刘庄/设计稿-1.jpg)

## 蒋庄（1915 年叫小万柳堂）

页面 [jiangzhuang.html](jiangzhuang.html)，状态：**定稿**，v1 已进主场景（2026-12-04）。景点卡 [docs/research/蒋庄.md](../docs/research/蒋庄.md)。

| 版本 | 内容 | 图 |
|---|---|---|
| 主场景 v2 | 铁门挪到桥头、正对桥；西墙、北墙砌进水里；月洞门装门；路接主楼背面台阶；岔口去掉黑线 | [主场景-2-门墙路.jpg](蒋庄/主场景-2-门墙路.jpg) |
| 主场景 v1 | 放完整模型；叠面检查 117 对 → 0 对；加"蒋庄"按钮 | [主场景-1.jpg](蒋庄/主场景-1.jpg) |
| 主场景地基 2 | 寂照亭：坡顶条石平台加四级台阶下到亭台；路改成贴地连续路带（交叉口不再多出一截） | [主场景-地基-2-台阶.jpg](蒋庄/主场景-地基-2-台阶.jpg) |
| 主场景地基 | 地形整平到 1.7 米、清树，只画台基、墙基、亭台、铁门柱础，路先画成浅色带 | [主场景-地基.jpg](蒋庄/主场景-地基.jpg) |
| 设计稿 3（定稿） | 铺地：外廊方砖、青砖侧砌园路（收边）、卵石花街、后院夯土；地面用全场草地泥地贴图，路边树下露泥 | [设计稿-3-铺地.jpg](蒋庄/设计稿-3-铺地.jpg) |
| 设计稿 2 | 西楼加长到 20 米，北墙内侧加厨房柴房、仆人房两栋平房 | [设计稿-2.jpg](蒋庄/设计稿-2.jpg) |
| 设计稿 1 | 走马廊主楼、西楼、游廊、寂照亭、北墙月洞门漏窗、西墙、南岸石栏、定香桥头铁门、石板路、广玉兰、柳、竹 | [设计稿-1.jpg](蒋庄/设计稿-1.jpg)、[设计稿-1-细节.jpg](蒋庄/设计稿-1-细节.jpg) |

### 主场景 v2：大门、围墙、月洞门、路

左上：桥头铁门；右上：西墙南头入水；左中：月洞门；右中：主楼背面的路和台阶；左下：岔口；右下：北墙东头入水。

![蒋庄主场景 v1（全貌）](蒋庄/主场景-1.jpg)

![蒋庄主场景 v2（大门、围墙、月洞门、路）](蒋庄/主场景-2-门墙路.jpg)

## 岳王庙

v1（2026-12-04）：地基、建筑、墓园。外墙用今天的外墙（用户），墓园按 1900–1917 年照片。

v2（2026-12-04，用户审过，已入库）：
- 铺地调灰、调浅；照壁大字改繁体"盡忠報國"。
- 头门按老照片（laozhaopian5）改成两层重檐歇山门楼，下层三间，中线上每间两扇红漆板门（门钉），开着；台基 1 米、门前三段台阶。
- 门两边的围墙在一条线上；门楼后退，前脸两角各斜出一段墙再接平墙（老照片、今天的照片），斜墙在门楼外收头。
- 地面换成主地图同一套草地贴图。
- 主场景：庙区四周铺 0.5 米局部地面（整平只在庙区外 14 米内，岳湖对岸曲院风荷不动），先打地基、用户审过再放建筑。

![岳王庙 v2 鸟瞰](岳王庙/yuewang-design-2-鸟瞰.jpg)

![岳王庙 v2 头门](岳王庙/yuewang-design-2-头门.jpg)

![岳王庙 v2 墓道往西看三洞墓门](岳王庙/yuewang-design-2-墓道.jpg)

## 郭庄

v1（2026-12-04）：宋庄（端友别墅），1922 年以后加的洋房、石舫不做。

v2（2026-12-04，用户审过，已入库）：
- 外池、浣池按今天的地图改成不规则形状，乱石驳岸；通湖水道挪到外池东南角。
- 园里整片石板铺地（原来露出平涂的地形色），树种在土坑里；补种树和灌木。
- 临湖矮墙一路接通（过水道处做水门），月洞门改成落地门洞、石门套；乘风邀月轩挪到湖岸上临水。
- 主场景：园子四周铺 0.5 米局部地面，接主地形。

![郭庄 v2 鸟瞰](郭庄/guozhuang-design-2-鸟瞰.jpg)

![郭庄 v2 湖上看景苏阁](郭庄/guozhuang-design-2-湖上.jpg)

## 保俶塔边的楼和亭（约 1915）

设计稿 1（2026-12-04，用户审过："可以了"，已入库）：依据 `docs/research/保俶塔.md`“塔周边的建筑”。坐标相对保俶塔，数据 `data/features/baochu-surround.json`。
- 塔西山脊上一栋拱廊洋楼：两层白粉墙，正面朝南上下各 5 个半圆拱，拱后是外廊，四坡黑瓦顶，侧面拱窗夹圆窗。用的是新构件 `createArcadeVilla`（`src/generators/arcadeVilla.ts`）。
- 塔脚西南一栋白楼：同一个构件，不开拱廊，正面开方窗。
- 塔东一栋硬山白屋；山顶岩石上一座方亭。
- 一条山脊路从亭子经过两栋楼通到塔，一条下山路往南。洋楼前有一道木篱笆，楼边种了几棵樟树、苦槠和松树。
- 地面用主地图的真实地形和着色，楼下压成台地，台地边缘 5 米内渐变回原地形。
- 位置、尺寸都是 [推测]。洋楼放在今天地形的山脊线上，离塔西 55 米、偏南 20 米，比 1937 年地图偏南约 30 米（配准误差约 40 米）。

![设计稿 1 鸟瞰](保俶塔/设计稿-1-bird.jpg)

入库（保俶塔 v6）：放进主地图，和设计页同一份代码（`src/landmarks/baochuPlace.ts`）。楼一带铺 0.5 米局部地面，山上的立体树、岩石让开。

![主场景 西南看](保俶塔/主场景-1-西南看.jpg)

![主场景 湖上看](保俶塔/主场景-1-湖上看.jpg)

设计稿 1 的其他几张（甘博 1919 方向、亜東 1920s 方向、洋楼正面、山顶方亭、塔东白屋）：[photo1919](保俶塔/设计稿-1-photo1919.jpg)、[yadong](保俶塔/设计稿-1-yadong.jpg)、[front](保俶塔/设计稿-1-front.jpg)、[pavilion](保俶塔/设计稿-1-pavilion.jpg)。

## 俞楼（今俞曲园纪念馆，约 1915）

页面 [yulou.html](yulou.html)，状态：**已入库**（2026-12-04，v2，主场景同一份数据）。景点卡 [docs/research/俞楼.md](../docs/research/俞楼.md)，修改记录 [俞楼_修改记录](../docs/research/俞楼_修改记录.md)。

v2（最新）：孤山西头、六一泉西、孤山路北。院子连门前孤山路削到 2.5 米平地，泥地院子中轴青石板路，两层三开间重檐歇山楼，小池叠石，楼后上山石阶和半山凉亭，六一泉池和亭。左：鸟瞰；中：孤山路上看院门；右：湖上看。（图 2026-12-04 从设计页补拍）

![俞楼 鸟瞰](俞楼/设计稿-2-bird.jpg)

![俞楼 孤山路上看院门](俞楼/设计稿-2-front.jpg)

![俞楼 湖上看](俞楼/设计稿-2-lake.jpg)

## 孤山公园和"日月光華"牌坊（约 1915）

页面 [gushanpark.html](gushanpark.html)，状态：**v1 已审，已进主地图**（2026-12-04）。景点卡 [docs/research/孤山公园.md](../docs/research/孤山公园.md)。

v1（最新）：孤山南麓正中、清行宫遗址。湖边御码头上四柱三间三楼木牌坊（两面匾"日月光華"，照布里斯托 Ar01-012），公园门、垂花门、抄手廊，奏事殿、寝宫遗址台基。左：鸟瞰；中：湖上正对牌坊；右：进门看垂花门。（图 2026-12-04 从设计页补拍）

![孤山公园 鸟瞰](孤山公园/设计稿-1-bird.jpg)

![孤山公园 湖上正对牌坊](孤山公园/设计稿-1-lake.jpg)

![孤山公园 进门看垂花门](孤山公园/设计稿-1-court.jpg)

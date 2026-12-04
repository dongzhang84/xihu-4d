# 设计稿

新景点先在这里做成单独的设计稿页面给用户审，审过才放进主场景（`index.html`）。每个设计稿一个页面，审阅截图按景点放在子文件夹里，每一轮的图都留着。

- 本地：`npm run dev` 以后打开 `http://localhost:5173/xihu-4d/design/<页面>.html`
- 线上：`https://dongzhang84.github.io/xihu-4d/design/<页面>.html`（合进 main 以后）
- 页面脚本在 `src/design/`；构造函数在 `src/landmarks/`，主场景和设计稿用的是同一个，参数在 `data/features/`

## 目录

| 设计稿 | 页面 | 状态 | 修改记录 | 调研 |
|---|---|---|---|---|
| 净慈寺（南屏晚钟） | [jingci.html](jingci.html) | 已入库（2026-12-03，v3） | [净慈寺_修改记录](../docs/research/净慈寺_修改记录.md) | [净慈寺](../docs/调研/净慈寺.md) |
| 曲院风荷（1915） | [quyuan.html](quyuan.html) | 已入库（2026-12-03，v1） | [曲院风荷_修改记录](../docs/research/曲院风荷_修改记录.md) | [曲院风荷](../docs/调研/曲院风荷.md) |
| 白云庵（漪园，1915） | [baiyunan.html](baiyunan.html) | 已入库（2026-12-03，v1） | [白云庵_修改记录](../docs/research/白云庵_修改记录.md) | [白云庵](../docs/调研/白云庵.md) |
| 柳浪闻莺功德坊（石牌坊样板） | [pailou.html](pailou.html) | 已入库（2026-12-03，柳浪闻莺 v2 待审） | [柳浪闻莺_修改记录](../docs/research/柳浪闻莺_修改记录.md) | [景点卡](../docs/research/柳浪闻莺.md) |
| 杭城房屋（杭州城里的十种房子） | [houses.html](houses.html) | 已入库（全城约 21,800 个院落在用，杭州城 v5 起） | [造城记](../docs/造城记.md) | [杭州民居类型卡](../docs/调研/杭州民居类型卡.md) |
| 南屏晚钟碑亭（雷峰塔四周） | 直接做在主场景里，没有单独页面 | 已入库（雷峰塔 v9） | [雷峰塔_修改记录](../docs/research/雷峰塔_修改记录.md) | [雷峰塔](../docs/调研/雷峰塔.md) |

杭州城房屋样板（原根目录 `showcase.html`）、石牌坊样板 2026-12-03 从根目录挪进这里。

## 净慈寺

页面：[jingci.html](jingci.html)（`?view=bird|top|north|south|axis`，`?labels=0` 不显示名字）

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 地基 | 1937 年地图叠网格读院落轮廓；主场景里勾地基 | [jingci-1937-grid.jpg](净慈寺/jingci-1937-grid.jpg)、[jingci-footprint-1.jpg](净慈寺/jingci-footprint-1.jpg) |
| 设计稿 1 | 三级台地，山门 → 天王殿 → 大殿 → 后殿，厢房、济祖殿、运木古井、东院 | [jingci-design-1.jpg](净慈寺/jingci-design-1.jpg) |
| 设计稿 2 | 墙改寺院黄 | [jingci-design-2.jpg](净慈寺/jingci-design-2.jpg) |
| 设计稿 3 | 墙新一点 | [jingci-design-3.jpg](净慈寺/jingci-design-3.jpg) |
| 设计稿 4 | 中轴主路、殿前台阶、厢房多门加窗 | [jingci-design-4.jpg](净慈寺/jingci-design-4.jpg) |
| 设计稿 5 | 殿门全部关上（格扇门、圆窗、槛窗、山门拱门） | [jingci-design-5.jpg](净慈寺/jingci-design-5.jpg) |
| 设计稿 6 | 山门骑在墙线上、台基缩小 | [jingci-design-6.jpg](净慈寺/jingci-design-6.jpg) |
| 入库 | 放进主场景，运行时压地形 | [jingci-main-1.jpg](净慈寺/jingci-main-1.jpg)、[jingci-main-2.jpg](净慈寺/jingci-main-2.jpg) |
| 第二轮 | 寺前广场接土路、万工池、碑亭小路、上塔石阶、东院开门、绿化 | [jingci-r2-1.jpg](净慈寺/jingci-r2-1.jpg) |
| 第三轮 | 广场贴地、万工池静水倒影 | [jingci-r3-1.jpg](净慈寺/jingci-r3-1.jpg) |
| 第四轮 | 贴图共用（不那么卡）、池子四周整平、水湾石板桥、雷峰塔顶 | [jingci-r4-1.jpg](净慈寺/jingci-r4-1.jpg) |

![净慈寺设计稿第六轮](净慈寺/jingci-design-6.jpg)

## 曲院风荷（1915）

页面：[quyuan.html](quyuan.html)（`?view=photo|bird|top|pavilion|shore`，`?labels=0`）。跨虹桥西头湖边的御碑亭（形制推测）、岳湖北岸一排白墙房子、临水白色矮栏、两层格窗楼、翘角小亭；跨虹桥、岳湖只做参照，页面里没有山。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 设计稿 1 | 按二我轩 1911 照片和 1937 年地图 | [quyuan-design-1.jpg](曲院风荷/quyuan-design-1.jpg) |
| 入库 | 放进主地图：岸线用模型的岳湖北岸，整排往北平移；坡上地基 | [quyuan-main-1.jpg](曲院风荷/quyuan-main-1.jpg) |

![曲院风荷设计稿](曲院风荷/quyuan-design-1.jpg)

## 白云庵（漪园，1915）

页面：[baiyunan.html](baiyunan.html)（`?view=photo|bird|top|gate|yard`，`?labels=0`）。雷峰塔西侧下方临湖：门楼、木码头、沿水花窗白墙，院里大殿、月下老人祠、寮房、楼，古树。依据布里斯托 Ar01-026。和尚住持，不是尼姑庵。

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| 设计稿 1 | 按布里斯托 Ar01-026；第一次左右做反了（从湖上看门楼应在左），翻过来 | [baiyunan-design-1.jpg](白云庵/baiyunan-design-1.jpg) |
| 设计稿 2 | 院里石板小径、码头边小木船、码头木板改深木色 | [baiyunan-design-2.jpg](白云庵/baiyunan-design-2.jpg) |

![白云庵设计稿](白云庵/baiyunan-design-4.jpg)

## 南屏晚钟碑亭（雷峰塔四周）

| 轮次 | 改了什么 | 审阅图 |
|---|---|---|
| R1 | 六角碑亭、石刻白墙，位置按 1911 照片反推，挪到山脚 | [leifeng-r1-1.jpg](雷峰塔/leifeng-r1-1.jpg)、[leifeng-r1-1b.jpg](雷峰塔/leifeng-r1-1b.jpg) |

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


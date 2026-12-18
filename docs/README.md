# docs 目录

找文档从这里找。docs/ 下面分成这几块：

| 位置 | 放什么 |
|---|---|
| docs/ 根目录 | 最常用的几份：开发日志、踩坑清单、构件库、性能验收 SOP、天空和云、造城记 |
| [`proposals/`](proposals/) | 方案：做之前写的计划、提案、方向思考 |
| [`performance/`](performance/) | 性能和加载的优化记录（12-03 到 12-10，一份接一份） |
| [`reviews/`](reviews/) | 外部意见：GPT 的反馈、请 Codex 复测 |
| [`research/`](research/) | 每个景点的考据卡、调研、审阅记录，还有地名表、照片目录等资料。老照片和地图图片在 [`research/images/`](research/images/) |
| [`figures/`](figures/) | 给用户看的效果图、改前改后对比图（文件名以景点名开头） |
| [`flow/`](flow/) | 建模流程图 |
| [`templates/`](templates/) | 景点卡模板 |
| [`archive/`](archive/) | 不再更新、只留作记录的旧文件 |

仓库根目录还有四份：[`README.md`](../README.md)（项目首页、各景点版本表）、[`CHANGELOG.md`](../CHANGELOG.md)（每个景点每一版改了什么）、[`DAILY.md`](../DAILY.md)（每天做了什么，最上面是投入合计）、[`工作量估算.md`](../工作量估算.md)（怎么估一个项目的工作量，别的项目也按这个做）。

照片原件在 `pictures/`（不入库），登记表是 `pictures/index.csv`，说明见 `pictures/README.md`。

> 2026-12-17 整理过一次：方案、性能记录、外部意见、旧记录从根目录挪进各自的文件夹，原来的 `调研/` 并进 `research/`（同名的改叫 `景点名_调研.md`），research 里的图片挪进 `research/images/`。仓库里的链接都已改成新位置。

## 常用（docs/ 根目录）

| 文件 | 内容 |
|---|---|
| [`发布清单.md`](发布清单.md) | 正式发布前要做完的事：产品、网站基础、文稿素材、发布以后，每条标通用或本项目，写着西湖做到哪了（2026-12-18） |
| [`devlog.md`](devlog.md) | 开发日志：每做完一步记一条（做了什么、依据和决定、踩的坑、遗留），最新的在最上面 |
| [`踩坑清单.md`](踩坑清单.md) | 按问题类型记的坑：原因、修法、防线、怎么查（自查脚本按它列人工检查项） |
| [`构件库.md`](构件库.md) | 构件库（现在用的这份）：有哪些现成的殿、房、墙、亭、桥、栏杆和布局样板，用在哪，用户提过的要求。做新景点先扫一遍 |
| [`景点与渲染性能验收SOP.md`](景点与渲染性能验收SOP.md) | 新景点和渲染修改合并前怎么测性能：本机模拟普通电脑、手机和弱网，对比前后（2026-12-13 定稿） |
| [`天空和云.md`](天空和云.md) | 天空和云的做法（2026-12-05 定稿）：画的蓝天、照片积云贴片、抠图脚本、以后怎么加云 |
| [`造城记.md`](造城记.md) | 杭州城是怎么建出来的（2026-12-02—03）：过程、铺院落的算法和参数、用户定下来的事、踩的坑 |

## 方案（proposals/）

新方案单独成篇放这里，加进下表，并在 `proposal-v1.md` 相关章节加一句指向它。

| 文件 | 做什么 | 日期 | 状态 |
|---|---|---|---|
| [`proposal-v1.md`](proposals/proposal-v1.md) | v1 总提案：1910 年代断桥与白堤的 4D 模型。范围、架构、数据、生成器、照片对齐、考据流程、里程碑、进展表 | 2026-11-29 | 执行中 |
| [`proposal-basemap.md`](proposals/proposal-basemap.md) | 底图：1910 年代的湖形（OSM 为底，1937 年外邦图找出不同处）和山形（Copernicus 高程） | 2026-11-30 | 第 1–4 步完成 |
| [`proposal-scaleup.md`](proposals/proposal-scaleup.md) | 把建新景点流程化：复盘、标准流程、构件库、自动检查、景点分级、成本 | 2026-12-01 | 已落地为 `CLAUDE.md`、`/new-landmark`、`tools/check.mjs` |
| [`proposal-city.md`](proposals/proposal-city.md) | 杭州城（城市背景）：做法、进度、数据和代码 | 2026-12-02 | — |
| [`proposal-gpu-2026-12-04.md`](proposals/proposal-gpu-2026-12-04.md) | 按需渲染：页面开着时 GPU 一直满载的原因和改法 | 2026-12-04 | 待审，未改代码 |
| [`proposal-load-2-2026-12-04.md`](proposals/proposal-load-2-2026-12-04.md) | 加载第二轮提速：能拖动从 19 秒降到 6 秒 | 2026-12-04 | 第一步完成，第二步待定 |
| [`proposal-agent.md`](proposals/proposal-agent.md) | 建模流程做成 agent：四步（重写 `/new-landmark`、老毛病自动检查、专职子代理、打包插件） | 2026-12-05 | 第 0、1 步已完成，第二版待办见第 8 节 |
| [`方向思考-2026-12-12.md`](proposals/方向思考-2026-12-12.md) | 方向思考：别人几小时做的作品、我们的时间花在哪、卖产品还是卖流量 | 2026-12-12 | — |

## 性能和加载（performance/）

按时间一份接一份，后一份接着前一份往下做。

| 文件 | 内容 |
|---|---|
| [`加载优化-2026-12-03.md`](performance/加载优化-2026-12-03.md) | 加载提速：怎么量（`tools/perf.mjs`、`tools/snap.mjs`）、每一步改了什么、前后数字、画面逐像素不变的验收 |
| [`性能诊断和优化-2026-12-06.md`](performance/性能诊断和优化-2026-12-06.md) | 打开慢、越点越卡的诊断和优化：线上能拖动 21 → 12 秒，最慢机位 6 → 17–20 帧 |
| [`普通电脑和手机优化-2026-12-07.md`](performance/普通电脑和手机优化-2026-12-07.md) | 普通电脑和手机：实测内存、省内存、加载速度、屏幕和界面、新景点的自动检查 |
| [`手机精简3D和加载-2026-12-09.md`](performance/手机精简3D和加载-2026-12-09.md) | 修大窗口被降档、缩短后台生成总时间、手机精简 3D |
| [`手机平板和加载-2026-12-10.md`](performance/手机平板和加载-2026-12-10.md) | S20 试用后的三项、iPad、加载停顿、杭州城 |

## 外部意见（reviews/）

| 文件 | 内容 |
|---|---|
| [`GPT-feedback-2026-12-13.md`](reviews/GPT-feedback-2026-12-13.md) | GPT 的反馈：技术评分、做得好的、必修三项、内存是最大瓶颈、上线前别无限追性能 |
| [`Codex复测-夕照山-2026-12-14.md`](reviews/Codex复测-夕照山-2026-12-14.md) | 请 Codex 复测夕照山（雷峰塔 v14）的手机加载 |

## 景点资料（research/）

每个景点最多四种文件：**考据卡**（老照片、位置、文献，建模依据，标 [照片] [文献] [推测]）、**调研**（各景物建于何时、1910 年代有没有，早期几个景点才有）、**修改记录**（早期景点逐轮的审阅记录）、**晨审包**（交用户早上审的材料）。

| 景点 | 考据卡 | 调研 | 修改记录 | 晨审包 |
|---|---|---|---|---|
| 丁家山 | [考据卡](research/丁家山.md) |  |  |  |
| 三潭印月 | [考据卡](research/三潭印月.md) |  | [修改记录](research/三潭印月_修改记录.md) | [晨审包](research/三潭印月_晨审包.md) |
| 上天竺 | [考据卡](research/上天竺.md) |  |  |  |
| 下天竺 | [考据卡](research/下天竺.md) |  |  |  |
| 中天竺 | [考据卡](research/中天竺.md) |  |  |  |
| 之江大学 | [考据卡](research/之江大学.md) |  |  |  |
| 于谦墓 | [考据卡](research/于谦墓.md) |  |  |  |
| 保俶塔 | [考据卡](research/保俶塔.md) |  |  |  |
| 俞楼 | [考据卡](research/俞楼.md) |  | [修改记录](research/俞楼_修改记录.md) |  |
| 六和塔 | [考据卡](research/六和塔.md) |  |  |  |
| 净慈寺 | [考据卡](research/净慈寺.md) | [调研](research/净慈寺_调研.md) | [修改记录](research/净慈寺_修改记录.md) |  |
| 刘庄 | [考据卡](research/刘庄.md) |  |  |  |
| 北山街 | [考据卡](research/北山街.md) |  |  |  |
| 北高峰 | [考据卡](research/北高峰.md) |  |  |  |
| 吴山 | [考据卡](research/吴山.md) |  |  |  |
| 坚匏别墅 | [考据卡](research/坚匏别墅.md) |  |  |  |
| 城站 | [考据卡](research/城站.md) |  |  |  |
| 天竺香道 | [考据卡](research/天竺香道.md) |  |  |  |
| 孤云草舍 | [考据卡](research/孤云草舍.md) |  |  |  |
| 孤山公园 | [考据卡](research/孤山公园.md) |  |  |  |
| 孤山景点 | [考据卡](research/孤山景点.md) |  |  |  |
| 孤山路 | [考据卡](research/孤山路.md) |  |  |  |
| 小有天园 | [考据卡](research/小有天园.md) |  |  |  |
| 岳王庙 | [考据卡](research/岳王庙.md) |  | [修改记录](research/岳王庙_修改记录.md) |  |
| 平湖秋月 | [考据卡](research/平湖秋月.md) |  |  |  |
| 张公祠 | [考据卡](research/张公祠.md) |  |  |  |
| 抱朴道院 | [考据卡](research/抱朴道院.md) |  |  |  |
| 抱青别墅 | [考据卡](research/抱青别墅.md) |  |  |  |
| 放鹤亭 | [考据卡](research/放鹤亭.md) |  |  |  |
| 文澜阁 | [考据卡](research/文澜阁.md) |  |  |  |
| 断桥 | [考据卡](research/断桥.md) |  |  |  |
| 昭庆寺 | [考据卡](research/昭庆寺.md) |  |  |  |
| 曲院风荷 | [考据卡](research/曲院风荷.md) | [调研](research/曲院风荷_调研.md) | [修改记录](research/曲院风荷_修改记录.md) |  |
| 杭州城 |  | [调研](research/杭州城_调研.md) |  |  |
| 柳浪闻莺 | [考据卡](research/柳浪闻莺.md) |  | [修改记录](research/柳浪闻莺_修改记录.md) |  |
| 武林门 | [考据卡](research/武林门.md) |  |  |  |
| 浙江图书馆孤山馆舍 | [考据卡](research/浙江图书馆孤山馆舍.md) |  |  |  |
| 浣纱河 | [考据卡](research/浣纱河.md) |  |  |  |
| 湖心亭 | [考据卡](research/湖心亭.md) |  |  |  |
| 灵隐寺 | [考据卡](research/灵隐寺.md) |  |  |  |
| 玉带桥 | [考据卡](research/玉带桥.md) |  | [修改记录](research/玉带桥_修改记录.md) |  |
| 白云庵 | [考据卡](research/白云庵.md) | [调研](research/白云庵_调研.md) | [修改记录](research/白云庵_修改记录.md) |  |
| 白堤 | [考据卡](research/白堤.md) |  |  |  |
| 白堤的桥 | [考据卡](research/白堤的桥.md) |  |  |  |
| 胡庆余堂 | [考据卡](research/胡庆余堂.md) |  |  |  |
| 胡雪岩故居 | [考据卡](research/胡雪岩故居.md) |  |  |  |
| 花港观鱼 | [考据卡](research/花港观鱼.md) | [调研](research/花港观鱼_调研.md) | [修改记录](research/花港观鱼_修改记录.md) | [晨审包](research/花港观鱼_晨审包.md) |
| 苏堤 | [考据卡](research/苏堤.md) |  |  |  |
| 苏小小墓 | [考据卡](research/苏小小墓.md) |  |  |  |
| 蒋庄 | [考据卡](research/蒋庄.md) |  |  |  |
| 西泠印社 | [考据卡](research/西泠印社.md) |  |  |  |
| 西泠桥 | [考据卡](research/西泠桥.md) |  |  |  |
| 郭庄 | [考据卡](research/郭庄.md) |  | [修改记录](research/郭庄_修改记录.md) |  |
| 钱塘江 | [考据卡](research/钱塘江.md) |  |  |  |
| 钱王祠 | [考据卡](research/钱王祠.md) |  | [修改记录](research/钱王祠_修改记录.md) |  |
| 铁路 | [考据卡](research/铁路.md) |  |  |  |
| 锦带桥 | [考据卡](research/锦带桥.md) |  |  |  |
| 雷峰塔 | [考据卡](research/雷峰塔.md) | [调研](research/雷峰塔_调研.md) | [修改记录](research/雷峰塔_修改记录.md) |  |
| 雷峰夕照寺 | [考据卡](research/雷峰夕照寺.md) |  |  |  |
| 韬光寺 | [考据卡](research/韬光寺.md) |  |  |  |
| 鼓楼 | [考据卡](research/鼓楼.md) |  |  |  |
| 龙井 | [考据卡](research/龙井.md) |  |  |  |

资料和清单：

| 文件 | 内容 |
|---|---|
| [download-links](research/download-links.md) | 老照片下载地址（第一批） |
| [download-links-2](research/download-links-2.md) | 老照片下载地址（第二批） |
| [photo-catalog](research/photo-catalog.md) | 老照片目录 |
| [sources-duanqiao-baidi](research/sources-duanqiao-baidi.md) | 断桥、白堤的资料来源 |
| [徐珂指南1915_地名](research/徐珂指南1915_地名.md) | 徐珂《西湖游览指南》1915 年版里的地名 |
| [英文导游书_地名](research/英文导游书_地名.md) | 英文导游书里的地名 |
| [待做景点](research/待做景点.md) | 待做景点清单 |
| [底图](research/底图.md) | 底图（湖形、山形）的依据 |
| [杭州民居类型卡](research/杭州民居类型卡.md) | 杭州民居的几种类型（造城用） |
| [山上的树](research/山上的树.md) | 山上的树怎么种 |

老照片、老地图和对比图在 [`research/images/`](research/images/)，被各景点的考据卡引用。

## 其他

| 位置 | 内容 |
|---|---|
| [`figures/`](figures/) | 效果图和改前改后对比图，文件名以景点名或主题开头（如 `夕照寺-…`、`武林门-…`、`宣传片-…`），用 devlog 里的链接找最方便 |
| [`flow/`](flow/) | 建模流程图 `建模流程.png/.svg/.dot`（README"怎么建一个景点"一节用），由 `tools/fig_flow.py` 生成 |
| [`templates/景点卡.md`](templates/景点卡.md) | 景点卡模板（新景点流程第 ① 步） |
| [`archive/构件库-旧记录.md`](archive/构件库-旧记录.md) | 构件库 12-02 至 12-04 按时间记的原文（12-04 起改成一页目录 `构件库.md`），查某个构件的来龙去脉、用户原话时看 |

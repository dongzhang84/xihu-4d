---
name: new-landmark
description: 按标准流程新建（或重做）一个西湖景点：景点卡 → 补构件 → 拼装 → 自查 → 对照审阅 → 收尾。用户说"做某某景点""新建景点""/new-landmark 景点名"、或要重做已有景点时使用。
---

# 新建景点（标准流程）

依据 `docs/proposal-scaleup.md` 第 3 节。目标：每个景点来回不超过两三轮。**用户只在三处审：景点卡、新构件样板、对照图。** 每处审都要停下来等用户，不要一口气做到底。

参数：景点名（例如 `/new-landmark 三潭印月`）。没给就先问。

## 开工前

1. 读 `CLAUDE.md`（规矩）和 `docs/proposal-scaleup.md`（流程）。
2. 查有没有已有资料：`docs/research/<景点名>.md`、`pictures/<景点名>/`、`pictures/index.csv` 里搜景点名、`data/features/` 里有没有这个景点。
3. 看构件库现在有什么（`src/generators/`，以及提案第 4 节"第一批入库的"）。

## ① 景点卡（停，等用户审）

- 收老照片：先查本地 `pictures/`；不够就去找（Commons、Bristol、Gallica 等），放 `pictures/<景点名>/`，按命名规则命名，登记 `pictures/index.csv`。照片多、来源多时可以派一个子代理去扫档案库（说清楚要什么、不能绕过防机器人检查）。
- 定位置：OSM（Overpass 常 502，可改用 `api.openstreetmap.org/api/0.6/way/<id>/full.json`），换算成本地坐标（原点断桥 30.2609005, 120.1470305；x 东、z 南）。
- 按 `docs/templates/景点卡.md` 写在 `docs/research/<景点名>.md` 最前面：级别、位置、照片表、**组成清单（每样用库里哪种构件）**、库里缺的构件、对照机位、拿不准的地方。
- 给用户看：景点卡要点 + 最关键的一两张老照片（读图时用 PIL 缩到 1300 像素以内）。**停下来等用户审。** 用户的意见先复述再改。

## ② 补构件（只在缺构件时；停，等用户审）

- 只做景点卡里列的缺的构件。按 `CLAUDE.md` 第 3 节的建模规矩做（黑瓦、屋面厚度、起翘、墙顶不留缝、自带台基、贴真实表面）。
- 存法：类型 + 实例。构件代码放 `src/generators/`，类型的默认参数和依据写清楚。
- 出样板图：构件单独摆在空地上，四个方向、斜上方、檐下仰视，和参考照片并排。**停下来等用户审。** 审过才能用到景点里。

## ③ 拼装

- 只用库里的构件，按景点卡的组成清单拼。参数写进 `data/features/<景点>.json`（带年代、依据、[推测]）。
- 在 `src/main.ts` 里摆放；需要的话加进景点标签栏（`TAB_ORDER`）和双击导航（`landmarks`）。
- 地形：建筑自带台基；临水平台底下用 `data/geo/pads.json` 的 `flats` 压到湖面以下；改了 `data/geo/` 要跑 `python3.12 tools/build_geo.py`。

## ④ 自查（不过关不给用户看）

```sh
npm run build && (pgrep -f "vite preview --port 4179" >/dev/null || npx vite preview --port 4179 &)
node tools/check.mjs <景点名>
```

- 看报告 `checks/<景点名>/report.md` 和截图：屋顶颜色、贴合、镂空、闪烁、地形（台面下不冒地形、台外不多出平地、桥孔下是水）、相机不在地下。
- 有问题自己改，再跑，直到过关。改了全局参数要另跑 `node tools/check.mjs --global`。
- 检查脚本查不出、但截图里看得出的问题，也要改；顺手把这类问题加进 `tools/check.mjs`。

## ⑤ 对照审阅（停，等用户一次给完意见）

- 每张主要老照片，在景点卡第 6 节的机位截一张模型图，和老照片左右并排：`python3.12 tools/compare.py --photo <老照片> --shot <截图> --out checks/<景点名>/对照_<n>.jpg`。
- 一页给用户：几张对照图 + 一句话说明每张看什么 + 自己知道还不像的地方。
- **停下来等用户意见。** 意见先复述，确认后一次改完，再跑自查，再给对照图。

## ⑥ 收尾

- 新构件入库（类型写清楚，提案第 4 节"已入库"补一行）。
- `docs/devlog.md` 最上面加一条；考据笔记更新；景点卡状态改"已建"。
- 记录本景点的轮数（用户提意见几轮）和遇到的新问题类型，加进 `docs/proposal-scaleup.md` 的衡量记录；新问题类型要么做进构件规矩，要么加进 `tools/check.mjs`。
- 提交（说明用中文）、push、等 Pages 部署完成，告诉用户上线了。

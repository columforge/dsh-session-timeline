# dsh-session-timeline

[![npm](https://img.shields.io/npm/v/@columforge/session-timeline)](https://www.npmjs.com/package/@columforge/session-timeline)
[![CI](https://github.com/columforge/dsh-session-timeline/actions/workflows/ci.yml/badge.svg)](https://github.com/columforge/dsh-session-timeline/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-BSD--3--Clause-blue)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%3E%3D%200.1.3--alpha.1%20%3C%202.0.0-informational)](README.md#dsh-版本支持)

[English](README.en.md) | 中文

**DSH（DeepSeek Harness）右栏插件：宏观混合时间线信息流 ⇄ 微观局部血缘子图。**
专为窄侧边栏设计——用每日活动热力图与虚拟滚动信息流快速浏览工作区会话，点进任意血缘链即展开紧凑 DAG 子图、轮次⇄后继双向桥接与完整对话阅读。只读会话日志，装上即用。

![会话时间线宏观信息流与每日热力图](docs/images/timeline-overview.png)

会话一多，普通侧边栏列表回答不了这些问题：这个会话是从哪条会话 handoff 过来的、从哪一轮 fork 出来的、调用过 handoff 却没有后继的是哪一个？session-timeline 直接读取 DSH 会话日志，将连通的血缘链聚簇为摘要卡片、将独立会话排布为紧凑单行，点击即可下钻到局部子图与逐轮对话。

[特点](#特点) · [功能](#功能一览) · [安装](#安装) · [上手](#上手) · [工作原理](#工作原理) · [性能](#性能) · [配置](#配置) · [版本支持](#dsh-版本支持) · [数据与隐私](#数据与隐私) · [API](#api) · [开发](#开发)

## 特点

**宏观混合信息流 + 每日热力图定位。** 连通的 handoff / fork / 手工血缘自动聚簇为血缘链卡片（内嵌迷你拓扑预览、会话数与 `⑂` 分支徽章），独立会话保持紧凑单行，全部放进可变高度虚拟滚动列表。顶部 24px 每日活动热力图实时反映活跃强度，点击任意日期柱条即刻滚到当天会话。

**下钻微观子图，聚焦不迷路。** 点击信息流中的任意链卡片或会话行，切入紧凑分层 DAG 子图（最大高度 220px，贝塞尔曲线连线；超过 15 个节点的大型链自动截取当前焦点 ±3 跳邻域窗口）。通过顶部面包屑或 `Esc` 返回宏观信息流时，精确恢复离开前的滚动位置与焦点条目。

![微观分层 DAG 子图与血缘连线](docs/images/timeline-lineage.png)

*微观子图视图：蓝实线 = handoff 链，紫实线 = fork 分支，橙虚线 = 手工衔接。*

**诚实的轮次 ⇄ 后继双向桥接。** 选中节点后，底部详情区提供横向轮次条（≥24×24px 点击目标）、与主对话一致的 `MarkdownText` 渲染、实时 `turnOutline` 刷新与「定位」跳转：
- 原生 **fork** 子会话按 `forkMarkerSeq` 与父会话 `turnSeqs` 精确映射到对应父轮次；
- 唯一一对一原生 **handoff** 直接建立精确映射；
- 多对多 handoff 与手工衔接高亮候选集合，绝不臆造虚假一对一连线。

![详情区轮次条、双向桥接与 Markdown 对话](docs/images/timeline-detail.png)

**全工作区统一视图与键盘无障碍。** 切换到「所有工作区」时，每条卡片/行左侧以确定性 3px 工作区色条标识归属，并支持工作区筛选；支持面板作用域键盘导航（`↑`/`↓`/`Enter`/`Esc`，不劫持宿主全局快捷键）、WCAG 2.1 明暗主题对比度、`:focus-visible` 焦点环及 `prefers-reduced-motion` / `prefers-reduced-transparency` 适配。

![所有工作区统一视图与筛选器](docs/images/timeline-lane-filter.png)

**打开不用等，只读零上传。** 持久索引 + 仅解码新增 zstd 帧 + worker 线程后台构建，主机重启后的首次打开先出骨架（单机实测：最大工作区 36 ms，全部工作区 0.37 s）；全程只读会话日志与归档集，不改动会话存储、不上传任何数据。

## 功能一览

| 能力 | 说明 |
|---|---|
| 宏观混合信息流 | 血缘链卡片（迷你 SVG 拓扑预览 + 会话数 + `⑂` 分支数）与紧凑单会话行混排，采用可变高度虚拟滚动 |
| 每日热力图时间轴 | 顶部 24px 每日活动柱条（高度与透明度映射当日会话强度），右侧实时同步悬停/当前视口日期，点击直达该日首条记录 |
| 微观分层 DAG 子图 | 点击进入局部子图视图（≤220px 高度、贝塞尔曲线、双击节点切换会话）；节点数 > 15 时自动以当前焦点为中心展示 ±3 跳窗口 |
| 血缘可视化 | 蓝实线 = handoff 衔接（非 fork 单子），紫实线 = 分支（扇出或 fork 子代——fork 无论扇出均为分支），橙虚线 = 手工衔接 |
| handoff 待接提示 | 紫框 = 调用过 handoff skill 且无前驱（待接前驱）；金框 = 出现过 handoff 调用且无后继（待接后继） |
| 轮次⇄后继双向桥接 | 悬停/点击轮次条高亮子图中对应的后继节点与边，点击出边跳回触发轮次；仅对可确定映射建立精确连线，多对多场景高亮候选集 |
| 详情区与对话定位 | 折叠式 `MarkdownText` 对话阅读器、实时 `turnOutline` 轮次同步；「定位」切到对应会话并借官方 `loadThrough` 滚动到该轮 |
| 工作区切换与筛选 | 顶部下拉切换单工作区或「所有工作区」（每个工作区分配独立无碰撞颜色，左侧 3px 色条、筛选器色点与顶部热力图分段柱条同色联动）；页签标题共享 `/list` 缓存，消除重复轮询 |
| 归档、定时任务与回退标注 | 归档会话（含全归档血缘链与子图节点）统一以清晰虚线框弱化显示；定时任务会话在标题前标注与 DSH 原生一致的时钟图标；回退（rewind）子会话带「回退」标签 |
| 键盘与无障碍 | 面板内 `↑`/`↓` 移动、`Enter` 进入子图、`Esc` 返回并恢复精确滚动与焦点；符合 WCAG 2.1 对比度与减动画偏好 |
| 界面语言 | 跟随 DSH 语言设置（中文 / English / 日本語 / Español / Français / Deutsch / Русский / Português）即时切换 |

## 安装

前置：已安装并运行 DSH（DeepSeek Harness ≥ v0.1.3-alpha.1），版本对照见 [DSH 版本支持](#dsh-版本支持)。

```bash
dsh plugin --profile web add @columforge/session-timeline
```

也可以在 DSH 插件页「添加插件」填入包名 `@columforge/session-timeline`。装好后右侧边栏多出「会话时间线」页签。

<details>
<summary>其他安装方式</summary>

**市场索引**——在 DSH **插件页 → 发现** 添加索引 URL，列表中的最新条目即已上架 npm 的版本：

```
https://columforge.github.io/dsh-session-timeline/market-index.json
```

**git 源（备份通道）**——命令行直装，`<commit>` 取该版本 tag 指向的提交（如 `v0.2.0`）：

```bash
dsh plugin --profile web add "git+https://github.com/columforge/dsh-session-timeline.git#<commit>"
```

**Release 压缩包**——从 [GitHub Releases](https://github.com/columforge/dsh-session-timeline/releases) 下载 `.tgz`，解压后把**解压目录的本地路径**填进「添加插件」。

**源码构建**（开发者）：

```bash
git clone https://github.com/columforge/dsh-session-timeline.git
cd dsh-session-timeline
npm run build        # 需 DSH_CHECKOUT 指向 DSH 源码 checkout（见「开发」）
```

然后把本目录填入「添加插件」的本地路径。

</details>

## 上手

### 操作速查

| 操作 | 效果 |
|---|---|
| **单击**血缘链卡片或单会话行 | 进入微观子图视图，查看拓扑、轮次条与完整对话 |
| **双击**单会话行或子图节点 | 直接切换到该会话（跨工作区生效） |
| **按住拖拽**会话到另一会话 | 建立手工衔接（悬浮卡片随橙色虚线箭头移动，支持反向拖拽按时间自动定向；拖入多会话链卡片悬停 220ms 原地展开成员节点供精准投递；松手未命中自动回弹归位） |
| **点击**顶部热力图日期柱 | 宏观信息流立即滚动定位到该日期的首条会话/血缘链 |
| **悬停 / 点击**轮次条按钮 | 切换该轮对话，并在上方子图中高亮对应后继节点与连线 |
| **点击**子图中的出边 | 自动聚焦到触发该后继的父轮次 |
| **面板内 `↑` / `↓` / `Enter`** | 在宏观信息流中上下移动焦点并按回车进入微观视图 |
| **点击 `← 返回时间线` 或按 `Esc`** | 退出微观视图并精确恢复宏观列表的滚动位置与焦点 |

### 视图与筛选

- **工作区选择**：默认跟随当前会话所在工作区（直接显示工作区名）；可切换至任意其他工作区，或切换「**所有工作区**」——在统一信息流中通过左侧 3px 工作区色条区分来源，并可通过头部筛选器勾选/隐藏指定工作区。
- **排序与方向**：支持按 **最后活动（默认）/ 创建时间** 排序，方向支持 **从新到老（默认）/ 从老到新**。
- **归档会话**：支持 **显示全部会话（默认，归档条目虚线边框）/ 隐藏归档会话**；页签计数实时与当前可见列表保持一致。

### 血缘规则

- **节点范围**：仅包含工作区的顶层会话（`session-` 前缀；subagent 子会话不入线）。
  DSH rc.4 起侧聊会话（header `origin:'side'`）同样不入线——它们由源会话的侧聊面板管理。
- **连通聚簇**：原生边（handoff / fork）与手工衔接合并为无向连通分量——节点数 ≥ 2 聚合为血缘链卡片，单节点渲染为紧凑单行；分支判定与 `⑂` 徽章均基于合并后的血缘图计算。
- **边类别判定（0.1.1 起）**：fork 子代（自带 `inherited:true` end-seed 标记）的入边一律为**分支**（紫实线），即使父会话只有这一个后继；蓝实线仅保留给非 fork 的 handoff 链。回退子会话（`origin:'rewind'`，替代已归档源会话）不参与原生边：自身为无边根节点，也不计入父会话扇出。
- **原生 fork 血缘推断**：DSH v0.2.2-alpha.2 起普通 fork 不再写 `parentSession`，插件通过子代日志末位 `session/end-seed`（`inherited:true`）标记的继承前缀长度，在同工作区顶层会话间做 `(type,seq,time)` 前缀签名匹配，命中多条时取日志 `createdAt` 最早者；匹配不到不出边、不臆造。
- **标签互斥**：「handoff」标签仅在会话实际调用过 handoff skill 或以非 fork 种子开场时显示；fork 子代即使 `isSeeded:true` 也不打 handoff 标签；回退子会话优先显示「回退」标签。
- **手工衔接管理**：支持在宏观信息流与微观子图中**按住拖拽**直接关联（含悬浮跟手卡片、方向自适应橙色虚线箭头、未命中平滑回弹，以及拖入多会话链卡片悬停原地展开成员节点）；已存在的手工衔接在微观视图的血缘行中以橙色显示，并提供行内 `✕` 按钮随时断开。

## 工作原理

```
~/.dsh/sessions/<bucket>/<sid>/session.v4.jsonl.zstd
  |  只读。首次遇到时由 worker 线程整日志解析一次；只解析顶层会话
  v
~/.dsh/session-timeline/index/<bucket>.json       会话记录（派生缓存，删掉即自动重建）
~/.dsh/session-timeline/index/<bucket>.sig.json   fork 血缘签名
  |  每次请求只 stat，按 (size, mtimeMs) 与索引比对
  |- 未变    直接用记录
  |- 变长    只解码新增的 zstd 帧，并入旧记录
  `- 需重建  交给 worker 线程；先返回骨架，并带 partial: true
  v
GET /session-timeline/api/list  ->  右侧边栏「会话时间线」
```

会话日志是只追加的 zstd 帧（DSH 每次 flush 写一帧），所以增量只需解码新增的帧。骨架 = 先用日志首尾帧拼出的会话列表（标题占位），后台建完索引后自动补全。索引只是缓存：删掉、改坏或 `INDEX_VERSION` 升级都会在后台自动重建。手工衔接另存 `~/.dsh/session-timeline/<bucket>.json`，与索引无关。

## 性能

| 场景 | ≤ 0.1.1 | 0.1.2+ |
|---|---|---|
| 主机重启后首次打开（最大工作区） | 5.8 s，期间 DSH 主机事件循环被阻塞 | 36 ms 出骨架，约 0.7 s 补全 |
| 主机重启后首次打开（全部工作区） | 约 15 s，已超过面板的 15 s 请求超时 | 0.37 s 出骨架，约 1.9 s 补全 |
| 之后的每次打开 | 同上（缓存只在内存，重启即清空） | 首响应中位数 1.9 ms，最大 27.6 ms |
| 正在增长的会话 | 每次轮询重新解压整个文件 | 只解码新增的 zstd 帧 |

单机实测（2026-11-25）：23 个工作区、2 005 个会话日志、662 MB（压缩后）；索引共约 6 MB。前端采用可变高度虚拟滚动（`computeVirtualSlice`）与 O(V+E) 并查集聚簇（`buildChainFeed`），5 000 节点规模下聚簇与切片计算均在毫秒级完成。

## 配置

| 配置项 | 默认值 | 说明 |
|---|---|---|
| `storage_dir` | 空（即 `~/.dsh/session-timeline`） | 手工衔接与索引的存放目录 |
| `workers` | `-1` | 后台构建线程数：`-1` 自动取 `min(4, CPU−1)`，`0` 关闭（在请求内同步构建，同旧行为），`N` 指定数量；线程起不来时自动回退同步构建 |

## DSH 版本支持

安装约束：`package.json` 声明 `engines.dsh = ">=0.1.3-alpha.1 <2.0.0"` 与 peerDependencies（`@deepseek-ai/dsh-host-webserver` / `@deepseek-ai/dsh-client-ui-slots` `>=0.0.1-rc <2`、`@deepseek-ai/cordis` `>=4.0.0-rc <5`、`@deepseek-ai/schemastery` `^3.18.0`；DSH ≥ v0.3.0-rc 起依赖以 `@deepseek-ai/` 作用域分发）。DSH 版本与 **session-timeline 版本**的对应关系按下表：

| DSH 版本 | 对应 session-timeline 版本 | fork 血缘识别 |
|---|---|---|
| `≥ v0.3.0-rc.4` | **`≥ 0.2.2`** | scoped peers（`@deepseek-ai/cordis`・`@deepseek-ai/schemastery`）+ client inject 五行 + origin 识别（侧聊不入线、回退标记）；已在本仓库开发全程于 rc.4 实证 |
| `≥ v0.2.3-alpha.2` | **`≥ 0.1.1`** | 仅推断路径；须 `≥ 0.1.1` 才能把 fork 边正确显形为**分支**（紫实线）且 fork/handoff 标签互斥。已验证存储格式不变（仍 `session.v4.jsonl.zstd`） |
| `≥ v0.2.2-alpha.2` | **`≥ 0.0.32`** | 仅推断路径——上游 b096659245 起普通 fork 不再写 `parentSession`。**插件 ≤ 0.0.31 在此区间 fork 不显示血缘**，升级插件即恢复 |
| `v0.1.7-alpha.1` ≤ X `< v0.2.2-alpha.2` | `≥ 0.0.18` | 双路径并行：header `parentSession` + 继承前缀推断（0.0.32+） |
| `v0.1.3-alpha.1` ≤ X `< v0.1.7-alpha.1` | `≥ 0.0.18` | 仅 header `parentSession` 路径 |
| `< v0.1.3-alpha.1` | —（不可用） | ❌ 不支持：无 `session.v4.jsonl.zstd` |

- **升级口径**：DSH 升至 `≥ v0.3.0-rc.4` 时，插件须同步升至 `≥ 0.2.2`；DSH 升至 `≥ v0.2.3-alpha.2` 时，插件须同步升至 `≥ 0.1.1`；DSH 在 `≥ v0.2.2-alpha.2` 区间须 `≥ 0.0.32`；其余区间插件向下兼容。

## 数据与隐私

- **只读**扫描 `~/.dsh/sessions/<bucket>/<sessionId>/session.v4.jsonl.zstd`：无索引文件在 worker 线程整日志构建一次，之后每次请求仅 `stat` 比对；文件变长仅解码新增 zstd 帧并与旧记录合并。子会话（非 `session-*`）不参与 `/list`。
- **派生索引**：`~/.dsh/session-timeline/index/<bucket>.json`（会话记录）与 `<bucket>.sig.json`（签名）——纯缓存，删掉即自动重建。
- **归档状态只读**：读取工作区注册表归档集（兜底 `~/.dsh/storages/workspace.json` 的 `global.archivedSessionIds`）。
- **手工衔接存储**：按工作区隔离存于 `~/.dsh/session-timeline/<bucket>.json`。
- 不上传任何数据，不改动会话存储。

## API

路由前缀 `/session-timeline/api`：

| 端点 | 说明 |
|---|---|
| `GET /workspaces` | 工作区清单 `{ ok, workspaces: [{bucket, cwd, sessions, newest}] }` |
| `GET /list?workspace=<桶\|__global__>&session=<id>` | 节点（含 `archived` 标记；`origin` 字段在 `rewind` 或带 `session-` 前缀的 `subagent` 时出现，侧聊会话不出现在节点表）+ 原生边 + 手工衔接清单；索引构建中先返回骨架并附带 `partial: true, build: { done, total }` |
| `GET /turns?session=<id>&workspace=<桶>&turn=N` | 轮次明细（非空会话同时返回 `turnSeqs` 用于精确 fork 轮次映射；`&turn=N` 按需取单轮） |
| `POST /link` `{workspace?, session?, from, to}` | 建立手工衔接（按创建时间归一定向，幂等）；`workspace=__global__` 时按端点解析回各自工作区，跨工作区报 `crossWorkspace`；端点为侧聊会话报 `notTopLevel` |
| `POST /unlink` `{workspace?, session?, from, to}` | 删除手工衔接（双向匹配）；`workspace=__global__` 时按端点解析回所属工作区 |

错误响应统一带 `{ ok: false, error, code, params? }`：`error` 保留中文原文，`code` 为稳定机器码，前端按当前语言翻译。`/turns` 的轮次对象附带 `userClipped` / `assistantClipped` / `assistantReasoning` 标志位，由前端按语言渲染。

## 开发

```bash
npm run build    # tsc host + tsdown client（借 DSH checkout 工具链）
npm test         # pretest 自动 build，再跑全部单测
```

构建依赖 DSH 源码 checkout 的 tsc/tsdown：`export DSH_CHECKOUT=<dsh 源码目录>`（`scripts/build.sh` 会自动探测 `~/dsh-harness` 等常见路径）。

| 模块 | 职责 |
|---|---|
| `src/index.ts` | host：会话表组装（stat 比对 / 增量合并 / worker 调度）+ API 路由 |
| `src/parse.ts` · `src/turns.ts` | 纯函数：会话日志解析、handoff 扫描与轮次提取 |
| `src/lineage-infer.ts` | 纯函数：fork 继承前缀签名匹配与血缘推断 |
| `src/logfile.ts` · `src/record.ts` · `src/index-store.ts` | 纯函数：zstd 帧解码、索引记录构建/合并与持久化校验 |
| `src/build.ts` · `src/worker.ts` · `src/pool.ts` | worker 线程整日志构建与线程池 |
| `src/geometry/chains.ts` | 纯函数：O(V+E) 并查集血缘聚簇、混合信息流排序与每日热力图聚合 |
| `src/geometry/subgraph.ts` | 纯函数：局部 DAG 分层布局、贝塞尔边路径、±3 跳窗口裁剪与轮次⇄后继桥接 |
| `src/geometry/virtual.ts` | 纯函数：可变高度虚拟滚动切片、日期偏移定位与工作区确定性配色 |
| `src/geometry/tokens.ts` · `src/geometry/lineage.ts` | 纯函数：WCAG 2.1 明暗语义色板与合并血缘度数/分支语义 |
| `src/client/index.ts` · `src/client/micro-view.ts` · `src/client/drag-link.ts` | UI：宏观信息流、热力图时间轴、微观子图视图、拖拽手工衔接与对话阅读 |
| `src/client/shared.ts` · `src/client/styles.ts` · `src/client/locales.ts` | UI 基础设施：共享常量/定位工具、作用域样式与 8 语种词典 |
| `test/*.test.mjs` | 单测（`node:test`，导入 `lib/` 构建产物） |

> `src/client/gravity-pool.ts` 与 `toy.*` 词典键为已隐藏彩蛋（v0.2.1）的保留实现，当前未接入任何 UI 入口。

质量门禁（ub-mode 定向 CRAP < 10 + 重复度 < 0.82）：`bash scripts/gate.sh`——范围、工具安装与基线见 [docs/gates.md](docs/gates.md)。

提交前快门禁（秒级，只看 git 变更文件）：`git config core.hooksPath scripts/githooks` 激活 pre-commit。CI 在 push/PR 上跑测试 + LCOV + 同阈值门禁（[.github/workflows/ci.yml](.github/workflows/ci.yml)）。

## 发布渠道

- **npm（主渠道）**：`@columforge/session-timeline`（公共 npm，预构建安装；`publishConfig.access=public`）
- **市场索引**：`https://columforge.github.io/dsh-session-timeline/market-index.json`（GitHub Pages，取自 master 的 `market-index.json`）
- **git 源（备份通道）**：`git+https://github.com/columforge/dsh-session-timeline.git#<commit>`（`lib/` 已提交，无需构建）
- **GitHub Releases**：每个版本附 `npm pack` 产出的 `.tgz`
- 发布流程规范见 [docs/release-notes-style.md](docs/release-notes-style.md)

## 许可证

[BSD-3-Clause](LICENSE)

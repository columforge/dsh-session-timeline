# v0.2.2 Release 文案草案（GitHub Release 用，发布时粘贴；本文件不随 tag/Release 自动化）

> 已发布：npm 0.2.2 = 2026-12-23T13:23:02.323Z（market-index publishTimestamp 已回填 1798032182；tag v0.2.2 → 0b239c1）。

标题：`v0.2.2 — rc.4 适配：侧聊不入线 + 回退标记 + scoped 依赖`

### 新增
- 支持识别 DSH v0.3.0-rc.4 的会话来源分类：回退（rewind）子会话带「回退」标签（8 语种），在时间线中按普通会话列出。
- README「DSH 版本支持」补 rc.4 版本矩阵行与升级口径（DSH ≥ v0.3.0-rc.4 → 插件 ≥ 0.2.2）。

### 变更
- 侧聊会话（header `origin:'side'`）不再进入时间线与 `/workspaces` 计数——它们由源会话的侧聊面板管理（兼容性：升级后侧聊从时间线视图中消失，属预期去污染，无数据影响）。
- 回退子会话不绘制原生边（rc.4 尚无 rewind 写入点，无既有表现受影响）；也不计入父会话扇出，不改变 handoff/branch 显形类别。
- peer 依赖迁移至 `@deepseek-ai/cordis` / `@deepseek-ai/schemastery`，`dsh.client.inject` 更新为五行（移除已不存在的 `@deepseek-ai/dsh-client-runtime`；兼容性：DSH ≥ v0.3.0-rc.4 需插件 ≥ 0.2.2，旧版插件在该区间无法装配）。
- 隐藏引力球池彩蛋入口（v0.2.1 引入的顶栏按钮自本版移除；实现保留未接入 UI，无数据影响）。

### 修复
- README 功能表「引力球池」文案与当前 UI 不一致（按钮已隐藏）；8 张 README 截图用当前构建重新生成（工具栏不再含该按钮）。

### 验证
- `DSH_CHECKOUT=… ST_DIFF=1 npm test`：128/128 全过（0 fail / 0 skip），含真实会话库路由差分逐字节一致（验收时刻 3589 会话；27 路由 unstable 0，cold ≤ 41 ms）。
- `bash scripts/gate.sh`：build + LCOV + CRAP(<10) + dryer(<0.82) 全绿。
- 真实 rc.4 host 实装：插件热重载 fiber active；真实 bundle Playwright 冒烟 0 console error / 0 pageerror（8 截图全流程）。
- origin 语义经 rc.4 源码逐项核实（side 写入点 / rewind 类型与语义文档 / inject 五行服务 provide 点）。

### Artifact
- `columforge-session-timeline-0.2.2.tgz`（发布时实算）
- sha256 `25d7c0a1b48c92c18cfb32a310ef6f1b936787b955961bc5df0ff60107f5921c`
- npm dist-shasum（sha1）`e2626c63948f9704a489e448a9ad9290743b3047`——与随 Release 附带的 `columforge-session-timeline-0.2.2.tgz` 字节一致

### 安装
- npm（主渠道）：

  ```bash
  dsh plugin --profile web add @columforge/session-timeline
  ```

- 市场索引 / git 源 / Release 压缩包 / 本地路径：见 [README 安装](../README.md#安装)

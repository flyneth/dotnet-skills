# .NET/C# 技能使用指南

本 bundle 把 [dotnet/skills](https://github.com/dotnet/skills) 的 16 个插件包、90 个 `SKILL.md`
桥接到 DeepSeek Harness 的 `ctx.skills`，覆盖 .NET 开发、测试、诊断、MSBuild、迁移、MAUI、
Blazor、WinForms 与 AI 集成。

## 触发方式

- **自动匹配**：模型每轮看到技能目录，按 `USE FOR` / `DO NOT USE` 边界自行决定加载哪个技能。
- **显式调用**：在对话中输入 `/<技能名>`，例如 `/csharp-expert`、`/run-tests`、`/binlog-failure-analysis`。
- 技能正文来自上游 `plugins/<插件>/skills/<技能>/SKILL.md`，可直接编辑这些文件做本地试验，无需重启 harness。

## 裁剪技能目录

90 个技能全部注入目录会占用较多上下文。默认已启用**紧凑摘要**：只有超过 500 字符的目录描述才会压缩。
压缩时依次保留引导句、主要正向路由（`USE FOR`、`ALWAYS USE`、`USE WHEN` 等）和全部
`DO NOT USE` / `DO NOT INVOKE` / `STAY DORMANT` 排除边界，以及中文触发提示；其余预算在
逗号、分号、冒号等完整片段边界内公平分配。所有路由标记都保留，省略只发生在完整片段之间，
不会从子句中间截断再加 `…`，也不会拆开括号或引号示例。真正加载技能时仍返回上游完整描述与正文。

在 Web UI 的「插件」页打开 `dotnet-skills` →「设置」即可直接编辑以下字段并保存；配置为
易失字段，保存后目录会实时重载，无需重启。也可在 profile 的 `cordis.patch.yml` 中覆盖：

![DSH Web UI 中的 dotnet-skills 设置](assets/dotnet-skills-settings-zh.png)

```yaml
- id: dotnet-skills
  config:
    enabledPlugins: [dotnet-test, dotnet-msbuild, dotnet-diag]
    excludedSkills: [dotnet-test-runner]
    compactCatalog: true
    catalogDescriptionMaxLength: 500
    learnMcp: false # 可选；设为 true 启用 Microsoft Learn MCP
```

| 字段 | 默认值 | 说明 |
|---|---|---|
| `enabledPlugins` | `[]`（全部 16 个） | 仅加载列出的插件目录名 |
| `excludedSkills` | `[]` | 按精确技能名排除，目录与 `/<技能名>` 均不可用 |
| `compactCatalog` | `true` | 压缩超长目录描述；设为 `false` 保留上游原文 |
| `catalogDescriptionMaxLength` | `500` | 目录描述上限（整数 ≥60），与宿主默认 500 字符上限一致 |
| `learnMcp` | `false` | 可选注册 Microsoft 官方托管 Learn MCP 服务器 |

宿主 `tool-skill` 也提供 `excludedSkills` 与 `catalogDescriptionMaxLength`（默认 500）；
把 `catalogDescriptionMaxLength` 调大时，需同时调整本插件和 `tool-skill`，否则仍会被宿主截断。
`enabledPlugins` / `excludedSkills` 中的名称不能有首尾空白；`enabledPlugins` 填写未知目录名时，
加载会明确报错并列出全部可用插件。Web 配置页同样会校验未知插件名与数值范围。

## 可选的 Microsoft Learn MCP

「Microsoft Learn MCP」开关默认**关闭**。启用后，插件通过 streamable HTTP 把 Microsoft
官方开发者文档托管服务器 `https://learn.microsoft.com/api/mcp` 注册为 `microsoft-learn`，
无需另填 MCP 配置或登录；其工具以 `mcp__microsoft-learn__*` 暴露（例如文档搜索、页面读取与代码示例）。
工具由宿主的 MCP 管理器按需加载，保存该开关即可实时注册或撤销。

该选项需要 DSH 运行时提供 MCP 管理器与系统提示服务（当前 Web profile 已具备）。缺少这些服务时，
开关保持无害，技能目录仍独立工作；关闭后还会同时移除对应服务器的模型使用指引。插件只负责注册远端服务器，
实际网络访问与 MCP 工具可用性仍由宿主控制。

## 加载与更新

- 按文件 `mtime`/大小指纹缓存已解析的 `SKILL.md`；`list()` / `get()` 每次只做轻量目录与
  `stat` 检查，文件未变化时不重复解析 YAML，`get()` 用内存快照按 `candidate.locator` 命中目标技能。
- 上游同步或本地编辑 `SKILL.md` 后，下一次查询会自动刷新对应条目；目录展示字段在生成候选时
  按当前配置计算，因此在设置保存后（Web 配置页调用 Host 的配置写入并触发 `loader/volatile-update`）
  下一次查询立即应用新过滤与长度上限，无需重启。
- 单个上游技能文件损坏、重名或缺少 `skills/` 目录只会跳过该条目并记录告警，不会导致整个 bundle 挂载失败。

## 已知限制

- 技能正文以英文为主；部分技能描述含中文触发词，可用 `/<技能名>` 精确调用。
- 本 bundle 只桥接 `SKILL.md`；上游的 `agents/*.agent.md` 与 `lsp.json` 暂不作为 DSH agent 预设或 LSP 服务提供。

# .NET Agent Skills

English | [中文](README.zh-CN.md)

> [!NOTE]
> **Fork notice:** This repository is a fork of the official [dotnet/skills](https://github.com/dotnet/skills)
> repository. All skills, plugins, and tools remain copyright © .NET Team at Microsoft and are
> licensed under the [MIT License](LICENSE). The only change in this fork is an added DeepSeek
> Harness (DSH) packaging layer so the full skill catalog can be installed as a DSH plugin—see the
> [DSH section](#deepseek-harness-dsh) below. For the other installation methods below, replace
> `dotnet/skills` with `flyneth/dotnet-skills` to install this fork. All other content matches upstream.

[![Dashboard](https://github.com/dotnet/skills/actions/workflows/pages/pages-build-deployment/badge.svg)](https://dotnet.github.io/skills/)

This repository contains the .NET team's curated set of portable skills and host-specific custom
agents for coding agents. For information about the Agent Skills standard, see
[agentskills.io](https://agentskills.io).

> [!TIP]
> **Compare skill value:** [Open the Skill Value dashboard](https://dotnet.github.io/skills/)
> See token use, elapsed time, activation, and not-passed rates by plugin, skill,
> executor model, and judge model.

Plugin support is component-specific:

- Skills and MCP servers are the portable component types defined by
  [Agent Plugins 1.0](https://agent-plugins.org/specification).
- Files under `agents/*.agent.md` use GitHub Copilot custom-agent conventions. They are not
  installed as native OpenAI Codex agents.
- Native Codex agents use `.codex/agents/*.toml`. This repository does not currently ship them
  because Codex plugin installation does not place agent files in those discovery locations.

## What's Included

| Plugin | Description |
|--------|-------------|
| [dotnet](plugins/dotnet/) | High-level .NET development skills plus C# language server (LSP) integration for hosts that support it. |
| [dotnet-advanced](plugins/dotnet-advanced/) | Collection of .NET skills for handling specific .NET tasks for special scenarios. |
| [dotnet-data](plugins/dotnet-data/) | Skills for .NET data access and Entity Framework related tasks. |
| [dotnet-diag](plugins/dotnet-diag/) | Skills for .NET performance investigations, debugging, and incident analysis. |
| [dotnet-msbuild](plugins/dotnet-msbuild/) | Comprehensive MSBuild and .NET build skills: failure diagnosis, performance optimization, code quality, and modernization. |
| [dotnet-nuget](plugins/dotnet-nuget/) | NuGet and .NET package management: dependency management and modernization. |
| [dotnet-upgrade](plugins/dotnet-upgrade/) | Skills for migrating and upgrading .NET projects across framework versions, language features, and compatibility targets. |
| [dotnet-maui](plugins/dotnet-maui/) | Skills for .NET MAUI development: environment setup, diagnostics, and troubleshooting. |
| [dotnet-ai](plugins/dotnet-ai/) | AI and ML skills for .NET: technology selection, LLM integration, agentic workflows, RAG pipelines, MCP, and classic ML with ML.NET. |
| [dotnet-template-engine](plugins/dotnet-template-engine/) | .NET Template Engine skills: template discovery, project scaffolding, and template authoring. |
| [dotnet-test](plugins/dotnet-test/) | Skills for running, generating, analyzing, and improving .NET tests: test execution, filtering, platform detection, coverage, testability, and MSTest workflows. |
| [dotnet-test-migration](plugins/dotnet-test-migration/) | Skills and a GitHub Copilot orchestrator agent for migrating .NET test frameworks and platforms: MSTest and xUnit version upgrades, xUnit-to-MSTest conversion, and VSTest to Microsoft.Testing.Platform. |
| [dotnet-aspnetcore](plugins/dotnet-aspnetcore/) | ASP.NET Core web development skills including middleware, endpoints, real-time communication, and API patterns. |
| [dotnet-blazor](plugins/dotnet-blazor/) | Skills for Blazor development: component authoring, interactivity, Aspire integration, and web application patterns. |
| [dotnet-winforms](plugins/dotnet-winforms/) | Skills for Windows Forms development: project setup, UI design, data binding, accessibility, and modern .NET practices. |
| [dotnet11](plugins/dotnet11/) | Skills for new .NET 11 APIs and language features. |

## Agentic Workflows

Reusable GitHub Agentic Workflows are published under
[`agentic-workflows/`](agentic-workflows/). Install the complete collection with
`gh aw add-wizard dotnet/skills/agentic-workflows@main`, or install an individual
package using the command in its README.

## DeepSeek Harness (DSH)

This fork provides an official-specification
[DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/) bundle at the repository
root: `package.json` declares `dsh.bundle`, `cordis.patch.yml` mounts the entry point, and
`index.mjs` bridges the skill packages to `ctx.skills`. The bundle packages all 16 plugins
(90 .NET skills) as one installable DSH bundle.

**Option 1 · npm (recommended)**

```sh
dsh plugin --profile <name> add dotnet-skills
```

`<name>` is the target profile name; the default Web profile uses `--profile web`:

```sh
dsh plugin --profile web add dotnet-skills
```

**Option 2 · dsh-market (one-click install once listed)**

Once listed in the [dsh-market](https://github.com/dsh-market/dsh-market) catalog, open the plugin
market in the Web UI, search for `dotnet-skills`, and install it with one click.

**Option 3 · install directly from this repository (without npm)**

```sh
dsh plugin --profile <name> add github:flyneth/dotnet-skills
```

The same profile rules apply: use `--profile web` for the default Web profile.

- After installation, all skills are available in every profile that lists this bundle;
- Compatibility declaration: `"engines": { "dsh": ">=0.2.0-rc.2" }`;
- Skills are read directly from `plugins/<plugin>/skills/<skill>/SKILL.md` at load time—no snapshot is
  needed, so upstream updates take effect automatically.

**Configure the skill catalog (Web settings page or YAML)**

In the Web UI, open Plugins → `dotnet-skills` → Settings to edit and save these fields directly.
The fields are registered as Schemastery volatile config; saving reloads the `dotnet-skills`
catalog in place without a restart. You can also continue to override the same config in your
profile's `cordis.patch.yml`:

```yaml
- id: dotnet-skills
  config:
    enabledPlugins: [dotnet-test, dotnet-msbuild, dotnet-diag]
    excludedSkills: [dotnet-test-runner]
    compactCatalog: true
    catalogDescriptionMaxLength: 500
    learnMcp: false # optional: set true to enable Microsoft Learn MCP
```

| Field | Default | Meaning |
|---|---|---|
| `enabledPlugins` | `[]` (all) | Only load the listed plugin directory names |
| `excludedSkills` | `[]` | Exact skill names omitted from both the catalog and named loads |
| `compactCatalog` | `true` | Shorten catalog descriptions over the limit; `get()` still returns the full upstream description and body |
| `catalogDescriptionMaxLength` | `500` | Per-skill catalog description cap (integer ≥60), matching the host `tool-skill` default |
| `learnMcp` | `false` | Optionally register Microsoft's hosted Learn MCP server as `microsoft-learn` |

The catalog uses compact summaries by default: only descriptions longer than 500 characters are
shortened. It preserves the intro, primary `USE FOR` / `ALWAYS USE` positive routing, every
`DO NOT USE` exclusion boundary, and other routing hints first, then allocates the remaining
budget across complete comma, semicolon, and colon fragments. Every routing marker is preserved:
output is never cut mid-clause with an appended `…`, and parenthesized or quoted examples are
never split. `get()` always returns the full upstream description and body.

The host `tool-skill` also supports `excludedSkills` and `catalogDescriptionMaxLength` (default
500), and can be overridden under `id: tool-skill` in the same patch. If `enabledPlugins`
contains an unknown directory name, loading fails with a clear error listing the available
plugins; omitting it or using an empty array loads all plugins. See
[docs/DETAIL.md](docs/DETAIL.md) for detailed usage.

For current Microsoft documentation and samples, tick **Microsoft Learn MCP** in the same Settings
page (or set `learnMcp: true`). It is **off by default**; when enabled, the plugin registers the
official hosted `https://learn.microsoft.com/api/mcp` server as `microsoft-learn`, exposing its
tools as `mcp__microsoft-learn__*` without separate MCP configuration or sign-in. Saving the switch
updates registration live. This requires a DSH runtime with the MCP manager and system-prompt
services (current Web profiles include them); without them the switch is harmless and the skill
catalog still works. Disabling the switch withdraws the registration. The guide includes a
[settings screenshot](docs/assets/dotnet-skills-settings-en.png).

## Installation

<details>
<summary><b>Other host installation methods (inherited from upstream: Copilot CLI / Claude Code / VS Code / Cursor / Codex CLI)</b></summary>

Replace `dotnet/skills` with `flyneth/dotnet-skills` in the commands below to install this fork.

### 🚀 Plugins - Copilot CLI / Claude Code

1. Launch Copilot CLI or Claude Code
2. Add the marketplace:
   ```
   /plugin marketplace add dotnet/skills
   ```
3. Install a plugin:
   ```
   /plugin install <plugin>@dotnet-agent-skills
   ```
4. Restart to load the new plugins
5. View available skills:
   ```
   /skills
   ```
6. View available agents:
   ```
   /agents
   ```
7. Update plugin (on demand):
   ```
   /plugin update <plugin>@dotnet-agent-skills
   ```

### VS Code / VS Code Insiders (Preview)

> [!IMPORTANT]  
> VS Code plugin support is a preview feature and subject to change. You may need to enable it first.

```jsonc
// settings.json
{
  "chat.plugins.enabled": true,
  "chat.plugins.marketplaces": ["dotnet/skills"]
}
```

Once configured, type `/plugins` in Copilot Chat or use the `@agentPlugins` filter in Extensions to browse and install plugins from the marketplace.

### Cursor

This repository is a [Cursor plugin marketplace](https://cursor.com/docs/plugins). You can discover and install published plugins directly in Cursor:

1. Open the marketplace panel in Cursor
2. Search for `.NET` or browse [cursor.com/marketplace](https://cursor.com/marketplace)
3. Install the desired plugins

For local development or unpublished changes, import plugins from a local checkout:

1. Copy or symlink your local checkout to `~/.cursor/plugins/local/dotnet-agent-skills`
2. Restart Cursor or run **Developer: Reload Window**

### Codex CLI

Skills in this repository follow the [agentskills.io](https://agentskills.io) open standard
and are compatible with [OpenAI Codex](https://developers.openai.com/codex/skills).

Codex plugin installs expose the skills and any Codex-compatible MCP servers declared by the
plugin. They do not expose the repository's GitHub Copilot `.agent.md` files, their static
handoffs, or host-specific LSP declarations. Use Codex's built-in dynamic subagent delegation
instead. Native Codex custom agents are a separate configuration mechanism documented under
[multi-agent workflows](https://developers.openai.com/codex/multi-agent/). OpenAI
[Agents SDK handoffs](https://openai.github.io/openai-agents-python/handoffs/) are an
application-level transfer between SDK-defined agents; they are separate from both Copilot's
static UI handoff metadata and Codex plugin or custom-agent packaging.

#### Plugin marketplace (recommended)

Codex CLI v0.121.0 and later supports a [plugin marketplace](https://developers.openai.com/codex/plugins).
This repository ships a Codex-native marketplace manifest at `.agents/plugins/marketplace.json`,
so you can register `dotnet/skills` as a marketplace and install plugins from it directly.

1. Add the marketplace:
   ```bash
   codex plugin marketplace add dotnet/skills
   ```
2. Launch Codex and open the plugin browser:
   ```
   /plugins
   ```
3. Browse the `dotnet-agent-skills` tab and install the desired plugins.
4. Update plugins on demand:
   ```bash
   codex plugin marketplace upgrade dotnet-agent-skills
   ```

#### Individual skills

You can also install individual skills using the `skill-installer` CLI with the GitHub URL:

```bash
$ skill-installer install https://github.com/dotnet/skills/tree/main/plugins/<plugin>/skills/<skill-name>
```

</details>

## Microsoft Learn MCP Server

Use the optional [Microsoft Learn MCP Server](https://learn.microsoft.com/en-us/training/support/mcp)
for current Microsoft documentation and code samples. Follow the official
[client-specific installation instructions](https://github.com/MicrosoftDocs/mcp#-installation--getting-started)
to configure it in VSCode, GitHub Copilot CLI, Claude Code, Visual Studio,
Cursor, Codex, or another supported client.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines and how to add a new plugin.

## License

See [LICENSE](LICENSE) for details.

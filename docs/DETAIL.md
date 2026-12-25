# .NET/C# Skills Guide

This bundle bridges 16 plugin packs / 90 `SKILL.md` files from
[dotnet/skills](https://github.com/dotnet/skills) onto DeepSeek Harness `ctx.skills`,
covering .NET development, testing, diagnostics, MSBuild, migrations, MAUI, Blazor,
WinForms, and AI integration.

## How to use

- **Automatic routing**: the model sees the skill catalog each turn and chooses skills
  according to their `USE FOR` / `DO NOT USE` boundaries.
- **Explicit invocation**: type `/<skill-name>` in chat, e.g. `/csharp-expert`,
  `/run-tests`, `/binlog-failure-analysis`.
- Skill bodies are read directly from `plugins/<plugin>/skills/<skill>/SKILL.md`;
  edits to those files take effect without restarting the harness.

## Trim the catalog

Loading 90 skills into every turn costs context. By default the catalog uses **compact
summaries**: only descriptions longer than 500 characters are shortened. A summary keeps
the intro, the primary positive route (`USE FOR`, `ALWAYS USE`, `USE WHEN`, ...), every
`DO NOT USE` / `DO NOT INVOKE` / `STAY DORMANT` exclusion boundary, and Chinese trigger
hints; the remaining budget is shared fairly across complete comma, semicolon, and colon
fragments. Every routing marker is kept, omission only happens between complete fragments,
no clause is cut in half with an appended `…`, and parentheses or quoted examples are never
split. Loading a skill still returns the full upstream description and body.

Open Plugins → `dotnet-skills` → Settings in the Web UI to edit these fields and save them
directly. They are volatile, so saving reloads the catalog live without a restart. You can
also override the same bundle config in your profile's `cordis.patch.yml`:

![dotnet-skills settings in the DSH Web UI](assets/dotnet-skills-settings-en.png)

```yaml
- id: dotnet-skills
  config:
    enabledPlugins: [dotnet-test, dotnet-msbuild, dotnet-diag]
    excludedSkills: [dotnet-test-runner]
    compactCatalog: true
    catalogDescriptionMaxLength: 500
    learnMcp: false # optional; set true to enable Microsoft Learn MCP
```

| Field | Default | Meaning |
|---|---|---|
| `enabledPlugins` | `[]` (all 16) | Only load the listed plugin directory names |
| `excludedSkills` | `[]` | Exact skill names omitted from the catalog and `/<skill-name>` |
| `compactCatalog` | `true` | Shorten long catalog descriptions; `false` keeps upstream text |
| `catalogDescriptionMaxLength` | `500` | Per-skill catalog description cap (integer ≥60) |
| `learnMcp` | `false` | Optionally register Microsoft's hosted Learn MCP server |

The host `tool-skill` also exposes `excludedSkills` and `catalogDescriptionMaxLength`
(default 500). If you raise the description limit, raise both this bundle and
`tool-skill`, otherwise the host still truncates the catalog. Names in `enabledPlugins` /
`excludedSkills` reject leading or trailing whitespace. An unknown `enabledPlugins` entry
fails clearly and lists every available plugin; the Web page validates plugin names and
numeric limits before submitting.

## Optional Microsoft Learn MCP

The `Microsoft Learn MCP` checkbox defaults to **off**. When enabled, the plugin registers
Microsoft's official hosted documentation server at `https://learn.microsoft.com/api/mcp` as
`microsoft-learn` over streamable HTTP. Its tools are exposed as
`mcp__microsoft-learn__*` (for example, documentation search, page fetching, and code
samples) without a separate MCP configuration or sign-in. Tools load on demand by the host's
MCP manager. Saving the switch toggles the registration live.

This option needs a DSH runtime that supplies the MCP manager and system-prompt services
(present in current Web profiles). On a runtime without them, the switch is harmless and the
skill catalog continues to work independently. Disabling it withdraws the server registration
and its model guidance. The plugin only registers the remote server; network access and MCP
tool availability remain controlled by the host.

## Loading and updates

- Parsed `SKILL.md` files are cached by `mtime` and size fingerprint: `list()` / `get()`
  only perform lightweight directory and `stat` checks, and `get()` resolves via
  `candidate.locator` in the in-memory snapshot. Unchanged files are not parsed again.
- Upstream syncs or local edits to `SKILL.md` refresh the affected entries on the next
  query. Catalog descriptions are derived per candidate from the current config, so after
  a settings save (the Web page writes through the Host and `loader/volatile-update`
  invalidates the catalog) the next query applies the new filters and limits immediately.
- A malformed, duplicated, or missing upstream skill is skipped with a warning
  instead of failing the whole bundle mount.

## Known limitations

- Skill bodies are primarily English; some descriptions include Chinese trigger
  phrases, and `/<skill-name>` always works for exact invocation.
- Only `SKILL.md` skills are bridged; upstream `agents/*.agent.md` and `lsp.json`
  are not exposed as DSH agent presets or LSP services.

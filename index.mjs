/**
 * DeepSeek Harness (dsh) bundle entry: registers the skill packs from the
 * github.com/dotnet/skills repository (all plugins) on `ctx.skills`, so the
 * skills ship with the profile instead of having to be copied into a user
 * skill root. The packs themselves are `plugin.json`-shaped, which dsh does
 * not load natively; this wrapper is the native-format bridge for them.
 *
 * There is no snapshot: skills are read straight from `plugins/<plugin>/skills/
 * <skill>/SKILL.md`, so upstream updates flow through without a re-sync step.
 * @module dotnet-skills
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import z from '@deepseek-ai/schemastery'
import { parse as parseYaml } from 'yaml'
import { compactDescription } from './lib/compact-description.mjs'

/** Same rank as packaged dsh skill providers (`BUNDLED_SKILL_RANK` in `@deepseek-ai/dsh-skill`). */
const BUNDLED_SKILL_RANK = 600
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const PROVIDER_NAME = 'dotnet-skills'
/** Matches dsh `tool-skill`'s default 500-char catalog cap; shorter descriptions stay untouched. */
export const DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH = 500
/** Hosted Microsoft Learn MCP server; no sign-in or local executable is required. */
export const LEARN_MCP_SERVER_NAME = 'microsoft-learn'
export const LEARN_MCP_URL = 'https://learn.microsoft.com/api/mcp'
const LEARN_MCP_GUIDANCE = 'Tools named `mcp__microsoft-learn__*` come from Microsoft\'s official Learn documentation '
  + 'server, registered by the dotnet-skills plugin. Use them to find current Microsoft and .NET documentation and '
  + 'official code samples.'
/** Non-empty, no leading or trailing whitespace; names are matched against real directories. */
const NON_BLANK_NAME = /^\S(?:.*\S)?$/u
// The skill packs live in this repository's own `plugins/` tree — no snapshot.
const PLUGINS_ROOT = fileURLToPath(new URL('./plugins/', import.meta.url))

export const name = PROVIDER_NAME
export const inject = ['skills']

/**
 * Schemastery config accepted by Cordis and projected into the Settings form.
 * Every field is volatile so a saved edit reaches the running provider without
 * restarting its fiber.
 *
 * - `enabledPlugins`: plugin directory names to load (empty = all).
 * - `excludedSkills`: exact skill names omitted from catalog and named loads.
 * - `compactCatalog`: shorten long catalog descriptions while preserving
 *   routing clauses; full upstream descriptions remain on loaded skills.
 * - `catalogDescriptionMaxLength`: per-skill catalog description budget.
 * - `learnMcp`: register Microsoft's hosted Learn MCP server while the host
 *   supplies the MCP manager and system prompt services (disabled by default).
 */
export const Config = z.object({
  enabledPlugins: z.array(
    z.string().pattern(NON_BLANK_NAME).description('Plugin directory name (non-empty, no surrounding whitespace)'),
  ).default([]).description('Plugin directory names to load; leave empty to load every plugin.')
    .volatile(),
  excludedSkills: z.array(
    z.string().pattern(NON_BLANK_NAME).description('Exact skill name (non-empty, no surrounding whitespace)'),
  ).default([]).description('Exact skill names omitted from the catalog and named loads.')
    .volatile(),
  compactCatalog: z.boolean().default(true)
    .description('Shorten catalog descriptions longer than the limit while keeping trigger and exclusion routes.')
    .volatile(),
  catalogDescriptionMaxLength: z.number().min(60).step(1).default(DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH)
    .description('Maximum catalog description length in characters (integer, at least 60).')
    .volatile(),
  learnMcp: z.boolean().default(false)
    .description('Register Microsoft Learn MCP (remote streamable HTTP) without sign-in when DSH provides MCP manager.')
    .volatile(),
})

/** Read one config field from either Cordis' live volatile ref or a plain programmatic value. */
function configValue(raw, key, fallback) {
  const field = raw?.[key]
  const value = field !== null && typeof field === 'object' && typeof field.get === 'function'
    ? field.get()
    : field
  return value ?? fallback
}

/** Resolve the current settings from live volatile config fields. */
function readSettings(raw, logger) {
  return {
    enabledPlugins: new Set(configValue(raw, 'enabledPlugins', [])),
    excludedSkills: new Set(configValue(raw, 'excludedSkills', [])),
    compactCatalog: configValue(raw, 'compactCatalog', true),
    catalogDescriptionMaxLength: configValue(raw, 'catalogDescriptionMaxLength', DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH),
    learnMcp: configValue(raw, 'learnMcp', false),
    logger,
  }
}

/**
 * Register the packaged skill directory as one `ctx.skills` provider.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {ReturnType<typeof Config['~standard']['validate']> extends { value: infer T } ? T : never} [rawConfig]
 */
export function apply(ctx, rawConfig = {}) {
  const settings = readSettings(rawConfig, ctx.logger)
  const initial = loadSkillsSync(settings)
  // Fail loudly at mount time rather than serving an empty catalog later.
  if (initial.skills.length === 0) {
    throw new Error(`dotnet-skills: no SKILL.md bundles found under ${PLUGINS_ROOT}`)
  }
  const cache = createCache(initial)
  ctx.skills.registerProvider((control) => {
    // A saved form edit updates the volatile refs in place; invalidate the
    // Host catalog so the next list/get reads the new selection and budgets.
    ctx.on?.('loader/volatile-update', () => {
      control?.invalidate?.()
    })
    return {
      name: PROVIDER_NAME,
      async list(options) {
        options?.signal?.throwIfAborted()
        const state = await loadSkills(readSettings(rawConfig, ctx.logger), cache, options?.signal)
        options?.signal?.throwIfAborted()
        return state.candidates
      },
      async get(candidate, options) {
        options?.signal?.throwIfAborted()
        const state = await loadSkills(readSettings(rawConfig, ctx.logger), cache, options?.signal)
        // Prefer the exact locator; fall back to name for custom candidates.
        const skill = state.byLocator.get(candidate.locator) ?? state.byName.get(candidate.name)
        return skill === undefined ? undefined : toDefinition(skill)
      },
    }
  })
  registerLearnMcp(ctx, rawConfig)
}

/**
 * Register (or withdraw) the hosted Microsoft Learn server on demand. The
 * nested injection stays dormant on hosts without the MCP manager, so the
 * skills provider keeps working; saving the volatile switch registers or
 * unregisters the server live without remounting the dotnet-skills plugin.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, any>} rawConfig
 */
function registerLearnMcp(ctx, rawConfig) {
  if (typeof ctx.inject !== 'function') return
  let reconcile
  ctx.inject(['mcpManager', 'systemPrompt'], (scope) => {
    let disposeServer
    let disposeGuidance
    let applied
    function withdraw() {
      disposeGuidance?.()
      disposeGuidance = undefined
      disposeServer?.()
      disposeServer = undefined
    }
    reconcile = () => {
      const enabled = configValue(rawConfig, 'learnMcp', false) === true
      if (enabled === applied) return
      withdraw()
      applied = enabled
      if (!enabled) return
      try {
        disposeServer = scope.mcpManager.register(LEARN_MCP_SERVER_NAME, {
          transport: 'streamable-http',
          url: LEARN_MCP_URL,
          toolLoading: 'on-demand',
        })
        disposeGuidance = scope.systemPrompt.section({
          name: LEARN_MCP_SERVER_NAME,
          order: scope.systemPrompt.getSectionOrder('MCP_SERVERS'),
          text: LEARN_MCP_GUIDANCE,
        })
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        ctx.logger?.warn?.(`dotnet-skills: Microsoft Learn MCP was not registered: ${reason}`)
        withdraw()
      }
    }
    scope.effect(() => {
      reconcile()
      return withdraw
    }, 'dotnet-skills: Microsoft Learn MCP')
  })
  ctx.on?.('loader/volatile-update', () => reconcile?.())
}

function createCache(snapshot) {
  return { ...snapshot, parsed: new Map() }
}

/** Directory names that can satisfy `enabledPlugins`, read once per process. */
let availablePlugins
function availablePluginNames() {
  if (availablePlugins === undefined) {
    availablePlugins = readdirSync(PLUGINS_ROOT, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
      .map(entry => entry.name)
      .sort()
  }
  return availablePlugins
}

/** Reject typos in `enabledPlugins` by name instead of silently serving an empty catalog. */
function assertKnownPlugins(settings) {
  if (settings.enabledPlugins.size === 0) return
  const available = availablePluginNames()
  const known = new Set(available)
  const unknown = [...settings.enabledPlugins].filter(plugin => !known.has(plugin))
  if (unknown.length > 0) {
    throw new Error(
      `dotnet-skills: unknown plugin(s) in enabledPlugins: ${unknown.join(', ')}. `
      + `Available plugins: ${available.join(', ')}`,
    )
  }
}

/** Settings that change which files or skill definitions the cache represents. */
function settingsSignature(settings) {
  return JSON.stringify([
    [...settings.enabledPlugins].sort(),
    [...settings.excludedSkills].sort(),
    settings.compactCatalog,
    settings.catalogDescriptionMaxLength,
  ])
}

/**
 * Refresh the skill catalog only when the discovered SKILL.md set changed.
 * Directory reads + `stat` are cheap; YAML parsing and file reads happen only
 * for new or modified files, so repeated `list()`/`get()` calls stay fast while
 * edits to upstream skill bodies are still picked up without a restart.
 * @param {AbortSignal} [signal]
 */
async function loadSkills(settings, cache, signal) {
  assertKnownPlugins(settings)
  const files = await discoverFiles(settings, signal)
  const signature = settingsSignature(settings) + '|'
    + files.map(file => `${file.skillFile}:${file.mtimeMs}:${file.size}`).join('|')
  if (signature === cache.signature) return cache

  const skills = []
  const parsed = new Map()
  for (const file of files) {
    signal?.throwIfAborted()
    const cached = cache.parsed.get(file.skillFile)
    const reusable = cached && cached.mtimeMs === file.mtimeMs && cached.size === file.size
    const skill = reusable
      ? (settings.excludedSkills.has(cached.skill.name) ? undefined : cached.skill)
      : parseSkill(await readFile(file.skillFile, 'utf8'), file.directory, file.skillFile, settings)
    if (skill === undefined) continue
    parsed.set(file.skillFile, { mtimeMs: file.mtimeMs, size: file.size, skill })
    skills.push(skill)
  }
  return replaceCache(cache, signature, skills, parsed, settings)
}

function loadSkillsSync(settings) {
  assertKnownPlugins(settings)
  const files = discoverFilesSync(settings)
  const signature = settingsSignature(settings) + '|'
    + files.map(file => `${file.skillFile}:${file.mtimeMs}:${file.size}`).join('|')
  const skills = []
  const parsed = new Map()
  for (const file of files) {
    const skill = parseSkill(readFileSync(file.skillFile, 'utf8'), file.directory, file.skillFile, settings)
    if (skill === undefined) continue
    parsed.set(file.skillFile, { mtimeMs: file.mtimeMs, size: file.size, skill })
    skills.push(skill)
  }
  const sorted = sortSkills(skills, settings)
  return snapshot(signature, sorted, parsed, settings)
}

function replaceCache(cache, signature, skills, parsed, settings) {
  const next = snapshot(signature, sortSkills(skills, settings), parsed, settings)
  Object.assign(cache, next)
  return cache
}

function snapshot(signature, skills, parsed, settings) {
  return {
    signature,
    skills,
    candidates: skills.map(skill => toCandidate(skill, settings)),
    byName: new Map(skills.map(skill => [skill.name, skill])),
    byLocator: new Map(skills.map(skill => [skill.locator, skill])),
    parsed,
  }
}

/** Discover every `<plugin>/skills/<skill>/SKILL.md` file with a cheap stat fingerprint. */
async function discoverFiles(settings, signal) {
  const plugins = await readdir(PLUGINS_ROOT, { withFileTypes: true })
  const files = []
  for (const plugin of plugins) {
    if (!plugin.isDirectory() || !isPluginEnabled(plugin.name, settings)) continue
    signal?.throwIfAborted()
    files.push(...(await readPluginSkills(join(PLUGINS_ROOT, plugin.name), signal)))
  }
  return files.sort(compareFiles)
}

function discoverFilesSync(settings) {
  const plugins = readdirSync(PLUGINS_ROOT, { withFileTypes: true })
  const files = []
  for (const plugin of plugins) {
    if (!plugin.isDirectory() || !isPluginEnabled(plugin.name, settings)) continue
    files.push(...readPluginSkillsSync(join(PLUGINS_ROOT, plugin.name)))
  }
  return files.sort(compareFiles)
}

function compareFiles(left, right) {
  return left.skillFile < right.skillFile ? -1 : left.skillFile > right.skillFile ? 1 : 0
}

function isPluginEnabled(plugin, settings) {
  return settings.enabledPlugins.size === 0 || settings.enabledPlugins.has(plugin)
}

/**
 * Read every `<skill>/SKILL.md` bundle under one plugin's `skills/` directory.
 * Missing `skills/` directories and entries without a regular SKILL.md are
 * skipped, not fatal, so upstream plugin-layout changes cannot break the mount.
 * @param {string} pluginDir - the plugin directory under `plugins/`.
 * @param {AbortSignal} [signal]
 */
async function readPluginSkills(pluginDir, signal) {
  const skillsRoot = join(pluginDir, 'skills')
  let entries
  try {
    entries = await readdir(skillsRoot, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return []
    throw error
  }
  const files = []
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
    signal?.throwIfAborted()
    const directory = join(skillsRoot, entry.name)
    const skillFile = join(directory, 'SKILL.md')
    try {
      const info = await stat(skillFile)
      if (!info.isFile()) continue
      files.push({ directory, skillFile, mtimeMs: info.mtimeMs, size: info.size })
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') continue
      throw error
    }
  }
  return files
}

function readPluginSkillsSync(pluginDir) {
  const skillsRoot = join(pluginDir, 'skills')
  let entries
  try {
    entries = readdirSync(skillsRoot, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return []
    throw error
  }
  const files = []
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
    const directory = join(skillsRoot, entry.name)
    const skillFile = join(directory, 'SKILL.md')
    try {
      const info = statSync(skillFile)
      if (!info.isFile()) continue
      files.push({ directory, skillFile, mtimeMs: info.mtimeMs, size: info.size })
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') continue
      throw error
    }
  }
  return files
}

/**
 * Parse one SKILL.md into the shape `ctx.skills` candidates and definitions
 * are projected from. Invalid or excluded skills return `undefined` so one
 * bad upstream file cannot take down the whole catalog.
 * @param {string} raw - the file contents.
 * @param {string} directory - the skill bundle directory, used as its resource base.
 * @param {string} skillFile - the absolute SKILL.md path.
 */
function parseSkill(raw, directory, skillFile, settings) {
  let parsed
  try {
    parsed = parseFrontmatter(raw)
  } catch (error) {
    warn(settings, `skipping ${skillFile}: invalid YAML frontmatter (${error.message})`)
    return undefined
  }
  if (parsed === undefined) {
    warn(settings, `skipping ${skillFile}: missing YAML frontmatter`)
    return undefined
  }
  const skillName = stringField(parsed.data, 'name')
  const description = stringField(parsed.data, 'description')
  if (skillName === undefined || description === undefined) {
    warn(settings, `skipping ${skillFile}: frontmatter requires name and description`)
    return undefined
  }
  if (!SKILL_NAME.test(skillName)) {
    warn(settings, `skipping ${skillFile}: invalid skill name "${skillName}"`)
    return undefined
  }
  if (settings.excludedSkills.has(skillName)) return undefined
  let invocation
  try {
    invocation = parseInvocationPolicy(parsed.data)
  } catch (error) {
    warn(settings, `skipping ${skillFile}: ${error.message}`)
    return undefined
  }
  return {
    name: skillName,
    description,
    whenToUse: stringField(parsed.data, 'whenToUse'),
    metadata: isPlainObject(parsed.data.metadata) ? parsed.data.metadata : undefined,
    invocation,
    provider: PROVIDER_NAME,
    source: 'bundled',
    resourceBase: { kind: 'directory', path: directory },
    rank: BUNDLED_SKILL_RANK,
    locator: skillFile,
    path: skillFile,
    content: parsed.body.trim(),
  }
}

function warn(settings, message) {
  if (settings.logger?.warn) settings.logger.warn(`dotnet-skills: ${message}`)
}

function parseInvocationPolicy(data) {
  const disableModelInvocation = frontmatterBoolean(data, 'disable-model-invocation')
  const userInvocable = frontmatterBoolean(data, 'user-invocable')
  return {
    modelInvocable: disableModelInvocation !== true,
    userInvocable: userInvocable !== false,
  }
}

/** Match dsh `skill-filesystem` frontmatter boolean coercion. */
function frontmatterBoolean(data, key) {
  if (!Object.hasOwn(data, key)) return undefined
  const value = data[key]
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1') return true
  if (value === 0 || value === '0') return false
  if (typeof value === 'string') {
    switch (value.toLowerCase()) {
      case 'true': case 'yes': case 'on': return true
      case 'false': case 'no': case 'off': return false
    }
  }
  throw new TypeError(`frontmatter field "${key}" must be a boolean`)
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sortSkills(skills, settings) {
  const names = new Set()
  const unique = []
  for (const skill of skills) {
    if (names.has(skill.name)) {
      warn(settings, `skipping duplicate skill name "${skill.name}" (${skill.locator})`)
      continue
    }
    names.add(skill.name)
    unique.push(skill)
  }
  return unique.sort((left, right) => left.name.localeCompare(right.name))
}

function toCandidate(skill, settings) {
  const catalogDescription = settings.compactCatalog
    ? compactDescription(skill.description, settings.catalogDescriptionMaxLength)
    : skill.description
  return {
    name: skill.name,
    description: catalogDescription,
    ...skill.whenToUse !== undefined ? { whenToUse: skill.whenToUse } : {},
    ...skill.metadata !== undefined ? { metadata: skill.metadata } : {},
    invocation: skill.invocation,
    provider: skill.provider,
    source: skill.source,
    resourceBase: skill.resourceBase,
    rank: skill.rank,
    locator: skill.locator,
    path: skill.path,
  }
}

function toDefinition(skill) {
  return {
    name: skill.name,
    description: skill.description,
    ...skill.whenToUse !== undefined ? { whenToUse: skill.whenToUse } : {},
    ...skill.metadata !== undefined ? { metadata: skill.metadata } : {},
    invocation: skill.invocation,
    provider: skill.provider,
    source: skill.source,
    resourceBase: skill.resourceBase,
    path: skill.path,
    content: skill.content,
  }
}

/**
 * Split a leading `---` fenced YAML block from the Markdown body.
 * @param {string} raw
 * @returns {{ data: Record<string, unknown>, body: string } | undefined}
 */
function parseFrontmatter(raw) {
  const firstLineEnd = raw.indexOf('\n')
  if (firstLineEnd < 0) return undefined
  if (raw.slice(0, firstLineEnd).replace(/\r$/, '') !== '---') return undefined
  const start = firstLineEnd + 1
  const closing = findClosingFrontmatter(raw, start)
  if (closing === undefined) return undefined
  const parsed = parseYaml(raw.slice(start, closing.start))
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined
  return { data: parsed, body: raw.slice(closing.bodyStart) }
}

function findClosingFrontmatter(raw, start) {
  let lineStart = start
  while (lineStart <= raw.length) {
    const nextNewline = raw.indexOf('\n', lineStart)
    const lineEnd = nextNewline < 0 ? raw.length : nextNewline
    if (raw.slice(lineStart, lineEnd).replace(/\r$/, '') === '---') {
      return { start: lineStart, bodyStart: nextNewline < 0 ? raw.length : nextNewline + 1 }
    }
    if (nextNewline < 0) return undefined
    lineStart = nextNewline + 1
  }
}

function stringField(data, key) {
  const value = data[key]
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

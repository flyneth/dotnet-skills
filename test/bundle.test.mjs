import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { parse as parseYaml } from 'yaml'
import vm from 'node:vm'

import {
  compactDescription,
  clauseFragments,
  splitClauses,
  routingKind,
} from '../lib/compact-description.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const PLUGINS_ROOT = join(ROOT, 'plugins')
const MARKERS = [
  'ALWAYS USE', 'MUST USE', 'DO NOT USE', 'DO NOT INVOKE', 'STAY DORMANT',
  'USE ONLY WHEN', 'USE ONLY FOR', 'USE FOR', 'USE WHENEVER', 'USE WHEN',
  'ACTIVATION PREREQUISITE', 'TRIGGER ON', 'INVOKES', '中文触发',
]
const MARKER_GLOBAL = new RegExp(MARKERS.join('|'), 'g')
const POSITIVE = /(?:ALWAYS USE|MUST USE|USE FOR|USE WHENEVER|USE WHEN|USE ONLY WHEN|USE ONLY FOR|ACTIVATION PREREQUISITE|TRIGGER ON|中文触发)/
const EXCLUSION = /(?:DO NOT USE|DO NOT INVOKE|STAY DORMANT)/

/** Read every upstream SKILL.md fixture exactly as the provider does. */
function readSkills() {
  const skills = []
  for (const plugin of readdirSync(PLUGINS_ROOT, { withFileTypes: true })) {
    if (!plugin.isDirectory() || plugin.name.startsWith('.')) continue
    let entries
    try {
      entries = readdirSync(join(PLUGINS_ROOT, plugin.name, 'skills'), { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const skillFile = join(PLUGINS_ROOT, plugin.name, 'skills', entry.name, 'SKILL.md')
      let raw
      try {
        raw = readFileSync(skillFile, 'utf8')
      } catch {
        continue
      }
      const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
      if (!match) continue
      const data = parseYaml(match[1])
      if (typeof data?.name !== 'string' || typeof data?.description !== 'string') continue
      skills.push({
        name: data.name,
        plugin: plugin.name,
        directory: entry.name,
        skillFile,
        rawDescription: data.description,
        description: data.description.replace(/\s+/g, ' ').trim(),
        body: raw.slice(raw.indexOf('\n---', 4) + 4).trim(),
      })
    }
  }
  return skills
}

const skills = readSkills()
const indexHook = await import('./resolve-deps.mjs')
void indexHook
const {
  apply,
  Config,
  DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH,
  name,
} = await import('../index.mjs')

/** Build a fake Cordis context that records registrations and lifecycle hooks. */
function harness(config = {}) {
  let provider
  let invalidations = 0
  const events = new Map()
  const logs = { warn: [], error: [] }
  const ctx = {
    logger: { warn: message => logs.warn.push(message), error: message => logs.error.push(message) },
    on(event, listener) {
      const list = events.get(event) ?? []
      list.push(listener)
      events.set(event, list)
      return () => {}
    },
    skills: {
      registerProvider(create) {
        provider = create({ invalidate() { invalidations++ } })
        return () => {}
      },
    },
  }
  apply(ctx, config)
  return {
    provider,
    logs,
    invalidations: () => invalidations,
    update() {
      invalidations = 0
      for (const listener of events.get('loader/volatile-update') ?? []) listener()
      return invalidations
    },
  }
}

/** Mutable volatile-style config refs for live update tests. */
function liveConfig(initial = {}) {
  const state = {
    enabledPlugins: initial.enabledPlugins ?? [],
    excludedSkills: initial.excludedSkills ?? [],
    compactCatalog: initial.compactCatalog ?? true,
    catalogDescriptionMaxLength: initial.catalogDescriptionMaxLength ?? 500,
    learnMcp: initial.learnMcp ?? false,
  }
  const config = {}
  for (const key of Object.keys(state)) config[key] = { get: () => state[key] }
  return { config, state }
}

/**
 * Cordis-shaped double for the optional Learn MCP injection: the nested
 * callback only runs once the host provides both services, and the returned
 * effect cleanup mirrors unloading the plugin.
 */
function learnMcpHarness(initial = {}, options = {}) {
  let provider
  const logs = { warn: [], error: [] }
  const events = new Map()
  const server = { current: undefined, registrations: 0 }
  const sections = new Map()
  let pending
  let cleanup
  let available = options.available !== false

  function attach() {
    const callback = pending
    pending = undefined
    if (callback === undefined) return
    const scope = {
      mcpManager: {
        register(name, entry) {
          if (options.registerError !== undefined) throw options.registerError
          if (server.current !== undefined) throw new Error('duplicate registration')
          const record = { name, entry }
          server.current = record
          server.registrations++
          return () => {
            if (server.current === record) server.current = undefined
          }
        },
      },
      systemPrompt: {
        getSectionOrder(group) {
          assert.equal(group, 'MCP_SERVERS')
          return 42
        },
        section(spec) {
          if (options.sectionError !== undefined) throw options.sectionError
          const record = { ...spec }
          sections.set(spec.name, record)
          return () => {
            if (sections.get(spec.name) === record) sections.delete(spec.name)
          }
        },
      },
      effect(callback, label) {
        assert.equal(label, 'dotnet-skills: Microsoft Learn MCP')
        cleanup = callback()
        return cleanup
      },
    }
    callback(scope)
  }

  const ctx = {
    logger: { warn: message => logs.warn.push(message), error: message => logs.error.push(message) },
    on(event, listener) {
      const list = events.get(event) ?? []
      list.push(listener)
      events.set(event, list)
      return () => {}
    },
    skills: {
      registerProvider(create) {
        provider = create({ invalidate() {} })
        return () => {}
      },
    },
    inject(dependencies, callback) {
      assert.deepEqual(dependencies, ['mcpManager', 'systemPrompt'])
      pending = callback
      if (available) attach()
      return () => {}
    },
  }
  apply(ctx, initial)
  return {
    provider,
    logs,
    server,
    sections,
    update() {
      for (const listener of events.get('loader/volatile-update') ?? []) listener()
    },
    provideServices() {
      available = true
      attach()
    },
    dispose() {
      cleanup?.()
    },
  }
}

test('compact: the default catalog limit matches the documented 500 characters', () => {
  assert.equal(DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH, 500)
  const schema = Config({})
  assert.equal(schema.catalogDescriptionMaxLength.get(), 500)
})

test('compact: every upstream skill fits 500 and keeps every routing marker', () => {
  assert.ok(skills.length > 0)
  let compacted = 0
  for (const skill of skills) {
    const output = compactDescription(skill.description, 500)
    assert.ok(output.length > 0, skill.name)
    assert.ok(output.length <= 500, `${skill.name}: ${output.length} > 500`)
    if (skill.description.length <= 500) {
      assert.equal(output, skill.description, `${skill.name} fits and must be untouched`)
      continue
    }
    compacted++
    assert.doesNotMatch(output, /…/, `${skill.name} must not append an ellipsis`)
    assert.doesNotMatch(output, /[,;:，；：、]$/, `${skill.name} ends with dangling separator`)
    assert.doesNotMatch(output, /\s$/, `${skill.name} ends with whitespace`)
    const fullTokens = new Set(skill.description.match(MARKER_GLOBAL) ?? [])
    for (const token of fullTokens) {
      assert.ok(output.includes(token), `${skill.name}: lost routing marker ${token}`)
    }
    if (POSITIVE.test(skill.description)) {
      assert.match(output, POSITIVE, `${skill.name}: positive routing missing`)
    }
    if (EXCLUSION.test(skill.description)) {
      assert.match(output, EXCLUSION, `${skill.name}: exclusion routing missing`)
    }
  }
  assert.ok(compacted > 0, 'fixture must exercise compaction')
})

test('compact: sentence splitting keeps markers at sentence start and mid-sentence', () => {
  const clauses = splitClauses('Intro sentence. USE FOR: alpha; beta. DO NOT USE FOR: gamma. 中文触发:测试。')
  assert.deepEqual(clauses, [
    'Intro sentence.',
    'USE FOR: alpha; beta.',
    'DO NOT USE FOR: gamma.',
    '中文触发:测试。',
  ])
  assert.deepEqual(
    splitClauses('USE FOR: alpha, beta; DO NOT USE FOR: gamma.'),
    ['USE FOR: alpha, beta;', 'DO NOT USE FOR: gamma.'],
  )
  assert.equal(routingKind('USE FOR: x'), 'use')
  assert.equal(routingKind('DO NOT USE FOR: x'), 'exclusion')
  assert.equal(routingKind('INVOKES: a script'), 'hint')
  assert.equal(routingKind('Plain intro.'), 'other')
})

test('compact: fragments never cut parentheses, brackets, quoted examples, or chains', () => {
  const fragments = clauseFragments('USE FOR: "a, b", calling Foo(x, y), [z, w], and more')
  assert.deepEqual(fragments, [
    'USE FOR: "a, b",',
    'calling Foo(x, y),',
    '[z, w],',
    'and more',
  ])
  assert.match(fragments[0], /^USE FOR:/)
  const clauses = splitClauses('Intro. USE FOR: alpha, beta, gamma, delta, epsilon. DO NOT USE FOR: zeta, eta.')
  assert.deepEqual(clauses, ['Intro.', 'USE FOR: alpha, beta, gamma, delta, epsilon.', 'DO NOT USE FOR: zeta, eta.'])
  const small = compactDescription(clauses.join(' '), 90)
  assert.ok(small.length <= 90)
  assert.doesNotMatch(small, /…/)
  for (const char of ['(', ')', '[', ']', '（', '）']) {
    assert.equal(small.split(char).length, clauses.join(' ').split(char).length, char)
  }
})

test('compact: hard descriptions fit and preserve both sides of their boundary', () => {
  const hard = skills.filter(skill => skill.description.length > 500)
  assert.ok(hard.length > 0)
  for (const skill of hard) {
    const output = compactDescription(skill.description, 500)
    assert.ok(output.length <= 500)
    assert.doesNotMatch(output, /…/)
    // Quoted examples may be omitted whole by the budget, but a quote is never
    // opened without its closing partner in the kept prefix.
    assert.equal((output.match(/"/g) ?? []).length % 2, 0, `${skill.name}: unbalanced quotes`)
    assert.equal((output.match(/\(/g) ?? []).length, (output.match(/\)/g) ?? []).length, `${skill.name}: unbalanced parentheses`)
  }
  const processApi = skills.find(skill => skill.name === 'process-api-net11')
  const processSummary = compactDescription(processApi.description, 500)
  assert.match(processSummary, /USE FOR:/)
  assert.match(processSummary, /DO NOT USE FOR:/)
  assert.match(processSummary, /中文触发:/)
})

test('compact: works for small limits without returning an ellipsis', () => {
  const hard = skills.find(skill => skill.name === 'test-authoring')
  const output = compactDescription(hard.description, 90)
  assert.ok(output.length <= 90)
  assert.ok(output.length > 0)
  assert.doesNotMatch(output, /…/)
})

test('Config: defaults, accepted values, and volatile refs', () => {
  const defaults = Config({})
  assert.deepEqual(defaults.enabledPlugins.get(), [])
  assert.deepEqual(defaults.excludedSkills.get(), [])
  assert.equal(defaults.compactCatalog.get(), true)
  assert.equal(defaults.catalogDescriptionMaxLength.get(), 500)
  assert.equal(defaults.learnMcp.get(), false)

  const configured = Config({
    enabledPlugins: ['dotnet-test'],
    excludedSkills: ['test-authoring'],
    compactCatalog: false,
    catalogDescriptionMaxLength: 600,
    learnMcp: true,
  })
  assert.deepEqual(configured.enabledPlugins.get(), ['dotnet-test'])
  assert.deepEqual(configured.excludedSkills.get(), ['test-authoring'])
  assert.equal(configured.compactCatalog.get(), false)
  assert.equal(configured.catalogDescriptionMaxLength.get(), 600)
  assert.equal(configured.learnMcp.get(), true)

  const standard = Config['~standard'].validate({ catalogDescriptionMaxLength: 420 })
  assert.equal(standard.issues, undefined)
  assert.equal(standard.value.catalogDescriptionMaxLength.get(), 420)
})

test('Config: rejects untrimmed names, wrong types, and out-of-range limits', () => {
  const invalid = [
    { enabledPlugins: 'dotnet' },
    { enabledPlugins: [42] },
    { enabledPlugins: [' dotnet-test'] },
    { enabledPlugins: ['dotnet-test '] },
    { enabledPlugins: [''] },
    { enabledPlugins: ['   '] },
    { excludedSkills: [' test-authoring'] },
    { excludedSkills: ['test-authoring '] },
    { excludedSkills: [''] },
    { compactCatalog: 'yes' },
    { compactCatalog: 1 },
    { learnMcp: 'true' },
    { catalogDescriptionMaxLength: '500' },
    { catalogDescriptionMaxLength: 59 },
    { catalogDescriptionMaxLength: 60.5 },
    { catalogDescriptionMaxLength: Number.NaN },
  ]
  for (const value of invalid) {
    assert.throws(() => Config(value), Error, `expected rejection for ${JSON.stringify(value)}`)
    const standard = Config['~standard'].validate(value)
    assert.ok(Array.isArray(standard.issues) && standard.issues.length > 0, JSON.stringify(value))
  }
  assert.throws(() => Config({ catalogDescriptionMaxLength: 59 }), />= 60|60/)
  assert.throws(() => Config({ enabledPlugins: [' dotnet'] }), /match regexp/)
})

test('Learn MCP: off by default; live enable/disable registers and withdraws both contributions', async () => {
  const { config, state } = liveConfig()
  const h = learnMcpHarness(config)
  assert.equal(h.server.current, undefined)
  assert.equal(h.sections.size, 0)

  state.learnMcp = true
  h.update()
  assert.deepEqual(h.server.current, {
    name: 'microsoft-learn',
    entry: {
      transport: 'streamable-http',
      url: 'https://learn.microsoft.com/api/mcp',
      toolLoading: 'on-demand',
    },
  })
  assert.equal(h.server.registrations, 1)
  assert.deepEqual(h.sections.get('microsoft-learn'), {
    name: 'microsoft-learn',
    order: 42,
    text: 'Tools named `mcp__microsoft-learn__*` come from Microsoft\'s official Learn documentation server, '
      + 'registered by the dotnet-skills plugin. Use them to find current Microsoft and .NET documentation and '
      + 'official code samples.',
  })

  state.catalogDescriptionMaxLength = 650
  h.update()
  assert.equal(h.server.registrations, 1, 'unrelated config changes must not re-register the server')

  state.learnMcp = false
  h.update()
  assert.equal(h.server.current, undefined)
  assert.equal(h.sections.size, 0)

  state.learnMcp = true
  h.update()
  assert.equal(h.server.registrations, 2)
  h.dispose()
  assert.equal(h.server.current, undefined)
  assert.equal(h.sections.size, 0)
  assert.deepEqual(h.logs, { warn: [], error: [] })
})

test('Learn MCP: unavailable services do not break skills; registration failures withdraw safely', async () => {
  const { config } = liveConfig({ learnMcp: true })
  const delayed = learnMcpHarness(config, { available: false })
  assert.equal(delayed.server.current, undefined)
  assert.ok((await delayed.provider.list()).length > 0)
  delayed.provideServices()
  assert.equal(delayed.server.current?.name, 'microsoft-learn')
  delayed.dispose()

  for (const options of [
    { registerError: new Error('learn server failed') },
    { sectionError: new Error('prompt section failed') },
  ]) {
    const failing = learnMcpHarness(config, options)
    assert.equal(failing.server.current, undefined)
    assert.equal(failing.sections.size, 0)
    assert.equal(failing.logs.warn.length, 1)
    assert.match(failing.logs.warn[0], /dotnet-skills: Microsoft Learn MCP was not registered: /)
    assert.ok((await failing.provider.list()).length > 0)
    failing.dispose()
  }
})

test('apply: default catalog contains every fixture skill and descriptions fit', async () => {
  const { provider } = harness({})
  const candidates = await provider.list()
  assert.equal(name, 'dotnet-skills')
  assert.equal(candidates.length, skills.length)
  for (const candidate of candidates) {
    assert.ok(candidate.description.length > 0, candidate.name)
    assert.ok(candidate.description.length <= 500, `${candidate.name}: ${candidate.description.length}`)
  }
})

test('apply: get returns the full upstream description and content', async () => {
  const { provider } = harness({})
  const candidates = await provider.list()
  const candidate = candidates.find(item => item.name === 'test-authoring')
  assert.ok(candidate)
  assert.ok(candidate.description.length <= 500)
  const definition = await provider.get(candidate)
  assert.equal(definition.name, 'test-authoring')
  assert.ok(definition.description.length > 500, `full description was ${definition.description.length}`)
  assert.match(definition.description, /ALWAYS USE/)
  assert.match(definition.description, /DO NOT USE/)
  assert.ok(definition.content.length > 100)
  assert.equal(definition.provider, 'dotnet-skills')
  assert.equal(definition.source, 'bundled')
})

test('apply: compactCatalog=false returns full descriptions; custom limits are enforced', async () => {
  const full = harness({ compactCatalog: false })
  const fullCandidates = await full.provider.list()
  const fullAuthoring = fullCandidates.find(item => item.name === 'test-authoring')
  assert.ok(fullAuthoring.description.length > 500)

  const tight = harness({ catalogDescriptionMaxLength: 300 })
  const tightCandidates = await tight.provider.list()
  for (const candidate of tightCandidates) {
    assert.ok(candidate.description.length <= 300, `${candidate.name}: ${candidate.description.length}`)
  }
  const defaultState = harness({})
  const defaultAuthoring = (await defaultState.provider.list()).find(item => item.name === 'test-authoring')
  const tightAuthoring = tightCandidates.find(item => item.name === 'test-authoring')
  assert.ok(tightAuthoring.description.length <= 300)
  assert.ok(defaultAuthoring.description.length <= 500)
  assert.ok(defaultAuthoring.description.length > tightAuthoring.description.length)
})

test('apply: enabledPlugins and excludedSkills filter list and get', async () => {
  const { provider } = harness({ enabledPlugins: ['dotnet-test'] })
  const candidates = await provider.list()
  const expected = skills.filter(skill => skill.plugin === 'dotnet-test')
  assert.equal(candidates.length, expected.length)
  assert.ok(candidates.length > 0)
  for (const candidate of candidates) {
    assert.ok(expected.some(skill => skill.name === candidate.name), candidate.name)
  }

  const filtered = harness({ enabledPlugins: ['dotnet-test'], excludedSkills: ['dotnet-test-runner'] })
  const filteredCandidates = await filtered.provider.list()
  assert.ok(!filteredCandidates.some(item => item.name === 'dotnet-test-runner'))
  const excluded = skills.find(skill => skill.name === 'dotnet-test-runner')
  const got = await filtered.provider.get({
    name: 'dotnet-test-runner',
    locator: excluded.skillFile,
  })
  assert.equal(got, undefined)
})

test('apply: unknown enabledPlugins fail clearly with available names', () => {
  assert.throws(
    () => harness({ enabledPlugins: ['dotnet-testt', 'dotnet-test'] }),
    error => {
      assert.match(error.message, /unknown plugin\(s\) in enabledPlugins: dotnet-testt/)
      assert.match(error.message, /Available plugins: .*dotnet-test/)
      return true
    },
  )
})

test('apply: live volatile config changes invalidate and reload the catalog', async () => {
  const { config, state } = liveConfig()
  const { provider, update } = harness(config)
  const initial = await provider.list()
  assert.equal(initial.length, skills.length)

  state.enabledPlugins = ['dotnet-test']
  assert.equal(update(), 1)
  const narrowed = await provider.list()
  assert.equal(narrowed.length, skills.filter(skill => skill.plugin === 'dotnet-test').length)

  state.excludedSkills = ['test-authoring']
  update()
  const withoutAuthoring = await provider.list()
  assert.ok(!withoutAuthoring.some(item => item.name === 'test-authoring'))

  state.excludedSkills = []
  state.enabledPlugins = []
  update()
  const restored = await provider.list()
  assert.equal(restored.length, skills.length)
  assert.ok(restored.some(item => item.name === 'test-authoring'))

  state.compactCatalog = false
  update()
  const full = await provider.list()
  const authoringFull = full.find(item => item.name === 'test-authoring')
  assert.ok(authoringFull.description.length > 500)

  state.compactCatalog = true
  state.catalogDescriptionMaxLength = 320
  update()
  const compacted = await provider.list()
  for (const candidate of compacted) {
    assert.ok(candidate.description.length <= 320, `${candidate.name}: ${candidate.description.length}`)
  }

  state.enabledPlugins = ['missing-plugin']
  update()
  await assert.rejects(provider.list(), /unknown plugin\(s\) in enabledPlugins: missing-plugin/)
})

test('apply: aborted signals stop list and get before work', async () => {
  const { provider } = harness({})
  const candidates = await provider.list()
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(provider.list({ signal: controller.signal }), error => error.name === 'AbortError')
  await assert.rejects(provider.get(candidates[0], { signal: controller.signal }), error => error.name === 'AbortError')
})

test('client: lazy-CJS bundle id, baseline-only requires, and available plugin list', () => {
  const source = readFileSync(join(ROOT, 'client/index.js'), 'utf8')
  const loaded = []
  const context = {
    window: {
      __ModuleLoader__: {
        load(definition) {
          loaded.push(definition)
        },
      },
    },
  }
  vm.runInNewContext(source, context, { filename: 'client/index.js' })
  assert.equal(loaded.length, 1)
  assert.equal(loaded[0].id, 'dotnet-skills')
  assert.equal(typeof loaded[0].factory, 'function')

  const requires = [...source.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map(match => match[1])
  const baseline = new Set([
    'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', '@deepseek-ai/cordis', 'zod',
    '@tanstack/react-virtual', '@deepseek-ai/dsh-client-store', '@deepseek-ai/dsh-client-ui-slots',
    '@deepseek-ai/dsh-client-ui-primitives', '@deepseek-ai/dsh-client-ui-dockkit',
  ])
  assert.ok(requires.length > 0)
  for (const specifier of requires) {
    assert.ok(baseline.has(specifier), `non-baseline client require: ${specifier}`)
  }

  const literal = source.match(/var AVAILABLE_PLUGINS = (\[[\s\S]*?\n    \])/)?.[1]
  assert.ok(literal, 'AVAILABLE_PLUGINS literal missing')
  const listed = vm.runInNewContext(`(${literal})`)
  const actual = readdirSync(PLUGINS_ROOT, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
    .map(entry => entry.name)
    .sort()
  assert.deepEqual([...listed].sort(), actual)
})

test('client: registers plugins.bundle.config for dotnet-skills with en/zh dictionaries', () => {
  const source = readFileSync(join(ROOT, 'client/index.js'), 'utf8')
  let definition
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load(value) { definition = value } } },
  })
  const react = { createElement() { return null } }
  const exports = definition.factory(specifier => {
    assert.equal(specifier, 'react')
    return react
  })
  assert.deepEqual([...exports.inject], ['slots', 'locale', 'configForms'])
  assert.equal(typeof exports.apply, 'function')

  const dictionaries = {}
  const registered = []
  const form = {
    getSnapshot: () => ({ status: 'ready', value: {}, writable: true, revision: 0 }),
    subscribe: () => () => {},
    mutate: async () => true,
  }
  const ctx = {
    effect(callback, label) {
      assert.equal(typeof label, 'string')
      return callback()
    },
    locale: {
      register(ns, dictionariesByLocale) {
        dictionaries[ns] = dictionariesByLocale
        return () => {}
      },
      bind(ns) {
        return key => `${ns}:${key}`
      },
    },
    configForms: {
      get(entryId) {
        assert.equal(entryId, 'dotnet-skills')
        return form
      },
    },
    slots: {
      inject(name, callback) {
        assert.equal(name, 'plugins.bundle.config')
        callback()
        return () => {}
      },
      register(options, component) {
        registered.push({ options, component })
        return () => {}
      },
    },
  }
  exports.apply(ctx)
  assert.equal(registered.length, 1)
  assert.equal(registered[0].options.name, 'plugins.bundle.config')
  assert.equal(registered[0].options.key, 'dotnet-skills')
  assert.equal(registered[0].options.locale, 'dotnet-skills')
  assert.deepEqual(Object.keys(dictionaries['dotnet-skills']).sort(), ['en', 'zh'])
  for (const locale of ['en', 'zh']) {
    for (const key of ['save', 'discard', 'enabledPlugins', 'excludedSkills', 'compactCatalog', 'catalogDescriptionMaxLength', 'learnMcp', 'learnMcpHint']) {
      assert.equal(typeof dictionaries['dotnet-skills'][locale][key], 'string', `${locale}.${key}`)
    }
    assert.notEqual(dictionaries['dotnet-skills'][locale].learnMcpHint, dictionaries['dotnet-skills'][locale === 'en' ? 'zh' : 'en'].learnMcpHint)
  }
})

test('package: publishes the client bundle and lib helper', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.exports['./client'], './client/index.js')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.engines.dsh, '>=0.2.0-rc.2')
  assert.ok(pkg.files.includes('client/'))
  assert.ok(pkg.files.includes('lib/'))
  assert.ok(pkg.dependencies['@deepseek-ai/schemastery'])
  assert.ok(pkg.dependencies.yaml)
  assert.ok(readFileSync(join(ROOT, 'cordis.patch.yml'), 'utf8').includes('id: dotnet-skills'))
})

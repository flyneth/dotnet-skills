/**
 * dotnet-skills browser half: a configuration page on the bundle's Plugins
 * detail tab. The page edits the Host plugin entry `dotnet-skills` through the
 * shared configForms service; every field is volatile on the Host, so a saved
 * edit reloads the skill catalog without restarting the plugin.
 *
 * This file is authored directly in the lazy-CJS factory format consumed by
 * `window.__ModuleLoader__`; it only requires the baseline `react` module.
 */
window.__ModuleLoader__.load({
  id: 'dotnet-skills',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    var React = require('react')
    var h = React.createElement

    var NS = 'dotnet-skills'
    var ENTRY_ID = 'dotnet-skills'
    var DEFAULT_LIMIT = 500
    // Kept in sync with the plugin directories by test/bundle.test.mjs.
    var AVAILABLE_PLUGINS = [
      'dotnet', 'dotnet-advanced', 'dotnet-ai', 'dotnet-aspnetcore',
      'dotnet-blazor', 'dotnet-data', 'dotnet-diag', 'dotnet-maui',
      'dotnet-msbuild', 'dotnet-nuget', 'dotnet-template-engine', 'dotnet-test',
      'dotnet-test-migration', 'dotnet-upgrade', 'dotnet-winforms', 'dotnet11',
    ]

    var en = {
      summary: 'Choose which .NET skills load, tune the catalog, and optionally connect Microsoft Learn documentation.',
      title: 'dotnet-skills settings',
      intro: 'Changes apply live after the Host saves them. Microsoft Learn MCP needs a DSH runtime with the MCP manager.',
      enabledPlugins: 'Enabled plugins',
      enabledPluginsHint: 'Comma-separated plugin folder names. Leave empty to load all plugins.',
      availablePlugins: 'Available plugins: {names}',
      excludedSkills: 'Excluded skills',
      excludedSkillsHint: 'Comma-separated exact skill names to hide from the catalog and named loads.',
      compactCatalog: 'Compact long catalog descriptions',
      compactCatalogHint: 'Keeps complete trigger and DO NOT USE fragments instead of cutting a clause in half. Loaded skills always return the full upstream description.',
      catalogDescriptionMaxLength: 'Catalog description limit',
      catalogDescriptionMaxLengthHint: 'Maximum characters per catalog entry, as a whole number of 60 or more. The default is 500.',
      learnMcp: 'Microsoft Learn MCP',
      learnMcpHint: 'Register Microsoft\'s hosted developer documentation server (https://learn.microsoft.com/api/mcp), no sign-in required. Tools appear as mcp__microsoft-learn__*. Off by default.',
      save: 'Save',
      discard: 'Discard',
      saving: 'Saving…',
      saved: 'Saved. The skill catalog and Microsoft Learn MCP setting update live.',
      unchanged: 'No changes to save.',
      rejected: 'The Host rejected these settings. Check the values and try again.',
      failed: 'Could not save settings',
      invalidNumber: 'The description limit must be a whole number of at least 60.',
      unknownPlugins: 'Unknown plugin folder name(s): {names}. Use the names listed under Available plugins.',
      loading: 'Loading configuration…',
      unavailable: 'Configuration is unavailable for this profile.',
      readOnly: 'This profile is read-only.',
    }
    var zh = {
      summary: '选择加载哪些 .NET 技能、调整目录描述，并可选择性连接 Microsoft Learn 官方文档。',
      title: 'dotnet-skills 设置',
      intro: '保存后由 Host 实时应用。Microsoft Learn MCP 需要提供 MCP 管理器的 DSH 运行时。',
      enabledPlugins: '启用的插件',
      enabledPluginsHint: '插件目录名，用逗号分隔。留空表示加载全部插件。',
      availablePlugins: '可用插件：{names}',
      excludedSkills: '排除的技能',
      excludedSkillsHint: '要同时从目录和按名加载中隐藏的技能名，用逗号分隔，需写完整名称。',
      compactCatalog: '压缩过长的目录描述',
      compactCatalogHint: '按完整触发片段和 DO NOT USE 片段省略，不再从子句中间截断。加载技能时仍返回上游完整描述。',
      catalogDescriptionMaxLength: '目录描述上限',
      catalogDescriptionMaxLengthHint: '每条目录描述的最大字符数，为不小于 60 的整数。默认 500。',
      learnMcp: 'Microsoft Learn MCP',
      learnMcpHint: '注册 Microsoft 官方开发者文档托管服务器（https://learn.microsoft.com/api/mcp），无需登录。工具名以 mcp__microsoft-learn__ 开头。默认关闭。',
      save: '保存',
      discard: '放弃修改',
      saving: '保存中…',
      saved: '已保存，技能目录与 Microsoft Learn MCP 设置会实时更新。',
      unchanged: '没有需要保存的修改。',
      rejected: 'Host 拒绝了这些设置，请检查取值后重试。',
      failed: '无法保存设置',
      invalidNumber: '目录描述上限必须是不小于 60 的整数。',
      unknownPlugins: '未知的插件目录名：{names}。请从“可用插件”中选择。',
      loading: '正在加载配置…',
      unavailable: '当前配置档不提供此配置。',
      readOnly: '当前配置档为只读。',
    }

    var styles = {
      panel: {
        border: '1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.28))',
        background: 'var(--dsw-alias-bg-layer-3, rgba(127, 127, 127, 0.06))',
        borderRadius: '12px',
        padding: '16px',
        color: 'var(--dsw-alias-label-primary, inherit)',
        fontSize: '13px',
        lineHeight: '20px',
      },
      header: { marginBottom: '14px' },
      title: { display: 'block', fontSize: '14px', fontWeight: 600, marginBottom: '4px' },
      intro: { margin: '0', color: 'var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.95))', fontSize: '12px' },
      grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' },
      field: { display: 'flex', flexDirection: 'column', gap: '5px', marginBottom: '14px', minWidth: 0 },
      label: { fontWeight: 600, color: 'var(--dsw-alias-label-primary, inherit)' },
      hint: { margin: '0', fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.95))' },
      available: { margin: '0', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '11px', lineHeight: '17px', color: 'var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.95))', overflowWrap: 'anywhere' },
      input: {
        boxSizing: 'border-box', width: '100%', border: '1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.35))',
        borderRadius: '8px', padding: '7px 10px', background: 'var(--dsw-alias-bg-base, transparent)',
        color: 'var(--dsw-alias-label-primary, inherit)', font: 'inherit', lineHeight: '20px',
      },
      checkboxRow: { display: 'flex', alignItems: 'flex-start', gap: '8px' },
      checkbox: { marginTop: '3px', accentColor: 'var(--dsw-alias-state-business-primary, #4169e1)' },
      actions: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '4px' },
      primaryButton: {
        border: '1px solid transparent', borderRadius: '8px', padding: '7px 16px', cursor: 'pointer',
        font: 'inherit', fontWeight: 600, color: '#fff', background: 'var(--dsw-alias-state-business-primary, #4169e1)',
      },
      secondaryButton: {
        border: '1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.35))', borderRadius: '8px', padding: '7px 16px',
        cursor: 'pointer', font: 'inherit', color: 'var(--dsw-alias-label-primary, inherit)', background: 'transparent',
      },
      notice: { margin: '0', fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-secondary, inherit)' },
      error: { margin: '0', fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-error, #d33)' },
      status: { margin: '0', color: 'var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.95))' },
    }

    function splitList(text) {
      return String(text || '').split(/[\n,，、]+/).map((item) => item.trim()).filter((item) => item.length > 0)
    }

    function sameList(left, right) {
      return left.length === right.length && left.every((item, index) => item === right[index])
    }

    function formatList(value) {
      return Array.isArray(value) ? value.join(', ') : ''
    }

    function draftFromValues(value) {
      var settings = value && typeof value === 'object' ? value : {}
      return {
        enabledPlugins: formatList(settings.enabledPlugins),
        excludedSkills: formatList(settings.excludedSkills),
        compactCatalog: settings.compactCatalog !== false,
        catalogDescriptionMaxLength: String(settings.catalogDescriptionMaxLength === undefined ? DEFAULT_LIMIT : settings.catalogDescriptionMaxLength),
        learnMcp: settings.learnMcp === true,
      }
    }

    function valueFromDraft(draft) {
      return {
        enabledPlugins: splitList(draft.enabledPlugins),
        excludedSkills: splitList(draft.excludedSkills),
        compactCatalog: draft.compactCatalog === true,
        catalogDescriptionMaxLength: String(draft.catalogDescriptionMaxLength).trim() === '' ? NaN : Number(String(draft.catalogDescriptionMaxLength).trim()),
        learnMcp: draft.learnMcp === true,
      }
    }

    function makeCard(t, form) {
      return function DotnetSkillsConfigCard(props) {
        var getSnapshot = React.useCallback(function () { return form.getSnapshot() }, [])
        var subscribe = React.useCallback(function (listener) { return form.subscribe(listener) }, [])
        var snapshot = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
        var draftState = React.useState(function () { return draftFromValues(form.getSnapshot().value) })
        var draft = draftState[0]
        var setDraft = draftState[1]
        var dirtyState = React.useState(false)
        var dirty = dirtyState[0]
        var setDirty = dirtyState[1]
        var savingState = React.useState(false)
        var saving = savingState[0]
        var setSaving = savingState[1]
        var noticeState = React.useState(null)
        var notice = noticeState[0]
        var setNotice = noticeState[1]

        React.useEffect(function () {
          if (!dirty && snapshot.status === 'ready') setDraft(draftFromValues(snapshot.value))
        }, [snapshot.status, snapshot.revision, snapshot.writable, dirty])

        if (props.view === 'summary') return t('summary')

        var editable = snapshot.status === 'ready' && snapshot.writable && !saving

        function edit(key, value) {
          setDraft(function (previous) {
            var next = Object.assign({}, previous)
            next[key] = value
            return next
          })
          setDirty(true)
          setNotice(null)
        }

        function discard() {
          setDraft(draftFromValues(snapshot.value))
          setDirty(false)
          setNotice(null)
        }

        async function save() {
          if (!editable) return
          var next = valueFromDraft(draft)
          var unknown = next.enabledPlugins.filter(function (name) { return AVAILABLE_PLUGINS.indexOf(name) === -1 })
          if (unknown.length > 0) {
            setNotice({ kind: 'error', message: t('unknownPlugins', { names: unknown.join(', ') }) })
            return
          }
          if (!Number.isInteger(next.catalogDescriptionMaxLength) || next.catalogDescriptionMaxLength < 60) {
            setNotice({ kind: 'error', message: t('invalidNumber') })
            return
          }
          var value = snapshot.value && typeof snapshot.value === 'object' ? snapshot.value : {}
          var previous = valueFromDraft(draftFromValues(value))
          var ops = []
          if (!sameList(previous.enabledPlugins, next.enabledPlugins)) {
            ops.push({ op: 'set', path: ['enabledPlugins'], value: next.enabledPlugins })
          }
          if (!sameList(previous.excludedSkills, next.excludedSkills)) {
            ops.push({ op: 'set', path: ['excludedSkills'], value: next.excludedSkills })
          }
          if (previous.compactCatalog !== next.compactCatalog) {
            ops.push({ op: 'set', path: ['compactCatalog'], value: next.compactCatalog })
          }
          if (previous.catalogDescriptionMaxLength !== next.catalogDescriptionMaxLength) {
            ops.push({ op: 'set', path: ['catalogDescriptionMaxLength'], value: next.catalogDescriptionMaxLength })
          }
          if (previous.learnMcp !== next.learnMcp) {
            ops.push({ op: 'set', path: ['learnMcp'], value: next.learnMcp })
          }
          if (ops.length === 0) {
            setDraft(draftFromValues(next))
            setDirty(false)
            setNotice({ kind: 'unchanged' })
            return
          }
          setSaving(true)
          setNotice(null)
          try {
            var accepted = await form.mutate(ops, snapshot.revision)
            if (accepted) {
              setDraft(draftFromValues(next))
              setDirty(false)
              setNotice({ kind: 'saved' })
            } else {
              setNotice({ kind: 'error', message: t('rejected') })
            }
          } catch (error) {
            var detail = error && typeof error.message === 'string' && error.message.length > 0 ? ': ' + error.message : ''
            setNotice({ kind: 'error', message: t('failed') + detail })
          } finally {
            setSaving(false)
          }
        }

        var numberInput = h('input', {
          id: 'dotnet-skills-catalog-max-length', type: 'number', min: 60, step: 1, disabled: !editable,
          value: draft.catalogDescriptionMaxLength, style: styles.input,
          onChange: function (event) { edit('catalogDescriptionMaxLength', event.target.value) },
        })
        var checkboxInput = h('input', {
          id: 'dotnet-skills-compact-catalog', type: 'checkbox', disabled: !editable, checked: draft.compactCatalog,
          style: styles.checkbox, onChange: function (event) { edit('compactCatalog', event.target.checked) },
        })
        var learnCheckboxInput = h('input', {
          id: 'dotnet-skills-learn-mcp', type: 'checkbox', disabled: !editable, checked: draft.learnMcp,
          style: styles.checkbox, onChange: function (event) { edit('learnMcp', event.target.checked) },
        })

        var body
        if (snapshot.status === 'loading') {
          body = h('p', { style: styles.status }, t('loading'))
        } else if (snapshot.status === 'unavailable') {
          body = h('p', { style: styles.status }, t('unavailable'))
        } else {
          body = h(React.Fragment, null,
            h('div', { style: styles.field },
              h('label', { htmlFor: 'dotnet-skills-enabled-plugins', style: styles.label }, t('enabledPlugins')),
              h('input', {
                id: 'dotnet-skills-enabled-plugins', type: 'text', disabled: !editable, autoComplete: 'off', spellCheck: false,
                value: draft.enabledPlugins, placeholder: 'dotnet-blazor, dotnet-test', style: styles.input,
                onChange: function (event) { edit('enabledPlugins', event.target.value) },
              }),
              h('p', { style: styles.hint }, t('enabledPluginsHint')),
              h('p', { style: styles.available }, t('availablePlugins', { names: AVAILABLE_PLUGINS.join(', ') })),
            ),
            h('div', { style: styles.field },
              h('label', { htmlFor: 'dotnet-skills-excluded-skills', style: styles.label }, t('excludedSkills')),
              h('input', {
                id: 'dotnet-skills-excluded-skills', type: 'text', disabled: !editable, autoComplete: 'off', spellCheck: false,
                value: draft.excludedSkills, placeholder: 'test-authoring, migrate-vstest-to-mtp', style: styles.input,
                onChange: function (event) { edit('excludedSkills', event.target.value) },
              }),
              h('p', { style: styles.hint }, t('excludedSkillsHint')),
            ),
            h('div', { style: styles.field },
              h('div', { style: styles.checkboxRow },
                learnCheckboxInput,
                h('label', { htmlFor: 'dotnet-skills-learn-mcp', style: styles.label }, t('learnMcp')),
              ),
              h('p', { style: styles.hint }, t('learnMcpHint')),
            ),
            h('div', { style: styles.grid },
              h('div', { style: styles.field },
                h('div', { style: styles.checkboxRow },
                  checkboxInput,
                  h('label', { htmlFor: 'dotnet-skills-compact-catalog', style: styles.label }, t('compactCatalog')),
                ),
                h('p', { style: styles.hint }, t('compactCatalogHint')),
              ),
              h('div', { style: styles.field },
                h('label', { htmlFor: 'dotnet-skills-catalog-max-length', style: styles.label }, t('catalogDescriptionMaxLength')),
                numberInput,
                h('p', { style: styles.hint }, t('catalogDescriptionMaxLengthHint')),
              ),
            ),
            !snapshot.writable ? h('p', { style: styles.status }, t('readOnly')) : null,
            h('div', { style: styles.actions },
              h('button', {
                type: 'button', disabled: !editable || !dirty, onClick: save,
                style: Object.assign({}, styles.primaryButton, !editable || !dirty ? { opacity: 0.5, cursor: 'not-allowed' } : {}),
              }, saving ? t('saving') : t('save')),
              h('button', {
                type: 'button', disabled: !editable || !dirty, onClick: discard,
                style: Object.assign({}, styles.secondaryButton, !editable || !dirty ? { opacity: 0.5, cursor: 'not-allowed' } : {}),
              }, t('discard')),
              notice === null ? null : h('p', {
                role: notice.kind === 'error' ? 'alert' : 'status',
                style: notice.kind === 'error' ? styles.error : styles.notice,
              }, notice.message || t(notice.kind)),
            ),
          )
        }

        return h('div', { style: styles.panel, 'data-dotnet-skills-config': 'true' },
          h('div', { style: styles.header },
            h('strong', { style: styles.title }, t('title')),
            h('p', { style: styles.intro }, t('intro')),
          ),
          body,
        )
      }
    }

    var inject = ['slots', 'locale', 'configForms']
    function apply(ctx) {
      var t = ctx.locale.bind(NS)
      ctx.effect(function () { return ctx.locale.register(NS, { en: en, zh: zh }) }, 'dotnet-skills: browser dictionaries')
      var form = ctx.configForms.get(ENTRY_ID)
      var Card = makeCard(t, form)
      ctx.effect(function () {
        return ctx.slots.inject('plugins.bundle.config', function () {
          return ctx.slots.register({ name: 'plugins.bundle.config', key: ENTRY_ID, locale: NS }, Card)
        })
      }, 'dotnet-skills: bundle configuration page')
    }

    exports.inject = inject
    exports.apply = apply
    return module.exports
  },
})

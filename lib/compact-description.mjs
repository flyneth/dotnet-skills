/**
 * Length-bounded catalog summaries for skill descriptions.
 *
 * Upstream skill descriptions are written for humans and often exceed the
 * catalog budget. Cutting them at an arbitrary character (the old `…`) can
 * sever a `DO NOT USE FOR` boundary or drop a positive route entirely. This
 * module instead keeps complete clauses or complete comma/semicolon fragments
 * of a clause, and reserves budget for the intro, the primary positive route,
 * and every exclusion boundary before spending the remainder on examples.
 * The full upstream description is always still returned by `get()`.
 * @module dotnet-skills/compact-description
 */

/** Routing markers that start a clause, in longest-first order. */
const ROUTING_TOKENS = [
  'ALWAYS USE', 'MUST USE', 'DO NOT USE', 'DO NOT INVOKE', 'STAY DORMANT',
  'USE ONLY WHEN', 'USE ONLY FOR', 'USE FOR', 'USE WHENEVER', 'USE WHEN',
  'ACTIVATION PREREQUISITE', 'TRIGGER ON', 'INVOKES', '中文触发',
]
const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const ROUTING_GLOBAL = new RegExp(ROUTING_TOKENS.map(escapeRegExp).join('|'), 'g')
/** Complete marker prefix (including `FOR`/`WHEN` and an optional colon) for fragmenting one clause. */
const CLAUSE_HEAD = /^(?:ALWAYS USE|MUST USE|DO NOT USE(?:\s+(?:FOR|WHEN))?|DO NOT INVOKE|STAY DORMANT|USE ONLY WHEN|USE ONLY FOR|USE FOR|USE WHENEVER|USE WHEN|ACTIVATION PREREQUISITE|TRIGGER ON|INVOKES|中文触发)\s*[:：]?/i
const EXCLUSION = /^(?:DO NOT USE|DO NOT INVOKE|STAY DORMANT)/i
const POSITIVE = /^(?:ALWAYS USE|MUST USE|USE FOR|USE WHENEVER|USE WHEN|USE ONLY WHEN|USE ONLY FOR|ACTIVATION PREREQUISITE|TRIGGER ON|中文触发)/i
const HINT = /^INVOKES/i
const CHINESE_TRIGGER = /^中文触发/i
const FRAGMENT_SEPARATORS = ',;:'
const TRAILING_SEPARATOR = /[\s,;:]+$/
/** Share of a compacted catalog entry the intro may take while routes compete for room. */
const INTRO_SHARE = 0.35

/** Classification of one clause's routing role. */
export function routingKind(clause) {
  if (EXCLUSION.test(clause)) return 'exclusion'
  if (HINT.test(clause)) return 'hint'
  if (POSITIVE.test(clause)) return 'use'
  return 'other'
}

/**
 * Split a normalized description into sentences, then each sentence at every
 * routing marker, including markers that begin a sentence. Every marker stays
 * with the clause it introduces.
 * @param {string} description - whitespace-normalized description.
 * @returns {string[]} clauses in original order.
 */
export function splitClauses(description) {
  const clauses = []
  for (const sentence of description.split(/(?<=[.!?。！？])\s+/)) {
    const text = sentence.trim()
    if (text.length === 0) continue
    const matches = [...text.matchAll(ROUTING_GLOBAL)]
    if (matches.length === 0) {
      clauses.push(text)
      continue
    }
    let cursor = 0
    for (const match of matches) {
      if (match.index > cursor) {
        const before = text.slice(cursor, match.index).trim()
        if (before.length > 0) clauses.push(before)
      }
      cursor = match.index
    }
    const tail = text.slice(cursor).trim()
    if (tail.length > 0) clauses.push(tail)
  }
  return clauses
}

/**
 * Split one clause after its marker into complete prefix fragments. Commas,
 * semicolons and colons are boundaries only outside brackets, parentheses and
 * double-quoted or backtick-quoted spans. Joining any prefix of the returned
 * fragments never cuts a parenthesis, quoted example, or word in half.
 * @param {string} clause - one normalized clause.
 * @returns {string[]} non-empty fragments in order.
 */
export function clauseFragments(clause) {
  const head = CLAUSE_HEAD.exec(clause)
  let start = head === null ? 0 : head[0].length
  if (head !== null) {
    while (start < clause.length && /\s/.test(clause[start])) start++
    // The head pattern may stop after `DO NOT USE` when no `FOR`/`WHEN` follows;
    // consume an immediately following colon so `DO NOT USE:` is not a fragment.
    if ((clause[start] === ':' || clause[start] === '：') && !head[0].endsWith(':') && !head[0].endsWith('：')) start++
  }
  const fragments = []
  // The first fragment includes the marker head; scanning for separators starts
  // after it so the head's own colon is never a boundary.
  let from = 0
  let depth = 0
  let quote = null
  for (let index = start; index < clause.length; index++) {
    const char = clause[index]
    if (quote !== null) {
      if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === '`') {
      quote = char
      continue
    }
    if (char === '(' || char === '（' || char === '[') {
      depth++
      continue
    }
    if (char === ')' || char === '）' || char === ']') {
      depth = Math.max(0, depth - 1)
      continue
    }
    if (depth === 0 && FRAGMENT_SEPARATORS.includes(char)) {
      const fragment = clause.slice(from, index + 1).trim()
      if (fragment.length > 0) fragments.push(fragment)
      from = index + 1
      while (from < clause.length && /\s/.test(clause[from])) from++
      index = from - 1
    }
  }
  const tail = clause.slice(from).trim()
  if (tail.length > 0) fragments.push(tail)
  return fragments.length > 0 ? fragments : [clause]
}

/**
 * Render a clause prefix without a dangling separator. A shortened clause gets
 * sentence punctuation of its own so the next clause does not read as a run-on.
 */
function renderFragments(fragments, count) {
  const text = fragments.slice(0, count).join(' ').replace(TRAILING_SEPARATOR, '').trim()
  if (count < fragments.length && text.length > 0 && !/[.!?。！？]$/.test(text)) {
    return `${text}${/[\u3400-\u9fff]$/.test(text) ? '。' : '.'}`
  }
  return text
}

/**
 * Compact a long description to the catalog budget while preserving every
 * routing marker that appears upstream. Complete fragments are added until
 * the budget is reached; the result never appends a mid-clause ellipsis.
 * @param {string} description - raw upstream description.
 * @param {number} limit - maximum output length (characters).
 * @returns {string} normalized description, original text when it fits, or a complete-fragment summary.
 */
export function compactDescription(description, limit) {
  const normalized = description.replace(/\s+/g, ' ').trim()
  if (normalized.length <= limit) return normalized
  const clauses = splitClauses(normalized).map((text, index) => ({
    index,
    text,
    kind: routingKind(text),
    fragments: clauseFragments(text),
  }))
  if (clauses.length === 0) return ''
  const hasRoutes = clauses.some(clause => clause.kind !== 'other')
  const selected = new Map()
  const totalLength = () => [...selected.values()]
    .reduce((sum, entry) => sum + renderFragments(entry.clause.fragments, entry.count).length, 0)
    + Math.max(0, selected.size - 1)
  /** Add one more complete fragment to a selected clause, stripping the count change from its penalty. */
  const tryAddFragment = (clause, count = 1) => {
    const entry = selected.get(clause.index)
    const next = entry === undefined ? count : entry.count + count
    if (next > clause.fragments.length) return false
    const previous = entry === undefined ? 0 : renderFragments(clause.fragments, entry.count).length
    const rendered = renderFragments(clause.fragments, next)
    if (rendered.length === 0) return false
    const delta = (rendered.length - previous) + (entry === undefined ? (selected.size > 0 ? 1 : 0) : 0)
    if (totalLength() + delta > limit) return false
    selected.set(clause.index, { clause, count: next })
    return true
  }
  const intro = clauses[0].kind === 'other' ? clauses[0] : undefined
  const uses = clauses.filter(clause => clause.kind === 'use')
  const primaryUse = uses.find(clause => !CHINESE_TRIGGER.test(clause.text)) ?? uses[0]
  const exclusions = clauses.filter(clause => clause.kind === 'exclusion')
  const introCap = Math.floor(limit * INTRO_SHARE)

  // 1. Reserve the intro, primary positive route and every exclusion boundary
  //    with their first complete fragment.
  if (intro !== undefined) tryAddFragment(intro)
  if (primaryUse !== undefined) tryAddFragment(primaryUse)
  for (const clause of exclusions) tryAddFragment(clause)

  // 2. Reserve short secondary routes (Chinese triggers, additional USE WHEN
  //    clauses, INVOKES hints) before spending the rest on examples.
  const optionalRoutes = clauses.filter(clause => clause.kind !== 'other' && !selected.has(clause.index))
    .sort((left, right) => {
      const leftChinese = CHINESE_TRIGGER.test(left.text) ? 0 : 1
      const rightChinese = CHINESE_TRIGGER.test(right.text) ? 0 : 1
      return leftChinese - rightChinese || left.fragments[0].length - right.fragments[0].length || left.index - right.index
    })
  for (const clause of optionalRoutes) tryAddFragment(clause)

  // 3. Expand selected routing clauses fairly; the intro may grow only up to
  //    its share while routes still need room.
  const canGrow = (clause, entry) => {
    if (entry.count >= clause.fragments.length) return false
    if (clause.index !== intro?.index) return true
    return renderFragments(clause.fragments, entry.count + 1).length <= introCap
  }
  for (;;) {
    const candidates = [...selected.values()]
      .filter(entry => canGrow(entry.clause, entry))
      .sort((left, right) => {
        const leftLength = renderFragments(left.clause.fragments, left.count).length
        const rightLength = renderFragments(right.clause.fragments, right.count).length
        return leftLength - rightLength || left.clause.index - right.clause.index
      })
    if (candidates.length === 0) break
    if (!tryAddFragment(candidates[0].clause)) {
      // If the shortest clause's next fragment does not fit, a larger clause's
      // next fragment cannot fit either; leave the remaining budget unused.
      break
    }
  }

  // 4. Spend any remainder on explanatory clauses, when the routes leave room.
  for (const clause of clauses) {
    if (selected.has(clause.index)) continue
    if (!tryAddFragment(clause)) continue
    while (selected.get(clause.index).count < clause.fragments.length && tryAddFragment(clause)) {
      // Keep the clause's complete fragments while they fit.
    }
  }

  if (selected.size === 0) return renderFragments(clauses[0].fragments, 1)
  const summary = [...selected.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, entry]) => renderFragments(entry.clause.fragments, entry.count))
    .filter(Boolean)
    .join(' ')
  if (summary.length <= limit) return summary
  // Only reachable when a single unbreakable clause exceeds the whole budget.
  // Cut at a word boundary without appending an ellipsis.
  return summary.slice(0, limit).replace(/\s+\S*$/, '').trim()
}

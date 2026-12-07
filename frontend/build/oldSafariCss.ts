import type { Declaration, Plugin, Rule } from 'postcss'

/**
 * Fallbacks for old Safari (iOS 12) that newer browsers simply override:
 * - color-mix() of :root colours → a fixed colour worked out here, placed before it;
 * - dvh → vh, placed before it (clamp(), inset and the like the minifier lowers itself, via build.cssTarget);
 * - flex `gap` → child margins under `html.no-flex-gap` (index.html sets that class when flex gap is missing).
 *   Margins a rule sets itself are repeated under that class, so `margin-top: auto` still wins.
 */
export function oldSafariCss(): Plugin {
  return {
    postcssPlugin: 'old-safari-css',
    Once(root) {
      const vars = new Map<string, string>()
      root.walkRules(':root', (rule) => rule.walkDecls(/^--/, (d) => { vars.set(d.prop, d.value.trim()) }))

      root.walkDecls((decl) => {
        const fallback = lower(decl.value, vars)
        if (fallback !== decl.value && !fallback.includes('color-mix(')) decl.cloneBefore({ value: fallback })
      })

      root.walkRules((rule) => {
        if (rule.parent?.type === 'atrule' && /keyframes$/.test((rule.parent as { name: string }).name)) return
        if (rule.selector.includes('.no-flex-gap')) return
        const extra = [flexGapFallback(rule), marginRepeat(rule)].filter((r): r is Rule => r !== null)
        let after: Rule = rule
        for (const r of extra) { after.after(r); after = r }
      })
    },
  }
}
oldSafariCss.postcss = true

/** An empty copy of `rule` (same formatting) with its selectors under `.no-flex-gap`. */
function emptyCopy(rule: Rule, suffix: string): Rule {
  const copy = rule.clone()
  copy.removeAll()
  copy.selector = rule.selectors.map((s) => `.no-flex-gap ${s}${suffix}`).join(', ')
  return copy
}

function flexGapFallback(rule: Rule): Rule | null {
  const value = (prop: string) => last(rule, prop)?.value.trim()
  const gap = value('gap')
  if (!gap) return null
  const display = value('display')
  const direction = value('flex-direction')
  const isFlex = display ? /^(inline-)?flex$/.test(display) : direction !== undefined
  if (!isFlex) return null
  const [rowGap, colGap = rowGap] = gap.split(/\s+/)
  const decl = (prop: string, v: string) => ({ prop, value: v, source: rule.source })
  if (value('flex-wrap') === 'wrap') {
    return emptyCopy(rule, ' > *').append(decl('margin-right', colGap), decl('margin-bottom', rowGap))
  }
  return direction?.startsWith('column')
    ? emptyCopy(rule, ' > * + *').append(decl('margin-top', rowGap), decl('margin-left', '0'))
    : emptyCopy(rule, ' > * + *').append(decl('margin-left', colGap), decl('margin-top', '0'))
}

function marginRepeat(rule: Rule): Rule | null {
  const margins = rule.nodes.filter((n): n is Declaration => n.type === 'decl' && /^margin(-(top|left))?$/.test(n.prop))
  if (margins.length === 0) return null
  return emptyCopy(rule, '').append(margins.map((d) => d.clone()))
}

function last(rule: Rule, prop: string): Declaration | undefined {
  let found: Declaration | undefined
  rule.each((n) => { if (n.type === 'decl' && n.prop === prop) found = n })
  return found
}

const COLOR = String.raw`(var\(--[\w-]+\)|#[0-9a-fA-F]{3,8}|transparent)`
const COLOR_MIX = new RegExp(String.raw`color-mix\(in srgb,\s*${COLOR}\s+([\d.]+)%\s*,\s*${COLOR}\s*\)`, 'g')

function lower(value: string, vars: Map<string, string>): string {
  return value
    .replace(COLOR_MIX, (all, a: string, pct: string, b: string) => {
      const ca = rgba(a, vars), cb = rgba(b, vars)
      return ca && cb ? format(mix(ca, cb, Number(pct) / 100)) : all
    })
    .replace(/(\d)dvh\b/g, '$1vh')
}

type Rgba = [number, number, number, number]

function rgba(token: string, vars: Map<string, string>): Rgba | null {
  if (token === 'transparent') return [0, 0, 0, 0]
  const hex = token.startsWith('var(') ? vars.get(token.slice(4, -1)) : token
  if (!hex || !/^#[0-9a-fA-F]{3,8}$/.test(hex)) return null
  let h = hex.slice(1)
  if (h.length <= 4) h = [...h].map((c) => c + c).join('')
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16)
  return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1]
}

/** color-mix in srgb: premultiplied by alpha, `p` of the first colour. */
function mix(a: Rgba, b: Rgba, p: number): Rgba {
  const alpha = a[3] * p + b[3] * (1 - p)
  if (alpha === 0) return [0, 0, 0, 0]
  const ch = (i: number) => (a[i] * a[3] * p + b[i] * b[3] * (1 - p)) / alpha
  return [ch(0), ch(1), ch(2), alpha]
}

function format([r, g, b, a]: Rgba): string {
  const [R, G, B] = [r, g, b].map(Math.round)
  if (a >= 1) return '#' + [R, G, B].map((v) => v.toString(16).padStart(2, '0')).join('')
  return `rgba(${R}, ${G}, ${B}, ${Math.round(a * 1000) / 1000})`
}

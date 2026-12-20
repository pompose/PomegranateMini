import { classroomAliases, courseAliases } from './fixtures'
export const defaults = [classroomAliases, courseAliases]
export type Rule = { source: string; replacement: string; enabled: boolean }
export type RuleGroup = { builtin: boolean; entries: Rule[] }
// Keep legacy account-specific overrides local to that account.
export function rulesKey(owner: string) {
  const old = 'rules:' + owner
  return Array.isArray(wx.getStorageSync(old)) ? old + ':v2' : 'nameRules'
}
export function readRules(owner: string): RuleGroup[] {
  const saved = wx.getStorageSync(rulesKey(owner))
  if (Array.isArray(saved) && saved.length === 2) return saved
  const legacy = wx.getStorageSync('rules:' + owner) || []
  return defaults.map(() => ({
    builtin: true,
    entries: legacy.map(([source, replacement]: string[]) => ({
      source,
      replacement,
      enabled: true,
    })),
  }))
}
export function buildRules(groups: RuleGroup[], target: number) {
  const { builtin, entries } = groups[target]
  const sorted = (pairs: string[][]) => pairs.slice().sort((a, b) => b[0].length - a[0].length)
  const custom = sorted(
    entries.filter((r) => r.enabled && r.source).map((r) => [r.source, r.replacement]),
  )
  const builtins = builtin
    ? sorted(defaults[target]).flatMap(([a, b]) => {
        const pair = [a, b, 'builtin']
        return a.includes('（')
          ? [pair, [a.replace(/（/g, '(').replace(/）/g, ')'), b, 'builtin']]
          : [pair]
      })
    : []
  return [...custom, ...builtins]
}
export type ActiveRules = string[][][]
export function activeRules(owner: string): ActiveRules {
  const groups = readRules(owner)
  return [buildRules(groups, 0), buildRules(groups, 1)]
}
export const defaultRules = defaults.map((_, i) =>
  buildRules(
    defaults.map(() => ({ builtin: true, entries: [] })),
    i,
  ),
)
export function replaceName(value: string, rules: string[][]) {
  let out = '',
    pos = 0
  while (pos < value.length) {
    const pair = rules.find(([a]) => a && value.startsWith(a, pos))
    if (!pair) {
      out += value[pos++]
      continue
    }
    const [source, to, kind] = pair
    pos += source.length
    out += to
    if (kind === 'builtin') {
      const digit = to.replace(/北([二三四五])/, (_, n) => '北' + ('二三四五'.indexOf(n) + 2))
      const suffix = [
        '（' + to + '）',
        '(' + to + ')',
        '（' + digit + '）',
        '(' + digit + ')',
      ].find((s) => value.startsWith(s, pos))
      if (suffix) pos += suffix.length
    }
  }
  return out
}

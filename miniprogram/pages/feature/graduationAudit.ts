import type { Row } from '../../academic'

export function auditCards(rows: Row[], width: number) {
  const api = wx as typeof wx & { getAppBaseInfo?(): { fontSizeSetting?: number } }
  const scale = Math.max(1, ((api.getAppBaseInfo && api.getAppBaseInfo().fontSizeSetting) || 16) / 16)
  const available = Math.min(rows.length === 1 ? 680 : 1100, width) - 32
  const columns = Math.max(1, Math.floor((available + 12) / (340 * scale + 12)))
  const cardWidth = Math.floor((available + 12) / columns) - 12
  const occurrences = new Map<string, number>()
  return rows.map(row => {
    const title = row.title.trim() || '毕业审核'
    const detail = Array.from(new Set(row.detail.split(' · ').map(s => s.trim())))
      .filter(s => s && !title.includes(s)).join(' · ')
    const more = (row.more || '').trim()
    const metrics: string[][] = []
    for (const [label, raw] of row.metrics || []) {
      const value = raw.trim()
      if (!value) continue
      if (label === '学位绩点' || label === '学位成绩绩点') {
        const gpa = Number(value)
        if (Number.isFinite(gpa)) metrics.push(['学位成绩绩点', String(gpa)])
      } else metrics.push([label, value])
    }
    const key = JSON.stringify([title, detail])
    const ordinal = occurrences.get(key) || 0
    occurrences.set(key, ordinal + 1)
    return {
      ...row, title, detail, more, metrics, cardWidth, auditKey: key + ordinal,
      stacked: scale > 1.15 || more.length > 22,
      inline: metrics.length > 1 && cardWidth - 32 >= 90 * metrics.length * scale &&
        metrics.every(([label, value]) => label.length <= 12 && value.length <= 7),
    }
  })
}

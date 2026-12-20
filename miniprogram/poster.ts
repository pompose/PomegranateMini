import { ColorScheme } from './theme'
import { classicStyle, planner } from './planner'
import { slots, weekdays, weekGrid, weekBox } from './calendar'

type Snapshot = {
  term: string
  week: number
  dark: boolean
  demo: boolean
  accent: string
  colors: ColorScheme
  weekStyle: number
  cards: ReturnType<typeof planner>['cards']
  slots: ReturnType<typeof slots>
  days: { date: number; today: boolean }[]
}
export const ratios = [
  { label: '自动', w: 0, h: 0, grid: 0 },
  { label: '9:16', w: 1800, h: 3200, grid: 504 },
  { label: '3:4', w: 1800, h: 2400, grid: 624 },
  { label: '1:1', w: 2160, h: 2160, grid: 816 },
  { label: '16:9', w: 3200, h: 1800, grid: 1344 },
]
export function posterSize(index: number, w: number, h: number, density: number, top: number, bottom: number) {
  const preset = ratios[index]
  if (preset.grid) return { width: preset.w, height: preset.h, unit: preset.w / preset.grid, top: 0, bottom: 0 }
  const scale = Math.min(density || 1, 4096 / Math.max(w,h))
  const width = Math.round(w * scale), height = Math.round(h * scale)
  top = Math.min(height / 3, top * scale)
  bottom = Math.min(height / 3, bottom * scale)
  return { width, height, top, bottom, unit: Math.min(scale, width / 320, (height-top-bottom) / 600) }
}
export function paintSchedule(canvas: WechatMiniprogram.Canvas, data: Snapshot,
  size = posterSize(0,400,640,3,0,0)) {
  const { width, height: pageHeight, unit, top: inset, bottom } = size
  canvas.width = width
  canvas.height = pageHeight
  const start = inset + 34 * unit
  const grid = pageHeight - start - bottom
  const layout = weekGrid(width / unit, grid / unit)
  const left = (layout.inset + layout.gutter + layout.gap / 2) * unit
  const column = layout.column * unit
  const ctx = canvas.getContext('2d')
  const { colors } = data
  const ink = colors.onSurface, secondary = colors.onSurfaceVariant
  function box(x: number, y: number, w: number, h: number, r: number, c: string) {
    r = Math.min(r, w/2, h/2)
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
    ctx.fill()
  }
  function label(s: string, x: number, y: number, size: number, c = ink, weight = 400, max = 1100) {
    ctx.fillStyle = c
    ctx.font = weight + ' ' + size + 'px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(s, x, y, max)
  }
  ctx.fillStyle = colors.surface
  ctx.fillRect(0, 0, width, pageHeight)
  weekdays.forEach((day, i) => label(day, left+(i+.5)*column, inset+17*unit, 12*unit, ink, 500))
  for (const [i, slot] of data.slots.entries()) {
    const y = start + (6 + i * layout.stride) * unit
    if (i) box(layout.inset * unit, y - 4 * unit, width - 2 * layout.inset * unit, Math.max(1,unit/2), 0, colors.outlineVariant)
    const line = Math.min(layout.row / 6, 13) * unit
    const center = y + layout.row * unit / 2
    const axis = (layout.inset + layout.gutter / 2) * unit
    const first = center - slot.times.length * line / 2
    label(slot.label, axis, first, 10*unit, ink, 500)
    slot.times.forEach((t,j) => label(t, axis, first + (j + 1) * line, 9*unit, secondary))
  }
  for (const c of data.cards.slice().sort((a, b) => Number(a.on) - Number(b.on))) {
    const cell = weekBox(layout, c)
    const x = cell.x * unit, w = cell.width * unit
    const top = start + cell.y * unit, height = cell.height * unit
    const y = top + cell.insetTop * unit, h = cell.faceHeight * unit
    const classic = c.on && data.weekStyle === classicStyle
    const fill = c.on ? c.color : colors.surfaceContainerLow
    if (c.matches.length > 1)
      box(x + unit, top - unit, w, height, 12*unit, data.dark ? colors.outline : colors.outlineVariant)
    box(x, top, w, height, 12*unit, fill)
    if (classic || !c.on) {
      ctx.lineWidth = classic ? 1.5*unit : unit
      ctx.strokeStyle = classic ? colors.surfaceVariant : colors.outline
      if (!c.on) ctx.setLineDash([4*unit, 3*unit])
      ctx.stroke()
      if (!c.on) ctx.setLineDash([])
    }
    if (c.badge) {
      const selected = c.badge === '选'
      box(x+w-15*unit, y+2*unit, 14*unit, 11*unit, 4*unit, selected ? colors.primary : colors.tertiaryContainer)
      label(c.badge, x+w-8*unit, y+7.5*unit, 8*unit, selected ? colors.onPrimary : colors.onTertiaryContainer, 500, 10*unit)
    }
    const lines: string[] = []
    for (const part of [c.short, c.from === c.to && h < 64*unit ? '' : layout.wide ? c.fullRoom : c.place].join('\n').split('\n')) {
      let line = ''
      ctx.font = '500 '+10*unit+'px sans-serif'
      for (const ch of part) {
        if (line && ctx.measureText(line + ch).width > w-4*unit) {
          lines.push(line)
          line = ''
        }
        line += ch
      }
      if (line) lines.push(line)
    }
    const count = Math.min(lines.length, Math.floor((h/unit - (c.badge ? 15 : 6)) / 12))
    for (let i = 0; i < count; i++) {
      const t = i === count - 1 && count < lines.length ? lines[i].slice(0, 3) + '…' : lines[i]
      label(
        t,
        x + w/2,
        y + h / 2 + (c.badge ? 4*unit : 0) + (i - (count - 1) / 2) * 12*unit,
        10*unit,
        classic ? colors.primary : c.on ? ink : secondary,
        i ? 400 : 600,
        w-4*unit,
      )
    }
  }
}

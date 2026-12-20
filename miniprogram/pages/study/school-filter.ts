import { shorten } from '../../calendar'
import { activeRules } from '../../rules'
import { owner, Tap } from '../../state'
import { enterLayer } from '../../navigation'
import type { emptyFilters } from '../../school'

type TextKey = 'teacher' | 'room' | 'clazz'
type Menu = {
  key: TextKey | 'week'
  items: { label: string; value: string | number }[]
  left: number
  top: number
  width: number
  height: number
}
export const schoolFilterData = {
  schoolMenu: null as Menu | null,
  schoolHint: { raw: '', display: '' },
}
type FilterHost = {
  data: typeof schoolFilterData & {
    sheet: string
    bottom: number
    draft: typeof emptyFilters
    filterOptions: Record<TextKey, string[]>
    weeks: string[]
  }
  createSelectorQuery(): WechatMiniprogram.SelectorQuery
  setData(data: Record<string, unknown>, done?: () => void): void
}

export const schoolFilterActions = {
  toggleSchoolOption(this: FilterHost, event: Tap) {
    const key = event.currentTarget.dataset.k as 'day' | 'period'
    const index = Number(event.currentTarget.dataset.i)
    this.setData({ ['draft.' + key]: this.data.draft[key] === index ? 0 : index })
  },
  hideSchoolMenu(this: FilterHost) {
    this.setData({ schoolMenu: null })
  },
  typeSchoolFilter(
    this: FilterHost,
    event: { currentTarget: { dataset: { k: TextKey } }; detail: { value: string } },
  ) {
    const key = event.currentTarget.dataset.k
    const raw = event.detail.value
    const change: Record<string, unknown> = { ['draft.' + key]: raw }
    if (key === 'room') change.schoolHint = { raw, display: shorten(raw, activeRules(owner())) }
    this.setData(change)
  },
  openSchoolMenu(this: FilterHost, event: Tap) {
    const key = event.currentTarget.dataset.k as Menu['key']
    const items: Menu['items'] = []
    if (key === 'week') {
      this.data.weeks.forEach((label, value) =>
        items.push({ value, label: value ? label : '不限周次' }),
      )
    } else {
      const options = this.data.filterOptions[key]
      const input = this.data.draft[key].trim()
      const needle = options.includes(input) ? '' : input.toLowerCase()
      const rules = activeRules(owner())
      items.push({ label: '不限' + event.currentTarget.dataset.label, value: '' })
      for (const value of options.slice(1)) {
        const label = key === 'room' ? shorten(value, rules) : value
        if (value.toLowerCase().includes(needle) || label.toLowerCase().includes(needle))
          items.push({ value, label })
      }
    }
    this.createSelectorQuery()
      .select('#schoolField' + key)
      .boundingClientRect((box) => {
        if (!box || this.data.sheet !== '筛选') return
        const screen = wx.getSystemInfoSync()
        const width = Math.min(360, screen.windowWidth - 32, Math.max(200, box.width))
        const below = screen.windowHeight - this.data.bottom - box.bottom - 4
        const above = box.top - screen.statusBarHeight - 4
        const height = Math.min(280, items.length * 48 + 16, Math.max(48, below, above))
        const top = below >= height ? box.bottom + 2 : box.top - height - 2
        const left = Math.min(screen.windowWidth - 16 - width, box.left)
        this.setData({ schoolMenu: { key, items, left, top, width, height } })
        enterLayer(this, '.dropdown')
      })
      .exec()
  },
  chooseSchoolOption(this: FilterHost, event: Tap) {
    const menu = this.data.schoolMenu
    if (!menu) return
    const item = menu.items[Number(event.currentTarget.dataset.i)]
    if (!item) return
    const change: Record<string, unknown> = { ['draft.' + menu.key]: item.value, schoolMenu: null }
    if (menu.key === 'room') change.schoolHint = { raw: item.value, display: item.label }
    this.setData(change)
  },
}

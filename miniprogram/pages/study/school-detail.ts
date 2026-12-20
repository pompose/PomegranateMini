import { shorten, weekdays } from '../../calendar'
import { activeRules } from '../../rules'
import { groupSchool, meetingKey } from '../../school'
import { owner, prefs, Tap } from '../../state'

type ClassRow = { index: number; name: string; usable: boolean; added: boolean; enrolled: boolean }
type Session = {
  id: string
  time: string
  weeks: string
  teachers: string[]
  room: string
  display: string
  classes: ClassRow[]
}
export const schoolDetailData = {
  schoolHeading: '',
  schoolSessions: [] as Session[],
  schoolExpanded: -1,
  schoolBodyHeight: 0,
  schoolCanAdd: false,
  schoolCanRemove: false,
}

export function schoolDetail(
  group: ReturnType<typeof groupSchool>[number],
  added: Set<string>,
  enrolled: Set<string>,
  expanded = -1,
) {
  const sessions = new Map<string, Session>()
  const add = new Set<string>()
  const remove = new Set<string>()
  const rules = prefs().compact ? activeRules(owner()) : null
  group.entries.forEach(({ meeting }, index) => {
    if (!meeting) return
    const { title, day, teacher, weeks, room } = meeting
    const periods = Array.from(new Set(meeting.sections)).sort((a, b) => a - b)
    const key = JSON.stringify([title, day, periods, teacher, weeks, room])
    let session = sessions.get(key)
    if (!session) {
      const first = periods[0],
        last = periods[periods.length - 1]
      const span =
        periods.length > 1 && last - first + 1 === periods.length
          ? first + '–' + last
          : periods.join(', ')
      session = {
        id: key,
        time: '星期' + weekdays[day] + ' · ' + span + ' 节',
        weeks,
        teachers: (teacher || '')
          .split(/[、,，;；\/]/)
          .map((s) => s.trim())
          .filter(Boolean),
        room,
        display: rules && room ? shorten(room, rules) : room,
        classes: [],
      }
      sessions.set(key, session)
    }
    const id = meetingKey(meeting)
    const usable = periods.some((n) => n >= 1 && n <= 12)
    if (added.has(id)) remove.add(id)
    else if (usable && !enrolled.has(id)) add.add(id)
    session.classes.push({
      index,
      name: (meeting.clazz || '').trim(),
      usable,
      added: added.has(id),
      enrolled: enrolled.has(id) && !added.has(id),
    })
  })
  const schoolSessions = Array.from(sessions.values())
  return {
    schoolHeading: group.title,
    schoolSessions,
    schoolExpanded: expanded,
    schoolBodyHeight: schoolSessions.length * 132 + 14,
    schoolCanAdd: add.size > 1,
    schoolCanRemove: remove.size > 1,
  }
}

type Host = {
  data: typeof schoolDetailData
  setData(patch: Partial<typeof schoolDetailData>, done?: () => void): void
  measureSchoolDetail(): void
}
export const schoolDetailActions = {
  measureSchoolDetail(this: Host) {
    if (typeof wx.createSelectorQuery !== 'function') return
    const sessions = this.data.schoolSessions
    wx.createSelectorQuery()
      .select('#schoolDetailContent')
      .boundingClientRect((rect) => {
        if (rect && rect.height > 0 && sessions === this.data.schoolSessions)
          this.setData({ schoolBodyHeight: Math.ceil(rect.height) })
      })
      .exec()
  },
  expandSchoolSession(this: Host, e: Tap) {
    const i = Number(e.currentTarget.dataset.i)
    this.setData({ schoolExpanded: this.data.schoolExpanded === i ? -1 : i }, () =>
      this.measureSchoolDetail(),
    )
  },
  openSchoolLink(e: Tap) {
    const { room, teacher } = e.currentTarget.dataset
    if (!room && !teacher) return
    wx.navigateTo({
      url:
        '/pages/feature/feature?title=' +
        encodeURIComponent(room ? '校园地图' : '教师信息') +
        '&word=' +
        encodeURIComponent(room || teacher),
    })
  },
}

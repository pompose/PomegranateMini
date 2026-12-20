import type { Row } from './academic'
export const statuses = ['全部', '未完成', '已完成', '待确认']
export const levels = ['全部等级', '高', '中', '低']
export const numeric = (s: string) =>
  (s == null ? undefined : s.trim()) && Number.isFinite(+s) ? +s : null
export function course(
  index: number,
  id: string,
  name: string,
  attribute: string,
  credits: number | null,
  earned: number | null,
  suggested: string,
  exemption: string,
) {
  return {
    index,
    id,
    name,
    attribute,
    credits,
    earned,
    suggested,
    exemption,
    status: earned === null || credits === null ? 3 : earned >= credits ? 2 : 1,
  }
}
type CreditCourse = ReturnType<typeof course>
export function progress(
  title: string,
  required: number | null,
  earned: number | null,
  courses: CreditCourse[],
) {
  const percent =
    required && earned !== null ? Math.min(100, Math.max(0, (100 * earned) / required)) : 0
  return {
    title,
    detail:
      '已获 ' +
      (earned == null ? '—' : earned) +
      ' / ' +
      (required == null ? '—' : required) +
      ' 学分',
    progress: { percent, required, earned, courses },
  }
}
export function filterCourses(courses: CreditCourse[], status: number, word: string) {
  const query = word.trim().toLowerCase()
  return courses.filter(
    (c) =>
      (!status || c.status === status) &&
      [c.id, c.name, c.attribute].some((x) => x.toLowerCase().includes(query)),
  )
}
export function alertRow(
  term: string,
  value: string,
  title: string,
  detail: string,
  pages: number,
): Row {
  const level = ({ 红色: '高', 黄色: '中', 蓝色: '低' } as Record<string, string>)[value] || value
  return { term, value: level, title: title || '学业预警', detail, pages }
}

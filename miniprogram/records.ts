import type { Row } from './academic'
export function enrollmentPlan(r: string[]): Row {
  const facts = [
    ['课程编号', r[2]],
    ['学分', r[5]],
    ['总学时', r[6]],
    ['课程属性', r[8]],
    ['考核方式', r[7]],
    ['开课单位', r[4]],
    ['考试课程', r[9]],
  ].filter(([, v]) => !!v)
  return {
    term: r[1],
    title: r[3],
    department: r[4],
    detail: [r[8], r[6] && r[6] + ' 学时', r[7]].filter(Boolean).join(' · '),
    value: r[5] + ' 学分',
    facts,
    more: facts.map((row) => row.join('　')).join('\n'),
  }
}
function statusKey(status: string) {
  const key = status.trim().replace(/審/g, '审').replace(/過/g, '过')
  if (/^(审核中|待审核|待审|审批中|待审批)$/.test(key)) return '审核中'
  if (/^(审核通过|已通过|通过|审批通过)$/.test(key)) return '审核通过'
  if (/^((审核|审批)?(未|不)通过|已?驳回)$/.test(key)) return '未通过'
  return status.trim()
}
export function exemption(r: string[]): Row {
  const [, , code, title, department, teacher, hours, credits, assessment, reason, status, date] =
    r.map((field) => field.trim())
  const decimal = (value: string) => (Number.isInteger(+value) ? (+value).toFixed(1) : value)
  return {
    title,
    code,
    department,
    application: { teacher, date, reason, assessment, status },
    detail: [teacher, date && '申请日期：' + date].filter(Boolean).join(' · '),
    value: statusKey(status),
    more: decimal(credits) + ' 学分 · ' + decimal(hours) + ' 学时 · ' + assessment,
  }
}
// Older local records combined the department, date and reason into two strings.
function restoreExemption(row: Row) {
  if (row.application) return row
  const [department, teacher] = row.detail.split(' · ')
  const lines = (row.more || '').split('\n')
  const read = (key: string) =>
    (lines.find((line) => line.startsWith(key)) || '').slice(key.length).trim()
  const [credits, hours, assessment] = (lines.pop() || '').split(' · ')
  return exemption([
    '',
    '',
    row.code || '',
    row.title,
    department || '',
    teacher || '',
    (hours || '').replace(' 学时', ''),
    (credits || '').replace(' 学分', ''),
    assessment || '',
    read('申请原因'),
    row.value === '暂无状态' ? '' : row.value || '',
    read('申请日期'),
  ])
}
export function exemptionView(
  rows: Row[],
  keyword: string,
  selected: string | null,
  expanded: Set<string>,
) {
  const items = rows.map(restoreExemption)
  const options = Array.from(new Set(items.map((row) => row.value || '')))
  const status = selected !== null && options.includes(selected) ? selected : null
  const query = keyword.trim().toLowerCase()
  const occurrences = new Map<string, number>()
  const list = items
    .map((row) => {
      const a = row.application!
      const base = JSON.stringify([row.code, a.teacher, a.date])
      const n = occurrences.get(base) || 0
      occurrences.set(base, n + 1)
      const identity = base + ':' + n
      return { ...row, identity, expanded: expanded.has(identity) }
    })
    .filter((row) => {
      if (status !== null && row.value !== status) return false
      if (!query) return true
      const a = row.application!
      return [
        row.title,
        row.code,
        a.teacher,
        row.department,
        a.assessment,
        a.status,
        row.value || '暂无审核状态',
        a.reason,
        a.date,
      ].some((v) => v && v.toLowerCase().includes(query))
    })
  return {
    list,
    exemptionStatus: status,
    exemptionCount: items.length,
    exemptionOptions: [null, ...options].map((value) => ({
      value,
      label: value === null ? '全部' : value || '暂无审核状态',
    })),
  }
}
export function audit(r: string[], report = ''): Row {
  return {
    title: r[1],
    detail: [r[0], r[2], r[3]].filter(Boolean).join(' · '),
    more: r[7],
    report,
    metrics: [
      ['学位绩点', r[4]],
      ['结业学分比率', r[5]],
      ['报名学分比率', r[6]],
    ].filter((x) => x[1]),
  }
}
export function auditBatch(options: { label: string; value: string }[], minor: boolean) {
  const sorted = options
    .slice()
    .sort((a, b) => (a.label === b.label ? 0 : a.label > b.label ? -1 : 1))
  if (sorted.some((b) => /主修|辅修|双学位/.test(b.label)))
    return sorted.find((b) => /辅修|双学位/.test(b.label) === minor)
  if (sorted.length === 1) return minor ? undefined : sorted[0]
  return sorted[minor ? 0 : 1]
}
export function reportPath(link: string) {
  const path = link.replace(/^https?:\/\/jwxt\.gdufe\.edu\.cn/i, '').replace(/&amp;/g, '&')
  if (!path || /^(?:\/\/|#)|:|\\|%2e/i.test(path)) return ''
  const relative = path.startsWith('/jsxsd/')
    ? path.slice(7)
    : path.startsWith('../')
      ? path.slice(3)
      : path.startsWith('/')
        ? ''
        : 'bygl/' + path.replace(/^\.\//, '')
  return relative.includes('..') ? '' : relative
}
export function demoReport(minor: boolean) {
  const text =
    'BT /F1 18 Tf 50 760 Td (Demo Graduation Audit) Tj 0 -30 Td /F1 12 Tf (' +
    (minor ? 'Finance' : 'Computer Science and Technology') +
    ') Tj 0 -22 Td (Degree GPA: ' +
    (minor ? '3.46' : '3.72') +
    ') Tj 0 -22 Td (Completion: ' +
    (minor ? '75%    Registration: 87.5%' : '92.5%    Registration: 100%') +
    ') Tj 0 -32 Td (Fictional data - for demonstration only.) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + text.length + ' >>\nstream\n' + text + '\nendstream',
  ]
  let file = '%PDF-1.4\n',
    xref = 'xref\n0 6\n0000000000 65535 f \n'
  objects.forEach((obj, i) => {
    xref += String(file.length).padStart(10, '0') + ' 00000 n \n'
    file += i + 1 + ' 0 obj\n' + obj + '\nendobj\n'
  })
  return file + xref + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + file.length + '\n%%EOF\n'
}

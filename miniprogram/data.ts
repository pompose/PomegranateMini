import { serviceRequest } from './campus-network'
import { availability } from './campus'
import { enrollmentPlan, exemption, audit, auditBatch } from './records'
import { selectOptions } from './program'
import { progress, course, alertRow } from './progress'
import { schoolSamples } from './school'
import { iso, localDate, beijing } from './study'
import { phones, sites, places, names } from './fixtures'
import { Row, clean, query, request, records } from './academic'
import { demo, prefs, account, key } from './state'
import { semester, shift, weekdays, Course } from './calendar'
const rooms = ['博学楼405', '立德楼321', '敏学楼206', '乐学楼503', '尚学楼307']
export const departments =
  '信息学院 数学学院 外国语学院 经济学院 体育学院 人文学院 管理学院 艺术学院'.split(' ')
export const teachers = '林知远 陈思雨 周明 李若溪 王晨'
  .split(' ')
  .map((title, i) => ({ title, detail: departments[i] }))
for (const [i, x] of [...'赵吴郑孙何许曹蒋沈韩唐罗'].entries()) {
  '知行 雨桐 景川 安宁 思远'
    .split(' ')
    .forEach((n, j) => teachers.push({ title: x + n, detail: departments[(i + j) % 8] }))
}
const date = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('/')
export function samples(type: string, term: string, field = 0): Row[] {
  switch (type) {
    case '全校课表':
      return schoolSamples(
        term,
        teachers.map((t) => t.title),
      )
    case '教师信息':
      return teachers.map((t, i) => ({
        title: t.title,
        department: t.detail,
        detail: t.detail + ' · 工号 demo-teacher-' + (i + 1),
        facts: [
          ['工号', 'demo-teacher-' + (i + 1)],
          ['院系', t.detail],
          ['科室', '教学研究室'],
          ['职称', '副教授'],
          ['教职工类别', '专任教师'],
          ['学历', '研究生'],
          ['学位', '博士'],
          ['研究方向', '教学与研究（演示）'],
        ],
        more: '这是一份虚构的教师资料，仅供功能演示。',
      }))
    case '考试安排':
      return Array.from({ length: 36 }, (_, i) => {
        const past = i >= 24,
          j = i % 24
        const today = localDate(beijing())
        const base =
          term === semester()
            ? shift(today, 7)
            : new Date(+term.slice(0, 4) + 1, term.endsWith('1') ? 0 : 5, 8)
        const day = past ? shift(today, -7 - j) : shift(base, Math.floor(i / 2))
        const am = past || i % 2 === 0
        return {
          title: past ? (j === 0 ? '大学英语' : names[j]) + '阶段测验' : names[j],
          detail:
            date(day) +
            (past || i % 2 === 0 ? ' 09:00–11:00' : ' 14:00–16:00') +
            '\n广州校区 · ' +
            rooms[j % 5],
          value: past ? '已结束' : '',
          exam: {
            id: past ? (j ? 'DEMO-FINISHED-' + j : 'DEMO-FINISHED') : 'DEMO' + (i + 1),
            date: iso(day),
            from: am ? '09:00' : '14:00',
            to: am ? '11:00' : '16:00',
            room: rooms[j % 5],
            campus: '广州校区',
          },
        }
      })
    case '成绩': {
      const scores: Record<number, string> = {
        0: '54',
        1: '58',
        3: '优',
        5: '56',
        6: '良',
        9: '46',
        12: '中',
      }
      const grade = (i: number, value: string, kind: string, offset: number) => ({
        title: names[i],
        grade: {
          id: 'DEMO' + (i + 1),
          term: semester(new Date(), offset),
          regular: '90', lab: i ? '' : '88', final: value,
          hours: '48', assessment: '考查', category: '专业基础课', note: '演示数据',
          credits: '3',
          attribute: i % 5 ? '必修' : '选修',
          kind,
        },
        detail: semester(new Date(), offset) + ' · 3 学分 · ' + kind,
        value,
        more:
          'DEMO' +
          (i + 1) +
          ' · ' +
          (i % 5 ? '必修' : '选修') +
          ' · 48 学时\n平时成绩  90' +
          (i ? '' : '\n实验成绩  88') +
          '\n期末成绩  ' +
          value +
          '\n总评成绩  ' +
          value,
      })
      return [
        ...names.map((_, i) =>
          grade(
            i,
            scores[i] || String(98 - (i % 14) * 2),
            '正常考试',
            i ? -Math.floor(i / 20) : -1,
          ),
        ),
        grade(0, '57', '补考', -1),
        grade(0, '76', '重修', 0),
        grade(1, '83', '重修', 0),
        grade(9, '57', '补考', 0),
        grade(22, '52', '重修', 0),
      ]
    }
    case '等级成绩':
      return Array.from({ length: 18 }, (_, i) => ({
        title: [
          '大学英语四级',
          '大学英语六级',
          '全国计算机等级二级',
          '全国计算机等级三级',
          '普通话水平测试',
          '商务英语',
        ][i % 6],
        detail: +term.slice(0, 4) - Math.floor(i / 6) + (i % 2 ? '/12/15' : '/06/15'),
        value: i % 6 < 2 ? String(568 - i * 3) : '优秀',
      }))
    case '执行计划':
      return names.map((name, i) =>
        enrollmentPlan([
          '',
          semester(new Date(), Math.min(1, Math.floor(i / 20) - 1)),
          'DEMO' + (i + 1),
          name,
          departments[i % 8],
          '3',
          '48',
          '考试',
          '必修',
          '是',
        ]),
      )
    case '学业进度':
      return '通识教育课程 专业基础课程 专业核心课程 专业方向课程 跨学科课程 创新创业 实践教学 毕业论文与设计'
        .split(' ')
        .map((title, i) =>
          progress(
            i === 1 && field ? '辅修专业课程' : title,
            72,
            18 + 3 * i,
            Array.from({ length: 24 }, (_, n) =>
              course(
                n,
                'DEMO-' + i + '-' + n,
                names[(i * 7 + n) % names.length],
                n < 6 ? '必修' : '选修',
                3,
                n < 6 + i ? 3 : 0,
                String(Math.floor(n / 2) + 1),
                '',
              ),
            ),
          ),
        )
    case '学业预警':
      return names
        .slice(0, 30)
        .map((title, i) =>
          alertRow(
            term,
            i % 7 === 0 ? '高' : i % 7 < 3 ? '中' : '低',
            title + '：请关注学分完成情况（演示）',
            '还需 ' + ((i % 3) + 1) + ' 学分',
            3,
          ),
        )
    case '免听申请':
      return names
        .slice(0, 20)
        .map((name, i) =>
          exemption([
            '',
            '',
            'DEMO-EX-' + i,
            name,
            departments[i % 8],
            teachers[i].title,
            '32',
            '2',
            '考试',
            '演示免听申请',
            i % 3 ? '审核通过' : '审核中',
            term.slice(0, 4) + '-09-01',
          ]),
        )
    case '毕业审核':
      return [
        audit(
          [
            term.slice(0, 4),
            ...(field
              ? [
                  '金融学辅修资格审核',
                  '辅修',
                  '自主申请',
                  '3.46',
                  '75%',
                  '87.5%',
                  '演示数据，尚有选修学分待修读',
                ]
              : [
                  '计算机科学与技术毕业预审',
                  '主修',
                  '自动审核',
                  '3.72',
                  '92.5%',
                  '100%',
                  '演示数据，尚有毕业设计学分待录入',
                ]),
          ],
          'demo',
        ),
      ]
    default:
      return []
  }
}
interface ResponseData {
  code: number
  data: {
    total?: number
    actualTotal?: number
    offset?: number
    list: Record<string, string>[]
    dataList: Record<string, string>[]
  }
}
function external(url: string, data?: object): Promise<ResponseData> {
  return new Promise((resolve, reject) =>
    serviceRequest({
      url,
      method: data ? 'POST' : 'GET',
      data,
      timeout: 20000,
      success: (r) =>
        r.statusCode === 200
          ? resolve(r.data as unknown as ResponseData)
          : reject(Error('请求失败 ' + r.statusCode)),
      fail: (e) => reject(Error(e.errMsg)),
    }),
  )
}
export async function load(
  type: string,
  term: string,
  word: string,
  page: number,
  field = 0,
  offCampus = false,
  campus = prefs().campus,
): Promise<Row[]> {
  switch (type) {
    case '常用网站':
      return sites.map(([title, url]) => ({ title, detail: url, url }))
    case '紧急电话':
      return (campus ? phones.slice(4) : phones.slice(0, 4)).map(([title, detail]) => ({
        title,
        detail,
      }))
    case '校园地图':
      return places[campus]
    case '自定义课程':
      return ((wx.getStorageSync('added:' + key(term)) || []) as Course[]).map((c) => ({
        title: c.title,
        detail: [
          '星期' +
            weekdays[c.day] +
            ' ' +
            c.sections[0] +
            (c.sections.length > 1 ? '–' + c.sections.slice(-1)[0] : '') +
            ' 节',
          c.weeks,
        ].join(' · '),
        more: [c.teacher, c.room].filter(Boolean).join(' · '),
      }))
    case '教学通知':
      return query(type, term, word, page, field)
    case '图书馆': {
      if (!word) return []
      const r = await external('https://lib.gdufe.edu.cn/meta-local/opac/search/', {
        indexName: 'idx.opac',
        sortField: 'relevance',
        sortType: 'desc',
        collapseField: 'groupId',
        page,
        pageSize: 20,
        filterFieldList: [],
        queryFieldList: [
          {
            logic: 0,
            field: ['all', 'titles', 'authors', 'isbns'][field],
            operator: field === 3 ? '=' : '*',
            values: [word],
          },
        ],
      })
      if (+r.code !== 0) throw Error('馆藏查询失败')
      const books = r.data.dataList || []
      const total = r.data.total == null ? r.data.actualTotal : r.data.total
      return books
        .filter((b) => b.bibId && b.title)
        .map((b) => {
          const count = availability(b)
          return {
            resourceId: String(b.bibId),
            url:
              'https://lib.gdufe.edu.cn/space/searchDetailLocal/' +
              encodeURIComponent(String(b.bibId)),
            title: clean(String(b.title)),
            author: clean(String(b.author || '')),
            detail: [b.author, b.publisher, b.pub_year]
              .filter(Boolean)
              .map((v) => clean(String(v)))
              .join(' · '),
            value: count === null ? '' : count + ' 册可借',
            pages: total == null ? (books.length === 20 ? page + 1 : page) : Math.ceil(total / 20),
          }
        })
    }
    case '宣讲会': {
      const params = {
        k: word,
        type: offCampus ? 'outer' : 'inner',
        day: '',
        panel_name: '',
        panel_id: '',
        professionals: '',
        work_city: '',
        is_yun_career: '',
        status: ['', 'not_started', 'ongoing', 'ended'][field],
        order: 'time',
        start_page: '1',
        start: String(page),
        count: '15',
        with_counts: '1',
      }
      const r = await external(
        'https://grad.gdufe.edu.cn/module/getcareers?' +
          Object.entries(params)
            .map(([k, v]) => k + '=' + encodeURIComponent(v))
            .join('&'),
      )
      if (+r.code !== 1 || !Array.isArray(r.data == null ? undefined : r.data.list))
        throw Error('宣讲会查询失败')
      return r.data.list.map((t) => ({
        title: t.meet_name || t.company_name,
        company: t.meet_name && t.meet_name !== t.company_name ? t.company_name : '',
        resourceId: String(t.career_talk_id),
        more: [
          ['单位', t.company_name],
          ['行业', t.industry_category],
          ['性质', t.company_property],
          ['规模', t.scale],
          ['专业要求', t.professionals],
          ['工作城市', t.job_city],
        ]
          .filter(([, v]) => !!v)
          .map(([k, v]) => k + '　' + v)
          .join('\n'),
        detail: [
          (t.meet_day || '').replace(/^(\d{4})-0?(\d+)-0?(\d+)$/, '$1年$2月$3日') +
            ' ' +
            [t.meet_time, t.meet_end_time].filter(Boolean).join('–'),
          [...new Set([t.school_name, t.address, t.room].filter(Boolean))].join(' · '),
        ]
          .filter(Boolean)
          .join('\n'),
        value: String(t.career_state) === '1' && String(t.overdue) !== '0' ? '已取消' : '',
        pages: Math.ceil(Number(r.data.total || r.data.list.length) / 15),
        url: 'https://grad.gdufe.edu.cn/detail/career?id=' + t.career_talk_id,
      }))
    }
    case '四六级':
      return [
        {
          title: '全国大学英语四、六级考试',
          detail: '考试安排与报名',
          url: 'https://cet.neea.edu.cn/',
        },
        { title: '成绩查询', detail: '中国教育考试网', url: 'https://cet.neea.edu.cn/cet/' },
      ]
  }
  if (demo()) {
    const list = samples(type, term, field)
    if (type === '教师信息') {
      const matches = list.filter(
        (r) => r.title.includes(word.trim()) || (r.department || '').includes(word.trim()),
      )
      return matches
        .slice((page - 1) * 12, page * 12)
        .map((r) => ({ ...r, pages: Math.max(1, Math.ceil(matches.length / 12)) }))
    }
    return type === '学业预警' ? list.slice((page - 1) * 10, page * 10) : list
  }
  if (type === '宿舍水电')
    return [
      {
        title: type,
        detail: '复制学校服务入口',
        url: 'https://cardsp.gdufe.edu.cn/plat/',
      },
    ]
  if (!account()) throw Error('请先登录教务系统')
  if (type === '毕业审核') {
    const html = await request('bygl/bybm')
    const batch = auditBatch(selectOptions(html, 'bybm'), field === 1)
    return batch ? records(await request('bygl/bybmcz.do', { bybm: batch.value }), type) : []
  }
  return query(type, term, word, page, field)
}

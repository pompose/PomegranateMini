const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = process.env.POMEGRANATE_COMPOSE || path.resolve(__dirname, '../../Pomegranate')
const source = path.join(root,'shared/src/com/chow/pomegranate/ui/screen/main/modules/ModulesScreen.kt')
const ids = 'OTP EmergencyContact Teachers UsefulWebsites CampusMap CampusCard Library CareerTalks CourseSelection CourseTimetable CampusCalendar ExamSchedule CET Transcript Exemption AcademicNotice AcademicProgram AcademicPlan AcademicProgress AcademicAlert Extracurricular GraduationAudit'.split(' ')
const names = 'OTP 紧急电话 教师信息 常用网站 校园地图 用电查询 图书馆 宣讲会 选课系统 全校课表 校历 考试安排 四六级 成绩 免听申请 教学通知 培养方案 执行计划 学业进度 学业预警 第二课堂 毕业审核'.split(' ')
test('模块入口与 Compose 顺序一致', {skip: !process.env.POMEGRANATE_COMPOSE && !fs.existsSync(root) && '未找到同级 Compose 项目'}, () => {
  const src = fs.readFileSync(source,'utf8').split('private val moduleSections')[1].split('@Composable')[0]
  assert.deepEqual(Array.from(src.matchAll(/Module\.(\w+)/g), m=>m[1]), ids)
  const mini = fs.readFileSync(path.join(__dirname,'../miniprogram/pages/index/index.ts'),'utf8').split('const sections:')[1].split('const modules =')[0]
  const groups = Array.from(mini.matchAll(/\[\s*'[^']+',\s*'([^']+)'/g),m=>m[1].split(' '))
  assert.deepEqual(groups.map(g=>g.length),[8,8,6])
  assert.deepEqual(groups.flat(), names)
})
test('地图筛选图标允许按主题换色', () => {
  for (let i=0;i<10;i++) {
    const svg=fs.readFileSync(path.join(__dirname,'../miniprogram/assets/CampusGroup'+i+'.svg'),'utf8')
    assert.match(svg, /#[0-9a-f]{6}/i)
    assert.doesNotMatch(svg, /="white"/)
  }
})

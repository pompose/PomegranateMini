import { demo, insets } from './state'
import { toolbar, Action } from './navigation'
const actionMap: Record<string, Action[]> = {
  登录: [],
  WebVPN: [],
  一卡通登录: [],
  四六级: [
    { label: '考试提醒', icon: 'Info' },
    { label: '刷新', icon: 'Refresh' },
  ],
  图书馆: [],
  常用网站: [],
  紧急电话: [],
  校园地图: [],
  自定义课程: [{ label: '添加课程', icon: 'Add' }],
  设置: [],
  名称替换: [{ label: '新增规则', icon: 'Add' }],
  OTP: [{ label: '选择账户', icon: 'CourseChecklist' }],
}
export function barForFeature(title: string) {
  return toolbar(
    title,
    actionMap[title] || [{ label: '刷新', icon: 'Refresh' }],
    insets().barSpace,
    demo() && !['登录','WebVPN','一卡通登录'].includes(title),
  )
}

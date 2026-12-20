import { clearCard } from './campus-card'
import { disconnectVpn } from './campus-network'
import { clearReport, clearSession } from './academic'
import { disconnect } from './activity'
import { account } from './state'

// Remember only user-selected IDs. Passwords and verification codes never go into storage.
const savedKey = 'savedStudentIds'
export function savedIds(): string[] {
  const value = wx.getStorageSync(savedKey)
  return Array.isArray(value) ? value.filter(id => typeof id === 'string' && /^\d{1,11}$/.test(id)) : []
}
export function rememberId(id: string, enabled: boolean) {
  const others = savedIds().filter(value => value !== id)
  if (enabled && /^\d{1,11}$/.test(id)) others.unshift(id)
  wx.setStorageSync(savedKey, others)
}
export function savedProfiles() {
  return savedIds().filter(id => id !== account()).map(id => ({
    id, name: wx.getStorageSync('nickname:user-' + id) || id,
    avatar: wx.getStorageSync('avatar:user-' + id) || '',
  }))
}
export function logoutAccount() {
  const user = account()
  if (!user) return
  const id = 'user-' + user
  const avatar = wx.getStorageSync('avatar:' + id)
  const fs = wx.getFileSystemManager()
  if (typeof avatar === 'string' && avatar.startsWith(wx.env.USER_DATA_PATH + '/pom-avatar-'))
    fs.unlink({ filePath: avatar, fail: () => {} })
  const prefix = 'examTable:' + id + ':'
  for (const k of wx.getStorageInfoSync().keys) {
    if (k.startsWith(prefix) && /^\d{4}-\d{4}-[12]$/.test(k.slice(prefix.length))) {
      const path = wx.env.USER_DATA_PATH + '/exam-' + encodeURIComponent(id) + '-' + k.slice(prefix.length) + '.json'
      fs.unlink({ filePath: path, fail: () => {} })
    }
    if (k.includes(':' + id + ':') || ['avatar:', 'nickname:', 'rules:'].some(p => k === p + id))
      wx.removeStorageSync(k)
  }
  clearCard()
  disconnectVpn()
  clearSession()
  disconnect()
  clearReport()
  wx.removeStorageSync('account')
}

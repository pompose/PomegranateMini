import { OtpAccount, totp } from './otp'

// encrypt is available on the asynchronous APIs. Never fall back to plaintext storage.
type Runtime = { getAppBaseInfo?: () => { SDKVersion: string } }
export function encryptedStorageAvailable() {
  const api = wx as typeof wx & Runtime
  const sdk = api.getAppBaseInfo ? api.getAppBaseInfo().SDKVersion : wx.getSystemInfoSync().SDKVersion
  const [major, minor, patch] = (sdk || '').split('.').map(Number)
  return major > 2 || (major === 2 && (minor > 21 || (minor === 21 && patch >= 3)))
}
export async function readEncrypted(key: string): Promise<unknown> {
  if (!encryptedStorageAvailable()) throw Error('请更新微信以使用加密存储')
  if (!wx.getStorageInfoSync().keys.includes(key)) return undefined
  return new Promise((resolve, reject) => {
    wx.getStorage({ key, encrypt: true, success: r => resolve(r.data), fail: () => reject(Error('无法读取加密数据，请重试')) })
  })
}
export async function writeEncrypted(key: string, data: unknown) {
  if (!encryptedStorageAvailable()) throw Error('请更新微信以使用加密存储')
  return new Promise<void>((resolve, reject) => {
    wx.setStorage({ key, encrypt: true, data, success: () => resolve(), fail: () => reject(Error('未能保存，请检查剩余空间后重试')) })
  })
}

const key = 'otp.accounts.v1'
export const personalCodes: OtpAccount[] = []
let loading: Promise<void> | undefined
let saving = false
export function loadCodes() {
  if (!loading) loading = readEncrypted(key).then(data => {
    if (data === undefined) return
    try {
      if (!Array.isArray(data)) throw Error()
      for (const entry of data) {
        if (!entry || typeof entry.label !== 'string' || typeof entry.issuer !== 'string' ||
            typeof entry.secret !== 'string' || !Number.isSafeInteger(entry.period) ||
            !Number.isInteger(entry.digits)) throw Error()
        totp(entry.secret, entry.digits, entry.period)
      }
      personalCodes.splice(0, personalCodes.length, ...data)
    } catch { throw Error('无法读取 OTP 账户，已保留原数据') }
  }).catch(e => { loading = undefined; throw e })
  return loading
}
export async function saveCodes(next: OtpAccount[]) {
  if (saving || !loading) throw Error('请等待 OTP 账户加载或保存完成')
  saving = true
  try {
    await loading
    await writeEncrypted(key, next)
    personalCodes.splice(0, personalCodes.length, ...next)
  } finally { saving = false }
}

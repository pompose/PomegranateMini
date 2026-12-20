// SHA-1 is used only for interoperability with the original TOTP accounts.
function rotate(n: number, s: number) {
  return (n << s) | (n >>> (32 - s))
}
function bytes(n: number, size: number) {
  return Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** (size - i - 1)) & 255)
}
function sha1(input: number[]) {
  const data = input.concat(128)
  while (data.length % 64 !== 56) data.push(0)
  data.push(...bytes(input.length * 8, 8))
  let h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]
  const w = new Int32Array(80)
  for (let pos = 0; pos < data.length; pos += 64) {
    let [a, b, c, d, e] = h
    for (let i = 0; i < 80; i++) {
      const j = pos + i * 4
      w[i] =
        i < 16
          ? (data[j] << 24) | (data[j + 1] << 16) | (data[j + 2] << 8) | data[j + 3]
          : rotate(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1)
      const f =
        i < 20 ? (b & c) | (~b & d) : i >= 40 && i < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d
      const k = [0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xca62c1d6][Math.floor(i / 20)]
      const t = (rotate(a, 5) + f + e + k + w[i]) | 0
      e = d
      d = c
      c = rotate(b, 30)
      b = a
      a = t
    }
    h = h.map((v, i) => (v + [a, b, c, d, e][i]) >>> 0)
  }
  return h.flatMap((n) => bytes(n, 4))
}
export function totp(
  secret: string,
  digits = 6,
  period = 30,
  time = Math.floor(Date.now() / 1000),
) {
  let bits = '',
    key: number[] = []
  for (const c of secret.toUpperCase().replace(/[\s=-]/g, '')) {
    const n = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c)
    if (n < 0) throw Error('密钥格式错误')
    bits += n.toString(2).padStart(5, '0')
    if (bits.length >= 8) {
      key.push(parseInt(bits.slice(0, 8), 2))
      bits = bits.slice(8)
    }
  }
  if (!key.length || ![6, 7, 8].includes(digits) || !Number.isInteger(period) || period < 1)
    throw Error('请检查密钥、位数和有效期')
  if (key.length > 64) key = sha1(key)
  const pad = (v: number) => Array.from({ length: 64 }, (_, i) => (key[i] || 0) ^ v)
  const hash = sha1(pad(92).concat(sha1(pad(54).concat(bytes(Math.floor(time / period), 8)))))
  const pos = hash[19] & 15
  const number = hash.slice(pos, pos + 4).reduce((n, x) => n * 256 + x, 0) & 0x7fffffff
  return String(number % 10 ** digits).padStart(digits, '0')
}
export type OtpAccount = {
  issuer: string
  label: string
  secret: string
  digits: number
  period: number
}
export function parseOtp(uri: string): OtpAccount {
  const parts = uri.trim().match(/^otpauth:\/\/totp\/([^?]+)\?(.+)$/i)
  if (!parts) throw Error('此链接无法用于添加 OTP 账户')
  const params: Record<string, string> = {}
  for (const p of parts[2].split('&')) {
    const i = p.indexOf('=')
    if (i > 0) params[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1))
  }
  if ((params.algorithm || 'SHA1').toUpperCase() !== 'SHA1') throw Error('仅支持 SHA1')
  const label = decodeURIComponent(parts[1]).split(':')
  const issuer = params.issuer || (label.length > 1 ? label.shift()! : '')
  const account = {
    issuer,
    label: label[label.length - 1].trim(),
    secret: params.secret || '',
    digits: Number(params.digits || 6),
    period: Number(params.period || 30),
  }
  totp(account.secret, account.digits, account.period)
  return account
}

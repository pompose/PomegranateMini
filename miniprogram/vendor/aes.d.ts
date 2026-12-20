// aes-js 3.1.2 (CommonJS distribution, see ../licenses/aes-js.txt).
export const ModeOfOperation: { cbc: new (key: Uint8Array, iv: Uint8Array) => { encrypt(data: Uint8Array): Uint8Array } }
export const padding: { pkcs7: { pad(data: Uint8Array): Uint8Array } }
export const utils: { utf8: { toBytes(input: string): Uint8Array } }

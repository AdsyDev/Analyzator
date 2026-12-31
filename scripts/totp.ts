// Codul TOTP (RFC 6238: SHA-1, 30 de secunde, 6 cifre), ca în Google Authenticator sau Microsoft Authenticator. Doar pentru
// contul temporar din verificarea live și pentru testele de securitate; aplicația nu calculează coduri.
import { createHmac } from 'node:crypto'

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function totp(secret: string, atMs: number): string {
  const bits = [...secret.replace(/=+$/, '').toUpperCase()].map((c) => {
    const v = BASE32.indexOf(c)
    if (v < 0) throw new Error('Secret TOTP invalid.')
    return v.toString(2).padStart(5, '0')
  }).join('')
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(atMs / 30_000)))
  const mac = createHmac('sha1', key).update(counter).digest()
  const offset = mac[19]! & 0xf
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

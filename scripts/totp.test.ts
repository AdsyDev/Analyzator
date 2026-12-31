import { test } from 'node:test'
import assert from 'node:assert/strict'
import { totp } from './totp.ts'

test('totp: vectorii SHA-1 din RFC 6238, ultimele 6 cifre', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']] as const) {
    assert.equal(totp(secret, seconds * 1000), code)
  }
  assert.throws(() => totp('0189', 0))
})

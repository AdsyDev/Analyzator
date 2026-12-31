import { test } from 'node:test'
import assert from 'node:assert/strict'
import { passedMfa } from './mfa.ts'
import { fakeJwt } from './test-token.ts'

test('passedMfa: doar aal2 trece; aal1, lipsa câmpului și un token ilizibil nu', () => {
  assert.equal(passedMfa(`Bearer ${fakeJwt('u')}`), true)
  assert.equal(passedMfa(`bearer  ${fakeJwt('u')}`), true)
  assert.equal(passedMfa(`Bearer ${fakeJwt('u', 'aal1')}`), false)
  assert.equal(passedMfa(`Bearer a.${btoa('{}')}.b`), false)
  assert.equal(passedMfa(`Bearer a.${btoa('null')}.b`), false)
  for (const t of ['', 'Bearer x', 'Bearer a.%%%.b']) assert.equal(passedMfa(t), false, t)
})

test('passedMfa: citește payload-ul base64url, cu caractere în afara ASCII', () => {
  const payload = Buffer.from(JSON.stringify({ name: 'Ștefan ÿþ>>>???', aal: 'aal2' })).toString('base64url')
  assert.equal(passedMfa(`Bearer a.${payload}.b`), true)
})

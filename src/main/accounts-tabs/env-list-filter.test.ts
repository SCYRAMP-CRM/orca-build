import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { mayShowName, mayShowValue } from '../../shared/accounts-tabs/codebase-tabs'
import { mayListValue } from './env-list-filter'

const listed = (name: string, value: string): boolean =>
  mayShowName(name) && mayShowValue(name, value) && mayListValue(name, value)

describe('what the list may show in plain', () => {
  it('hides the four examples of the security check (made-up values)', () => {
    expect(listed('NEXT_PUBLIC_ADMIN_PW', 'hunter2hunter2')).toBe(false)
    expect(
      listed(
        'NEXT_PUBLIC_WEBHOOK',
        `https://hooks.example.test/T000/B000/${randomBytes(12).toString('hex')}`
      )
    ).toBe(false)
    expect(listed('NEXT_PUBLIC_VAL', randomBytes(24).toString('base64url').slice(0, 32))).toBe(
      false
    )
    expect(listed('VITE_STRIPE_PUBLISHABLE', `pk_live_${randomBytes(12).toString('hex')}`)).toBe(
      false
    )
  })

  it('keeps plain settings and a plain public address visible', () => {
    expect(listed('PORT', '4000')).toBe(true)
    expect(listed('NODE_ENV', 'production')).toBe(true)
    expect(listed('NEXT_PUBLIC_API_URL', 'https://api.example.test')).toBe(true)
    expect(listed('NEXT_PUBLIC_SITE', 'https://shop.example.test/app')).toBe(true)
    expect(listed('LOG_LEVEL', 'info')).toBe(true)
  })

  it('hides the spellings and shapes the second check found (PSW, PSWD, BEARER, a short mixed value, an authenticator seed)', () => {
    for (const name of [
      'VITE_PSW',
      'NEXT_PUBLIC_PSWD',
      'VITE_P4SS',
      'VITE_PSSWD',
      'NEXT_PUBLIC_ROOT',
      'NEXT_PUBLIC_ADMIN',
      'VITE_BEARER',
      'VITE_RECOVERY',
      'VITE_MNEMONIC',
      'VITE_CVV',
      'PUBLIC_ACCESS_TOTP',
      'VITE_OTP'
    ]) {
      expect(listed(name, 'abc'), name).toBe(false)
    }
    expect(listed('VITE_ID', 'a1b2c3d4e5f6g7h8')).toBe(false)
    expect(listed('VITE_ID', 'JBSWY3DPEHPK3PXP')).toBe(false)
    expect(listed('VITE_NAME', 'Made Up Shop')).toBe(true)
    expect(listed('PORT', '4000')).toBe(true)
  })

  it('hides more whenever there is doubt', () => {
    for (const name of [
      'NEXT_PUBLIC_PWD',
      'VITE_SIGNING',
      'PUBLIC_AUTH_URL',
      'NEXT_PUBLIC_DSN',
      'PUBLIC_SALT',
      'VITE_PRIVATE_X',
      'NEXT_PUBLIC_PIN',
      'PUBLIC_CODE',
      'NEXT_PUBLIC_CRED'
    ]) {
      expect(listed(name, 'abc')).toBe(false)
    }
    expect(listed('NEXT_PUBLIC_API', 'https://user:pass@api.example.test')).toBe(false)
    expect(listed('NEXT_PUBLIC_API', 'https://api.example.test/x?code=abcdefghijkl')).toBe(false)
    expect(listed('NEXT_PUBLIC_API', 'https://api.example.test/aaaaaaaaaaaaaaaaaaaaaaaa')).toBe(
      false
    )
    expect(listed('NEXT_PUBLIC_ID', 'AK' + 'IA0123456789ABCDEF')).toBe(false)
    expect(listed('NEXT_PUBLIC_ID', 'eyJhbGciOi.eyJzdWIiOi.abc')).toBe(false)
  })
})

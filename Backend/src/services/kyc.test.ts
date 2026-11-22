import { describe, expect, it } from 'vitest'
import { localIdentityMatch, type KycInput } from './kyc.js'

function input(overrides: Partial<KycInput> = {}): KycInput {
  return {
    fullName: 'alice mukamana',
    nationalId: '1234567',
    phone: '0788 123 456',
    email: null,
    registered: { fullName: 'Alice  Mukamana', phone: '+250 788 123 456', email: null },
    ...overrides,
  }
}

describe('localIdentityMatch - name comparison', () => {
  it('trims, lowercases and collapses internal whitespace before comparing', () => {
    expect(
      localIdentityMatch(
        input({
          fullName: '   ALICE   mUKAMANA   ',
          registered: { fullName: 'alice mukamana', phone: '0788123456' },
        }),
      ),
    ).toEqual({ ok: true, reason: 'Applicant identity matches the registered account.' })

    expect(
      localIdentityMatch(
        input({ fullName: 'Alice\t\tvan\t Berg', registered: { fullName: '  alice VAN  berg ', phone: '0788123456' } }),
      ).ok,
    ).toBe(true)
  })

  it('fails when the names differ', () => {
    const result = localIdentityMatch(input({ fullName: 'Alice Mukamana Uwase' }))
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('does not match the registered account')
  })

  it('fails when the application name is empty', () => {
    expect(localIdentityMatch(input({ fullName: '   ' })).ok).toBe(false)
  })

  it('fails with a specific reason when the registered account has no name to verify against', () => {
    for (const fullName of [undefined, null, '   ', '']) {
      const result = localIdentityMatch(
        input({ registered: { fullName: fullName as string | null | undefined, phone: '0788123456' } }),
      )
      expect(result).toEqual({
        ok: false,
        reason: 'No name on the registered account to verify against.',
      })
    }
  })
})

describe('localIdentityMatch - phone contact', () => {
  it('matches on the last 8 digits of the registered number', () => {
    expect(localIdentityMatch(input()).ok).toBe(true)
    expect(
      localIdentityMatch(
        input({ phone: '0788123456', registered: { fullName: 'alice mukamana', phone: '25078812 3456' } }),
      ).ok,
    ).toBe(true)
  })

  it('fails when the trailing digits differ', () => {
    const result = localIdentityMatch(input({ phone: '0789 999 111' }))
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('Contact details do not match')
  })

  it('ignores everything but digits, so separators and leading zeros do not matter', () => {
    expect(
      localIdentityMatch(
        input({ phone: '(078) 812-3456', registered: { fullName: 'alice mukamana', phone: '0 788 123 456' } }),
      ).ok,
    ).toBe(true)
  })

  it('documented behaviour: an 8-digit suffix match is enough, even for a differently prefixed number', () => {
    // Registered '0788123456' -> suffix '88123456'; any applied number ending in it passes.
    expect(
      localIdentityMatch(
        input({ phone: '0111 881 234 56', registered: { fullName: 'alice mukamana', phone: '0788 123 456' } }),
      ).ok,
    ).toBe(true)
    expect(
      localIdentityMatch(
        input({ phone: '88123456', registered: { fullName: 'alice mukamana', phone: '1111 8812 3456' } }),
      ).ok,
    ).toBe(true)
  })

  it('documented behaviour: a matching email alone satisfies the contact check even when the phone disagrees', () => {
    const result = localIdentityMatch(
      input({
        phone: '0780 000 000',
        email: 'jean@example.com',
        registered: { fullName: 'alice mukamana', phone: '0788 123 456', email: 'JEAN@example.com' },
      }),
    )
    expect(result.ok).toBe(true)
  })

  it('fails when no phone was registered and none was supplied', () => {
    const result = localIdentityMatch(input({ phone: null, registered: { fullName: 'alice mukamana' } }))
    expect(result).toEqual({ ok: false, reason: 'Contact details do not match the registered account.' })
  })
})

describe('localIdentityMatch - email contact', () => {
  it('is case-insensitive on both sides', () => {
    expect(
      localIdentityMatch(
        input({
          phone: null,
          email: 'Alice.Mukamana@Gmail.COM',
          registered: { fullName: 'alice mukamana', email: 'alice.mukamana@gmail.com' },
        }),
      ).ok,
    ).toBe(true)
  })

  it('fails when only the local part differs', () => {
    expect(
      localIdentityMatch(
        input({ phone: null, email: 'alice@gmail.com', registered: { fullName: 'alice mukamana', email: 'uwase@gmail.com' } }),
      ).ok,
    ).toBe(false)
  })

  it('fails when the account has no registered email and no phone', () => {
    expect(
      localIdentityMatch(input({ phone: null, email: 'alice@gmail.com', registered: { fullName: 'alice mukamana' } })).ok,
    ).toBe(false)
  })
})

describe('localIdentityMatch - national ID', () => {
  it('rejects IDs with fewer than 7 digits', () => {
    for (const nationalId of ['123456', '12 34 56', 'NR-123456', '']) {
      const result = localIdentityMatch(input({ nationalId }))
      expect(result).toEqual({ ok: false, reason: 'National ID is not a valid length.' })
    }
  })

  it('accepts a 7-digit ID, ignoring non-digit characters', () => {
    expect(localIdentityMatch(input({ nationalId: 'NR 123-456-7' })).ok).toBe(true)
    expect(localIdentityMatch(input({ nationalId: '12345678' })).ok).toBe(true)
  })

  it('documented behaviour: the contact check is evaluated before the ID length check', () => {
    const result = localIdentityMatch(input({ nationalId: '12', phone: '0780 000 000' }))
    expect(result.reason).toContain('Contact details do not match')
  })
})

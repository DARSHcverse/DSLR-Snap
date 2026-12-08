import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { accountState, hashMachineId, type LicencePayload, pkceChallenge, type TrialTicket, verifyLicence, verifyTrial } from '../src/main/licence/licence'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const PUB = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
const MACHINE = hashMachineId('4c4c4544-0042-3510-8051-b4c04f4d3732')
const NOW = Date.UTC(2026, 9, 27)
const DAY = 86_400_000

/** Same format the website issues: base64url(json).base64url(ed25519 signature). */
function issue(p: Partial<LicencePayload> = {}, key = privateKey): string {
  const payload: LicencePayload = { v: 1, sub: 'u1', email: 'op@example.com', dev: MACHINE, plan: 'yearly', active: true, iat: NOW, exp: NOW + 14 * DAY, ...p }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${sign(null, Buffer.from(body), key).toString('base64url')}`
}

describe('verifyLicence', () => {
  it('accepts a licence signed by the website for this computer', () => {
    expect(verifyLicence(issue(), PUB, MACHINE)?.email).toBe('op@example.com')
  })

  it('rejects a licence copied from another computer', () => {
    expect(verifyLicence(issue({ dev: hashMachineId('other-pc') }), PUB, MACHINE)).toBeNull()
  })

  it('rejects an edited licence (e.g. active flipped to true)', () => {
    const [body, sig] = issue({ active: false }).split('.')
    const p = JSON.parse(Buffer.from(body, 'base64url').toString())
    const forged = Buffer.from(JSON.stringify({ ...p, active: true })).toString('base64url')
    expect(verifyLicence(`${forged}.${sig}`, PUB, MACHINE)).toBeNull()
  })

  it('rejects a licence signed with someone else’s key', () => {
    const other = generateKeyPairSync('ed25519').privateKey
    expect(verifyLicence(issue({}, other), PUB, MACHINE)).toBeNull()
  })

  it('rejects garbage without throwing', () => {
    for (const t of ['', 'abc', 'a.b', 'a.b.c', '.']) expect(verifyLicence(t, PUB, MACHINE)).toBeNull()
  })
})

/** A trial ticket as the website issues it: started at NOW, 14 days long. */
function ticket(p: Partial<TrialTicket> = {}, key = privateKey): string {
  const payload: TrialTicket = { t: 'trial', dev: MACHINE, start: NOW, end: NOW + 14 * DAY, iat: NOW, ...p }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${sign(null, Buffer.from(body), key).toString('base64url')}`
}

describe('verifyTrial', () => {
  it('accepts the website\'s ticket for this computer only', () => {
    expect(verifyTrial(ticket(), PUB, MACHINE)?.end).toBe(NOW + 14 * DAY)
    expect(verifyTrial(ticket({ dev: hashMachineId('other-pc') }), PUB, MACHINE)).toBeNull()
  })

  it('rejects an edited ticket (a later end date) and someone else\'s key', () => {
    const [body, sig] = ticket().split('.')
    const p = JSON.parse(Buffer.from(body, 'base64url').toString())
    const forged = Buffer.from(JSON.stringify({ ...p, end: NOW + 9999 * DAY })).toString('base64url')
    expect(verifyTrial(`${forged}.${sig}`, PUB, MACHINE)).toBeNull()
    expect(verifyTrial(ticket({}, generateKeyPairSync('ed25519').privateKey), PUB, MACHINE)).toBeNull()
  })

  it('never mixes up a trial ticket and a licence', () => {
    expect(verifyLicence(ticket(), PUB, MACHINE)).toBeNull()
    expect(verifyTrial(issue(), PUB, MACHINE)).toBeNull()
  })
})

describe('accountState', () => {
  const licence = verifyLicence(issue(), PUB, MACHINE)
  const trial = verifyTrial(ticket(), PUB, MACHINE)
  const base = { configured: true, packaged: true, licence, trial, signedIn: true, now: NOW, lastSeen: NOW }
  const signedOut = { ...base, signedIn: false, licence: null }

  it('is licensed with an active, unexpired licence', () => {
    const s = accountState(base)
    expect(s.mode).toBe('licensed')
    expect(s.offlineUntil).toBe(NOW + 14 * DAY)
  })

  it('is licensed even after the trial ran out, as long as the plan is paid', () => {
    expect(accountState({ ...base, now: NOW + 13 * DAY, lastSeen: NOW + 13 * DAY, trial: verifyTrial(ticket({ end: NOW - DAY }), PUB, MACHINE) }).mode).toBe('licensed')
  })

  it('keeps working offline within the grace period, then falls back to the trial rules', () => {
    expect(accountState({ ...base, now: NOW + 13 * DAY, lastSeen: NOW + 13 * DAY }).mode).toBe('licensed')
    const after = accountState({ ...base, now: NOW + 15 * DAY, lastSeen: NOW + 15 * DAY })
    expect(after).toMatchObject({ mode: 'locked', lock: 'trial_ended' })
    expect(after.message).toMatch(/confirm your subscription/)
  })

  it('runs the free trial, watermarked, with the days left', () => {
    const s = accountState({ ...signedOut, now: NOW + 3 * DAY, lastSeen: NOW + 3 * DAY })
    expect(s).toMatchObject({ mode: 'trial', trialEndsAt: NOW + 14 * DAY, canSignIn: true })
    expect(s.message).toMatch(/11 days left/)
    expect(accountState({ ...signedOut, now: NOW + 13.5 * DAY, lastSeen: NOW }).message).toMatch(/1 day left/)
  })

  it('locks the booth when the trial ends', () => {
    const s = accountState({ ...signedOut, now: NOW + 14 * DAY, lastSeen: NOW + 14 * DAY })
    expect(s).toMatchObject({ mode: 'locked', lock: 'trial_ended' })
    expect(s.message).toMatch(/trial has ended/)
  })

  it('locks a booth that has never been online to start its trial', () => {
    expect(accountState({ ...signedOut, trial: null })).toMatchObject({ mode: 'locked', lock: 'needs_internet' })
  })

  it('does not let a wound-back clock extend a licence or a trial', () => {
    expect(accountState({ ...base, now: NOW, lastSeen: NOW + 20 * DAY })).toMatchObject({ mode: 'locked', lock: 'clock' })
    // Clock set before the website issued the ticket, to look like day 1 again.
    expect(accountState({ ...signedOut, now: NOW - 2 * DAY, lastSeen: 0, trial: verifyTrial(ticket({ iat: NOW }), PUB, MACHINE) })).toMatchObject({ mode: 'locked', lock: 'clock' })
  })

  it('treats a signed-in account without a subscription like the trial', () => {
    const s = accountState({ ...base, licence: { ...licence!, active: false } })
    expect(s.mode).toBe('trial')
    expect(s.message).toMatch(/No active subscription/)
  })

  it('turns licensing off only for unpackaged builds without a key (development)', () => {
    expect(accountState({ ...base, configured: false, packaged: false }).mode).toBe('dev')
    expect(accountState({ ...base, configured: false, packaged: true }).mode).toBe('locked')
  })
})

describe('helpers', () => {
  it('hashes machine ids stably and case-insensitively, never returning the raw id', () => {
    expect(hashMachineId(' ABC ')).toBe(hashMachineId('abc'))
    expect(hashMachineId('abc')).not.toContain('abc')
  })

  it('computes the RFC 7636 S256 challenge', () => {
    // Test vector from RFC 7636 appendix B.
    expect(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })
})

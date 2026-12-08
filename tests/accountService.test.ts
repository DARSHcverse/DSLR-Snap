import { generateKeyPairSync, sign } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AccountService, type AccountStore, WATERMARK } from '../src/main/licence/AccountService'
import { hashMachineId, pkceChallenge } from '../src/main/licence/licence'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const PUB = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
const MACHINE = hashMachineId('pc-1')
const NOW = Date.UTC(2026, 9, 27)

function licence(active = true): string {
  const body = Buffer.from(JSON.stringify({ v: 1, sub: 'u1', email: 'op@example.com', dev: MACHINE, plan: 'yearly', active, iat: NOW, exp: NOW + 14 * 86_400_000 })).toString('base64url')
  return `${body}.${sign(null, Buffer.from(body), privateKey).toString('base64url')}`
}

const DAY = 86_400_000

/** The website's trial ticket for this PC: started at `start`, 14 days long. */
function trialTicket(start = NOW): string {
  const body = Buffer.from(JSON.stringify({ t: 'trial', dev: MACHINE, start, end: start + 14 * DAY, iat: NOW })).toString('base64url')
  return `${body}.${sign(null, Buffer.from(body), privateKey).toString('base64url')}`
}

/** A stand-in for dslrsnap.com's /api/app routes with the same rules (one-time code bound to the PKCE challenge). */
function fakeSite() {
  const site = { challenge: '', code: 'ABCD2345', online: true, revoked: false, active: true, opened: '', trialStart: NOW, trialAsks: 0, reminder: '' as string | null }
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const fetchFn = (async (url: string, init: RequestInit) => {
    if (!site.online) throw new TypeError('fetch failed')
    const body = JSON.parse(String(init.body))
    if (url.endsWith('/api/app/token')) {
      if (body.code !== site.code || pkceChallenge(body.verifier) !== site.challenge) return json(400, { error: 'invalid_code', message: 'That code has expired.' })
      return json(200, { refreshToken: 'rt-secret', licence: licence(site.active) })
    }
    if (url.endsWith('/api/app/licence')) {
      if (site.revoked) return json(401, { error: 'signed_out', message: 'Signed out' })
      return json(200, { licence: licence(site.active) })
    }
    if (url.endsWith('/api/app/trial-reminder')) {
      site.reminder = body.email
      return body.email === 'bad' ? json(400, { error: 'invalid_email', message: "That email address doesn't look right." }) : json(200, { ok: true, email: body.email ? body.email.toLowerCase() : null })
    }
    if (url.endsWith('/api/app/trial')) {
      site.trialAsks++
      return json(200, { trial: trialTicket(site.trialStart) })
    }
    return json(200, {})
  }) as unknown as typeof fetch
  return { site, fetchFn }
}

/** `trial: false` is a booth that has never reached the website. */
function setup({ trial = true, now = NOW } = {}) {
  const data = new Map<string, string>()
  if (trial) data.set('account.trial', trialTicket())
  const store: AccountStore = { get: (k) => data.get(k), set: (k, v) => (v === null ? data.delete(k) : data.set(k, v)) }
  const { site, fetchFn } = fakeSite()
  const svc = new AccountService({
    store,
    secrets: { encrypt: (s) => `enc:${Buffer.from(s).toString('base64')}`, decrypt: (s) => Buffer.from(s.slice(4), 'base64').toString() },
    accountUrl: 'https://dslrsnap.test',
    publicKey: PUB,
    packaged: true,
    machineHash: MACHINE,
    deviceName: 'Booth PC',
    openExternal: (u) => {
      site.opened = u
      site.challenge = new URL(u).searchParams.get('challenge')!
    },
    fetch: fetchFn,
    now: () => now
  })
  const stateParam = () => new URL(site.opened).searchParams.get('state')!
  return { svc, site, data, stateParam }
}

describe('AccountService', () => {
  it('runs the free trial with a watermark', () => {
    const { svc } = setup()
    expect(svc.state()).toMatchObject({ mode: 'trial', signedIn: false, trialEndsAt: NOW + 14 * DAY })
    expect(svc.watermark()).toBe(WATERMARK)
    expect(svc.blocked()).toBeUndefined()
  })

  it('blocks guests until the booth has been online once, then starts the trial', async () => {
    const { svc, site } = setup({ trial: false })
    expect(svc.state()).toMatchObject({ mode: 'locked', lock: 'needs_internet' })
    expect(svc.blocked()).toMatch(/internet once to start your free trial/)
    expect(svc.watermark()).toBe(WATERMARK)
    site.online = false
    await svc.refreshTrial()
    expect(svc.state().mode).toBe('locked')
    site.online = true
    await svc.refreshTrial()
    expect(svc.state().mode).toBe('trial')
    expect(site.trialAsks).toBe(1)
  })

  it('locks the booth when the trial is over, even after reinstalling', async () => {
    // Reinstalled 20 days after the trial started: no data on the PC, but the website remembers.
    const { svc } = setup({ trial: false, now: NOW + 20 * DAY })
    await svc.refreshTrial()
    expect(svc.state()).toMatchObject({ mode: 'locked', lock: 'trial_ended' })
    expect(svc.blocked()).toMatch(/trial has ended/)
  })

  it('ignores a forged trial from the website', async () => {
    const { svc, data } = setup({ trial: false })
    data.set('account.trial', trialTicket().replace(/\.[^.]+$/, '.AAAA'))
    expect(svc.state().mode).toBe('locked')
  })

  it('signs in through the browser link and removes the watermark', async () => {
    const { svc, site, stateParam } = setup()
    await svc.startSignIn()
    expect(site.opened).toMatch(/^https:\/\/dslrsnap\.test\/app\/sign-in\?challenge=/)
    expect(await svc.handleDeepLink(`dslrsnap://auth?code=${site.code}&state=${stateParam()}`)).toBe(true)
    expect(svc.state()).toMatchObject({ mode: 'licensed', email: 'op@example.com' })
    expect(svc.watermark()).toBeUndefined()
    expect(svc.blocked()).toBeUndefined()
  })

  it('saves a trial reminder email on the website and shows it, and can clear it', async () => {
    const { svc, site } = setup()
    await svc.setTrialReminder('Op@Example.com')
    expect(site.reminder).toBe('Op@Example.com')
    expect(svc.state().reminderEmail).toBe('op@example.com')
    await expect(svc.setTrialReminder('bad')).rejects.toThrow(/doesn't look right/)
    expect(svc.state().reminderEmail).toBe('op@example.com')
    await svc.setTrialReminder('')
    expect(svc.state().reminderEmail).toBeUndefined()
  })

  describe('upgrade', () => {
    afterEach(() => vi.useRealTimers())

    it('from a booth that is not signed in: signs in through checkout', async () => {
      const { svc, site } = setup()
      expect(await svc.upgrade()).toBe('sign_in')
      const u = new URL(site.opened)
      expect(u.pathname).toBe('/app/sign-in')
      expect(u.searchParams.get('upgrade')).toBe('1')
    })

    it('keeps checking after sign-in until the new plan arrives (the payment webhook can lag)', async () => {
      vi.useFakeTimers()
      const { svc, site, stateParam } = setup()
      site.active = false
      await svc.upgrade()
      await svc.handleDeepLink(`dslrsnap://auth?code=${site.code}&state=${stateParam()}`)
      expect(svc.state().mode).toBe('trial')
      site.active = true
      await vi.advanceTimersByTimeAsync(31_000)
      expect(svc.state().mode).toBe('licensed')
      svc.stop()
    })

    it('from a signed-in booth with no plan: opens the plans page and picks the plan up', async () => {
      vi.useFakeTimers()
      const { svc, site } = setup()
      site.active = false
      await svc.startSignIn()
      await svc.redeemCode(site.code)
      await vi.advanceTimersByTimeAsync(11 * 60_000) // the follow-up after sign-in gives up
      expect(await svc.upgrade()).toBe('browser')
      expect(site.opened).toBe('https://dslrsnap.test/account/billing?tab=plan')
      site.active = true
      await vi.advanceTimersByTimeAsync(31_000)
      expect(svc.state().mode).toBe('licensed')
      svc.stop()
    })

    it('stops checking once it gives up', async () => {
      vi.useFakeTimers()
      const { svc, site } = setup()
      site.active = false
      await svc.startSignIn()
      await svc.redeemCode(site.code)
      const asks = () => vi.getTimerCount()
      await vi.advanceTimersByTimeAsync(11 * 60_000)
      expect(asks()).toBe(0)
    })
  })

  it('ignores a link it did not start (wrong state)', async () => {
    const { svc, site } = setup()
    await svc.startSignIn()
    expect(await svc.handleDeepLink(`dslrsnap://auth?code=${site.code}&state=attacker`)).toBe(false)
    expect(svc.state().mode).toBe('trial')
  })

  it('accepts the code typed in by hand (lower case, spaces)', async () => {
    const { svc, site } = setup()
    await svc.startSignIn()
    await svc.redeemCode(` ${site.code.toLowerCase()} `)
    expect(svc.state().mode).toBe('licensed')
  })

  it('shows the website’s reason when a code is refused', async () => {
    const { svc } = setup()
    await svc.startSignIn()
    await expect(svc.redeemCode('WRONG123')).rejects.toThrow('That code has expired.')
  })

  it('stores the refresh token encrypted, never in plain text', async () => {
    const { svc, site, data, stateParam } = setup()
    await svc.startSignIn()
    await svc.handleDeepLink(`dslrsnap://auth?code=${site.code}&state=${stateParam()}`)
    expect([...data.values()].join()).not.toContain('rt-secret')
  })

  it('keeps the licence when offline, and drops it when the website signs this PC out', async () => {
    const { svc, site, stateParam } = setup()
    await svc.startSignIn()
    await svc.handleDeepLink(`dslrsnap://auth?code=${site.code}&state=${stateParam()}`)
    site.online = false
    expect((await svc.refresh()).mode).toBe('licensed')
    site.online = true
    site.revoked = true
    expect(await svc.refresh()).toMatchObject({ mode: 'trial', signedIn: false })
  })

  it('goes to trial when the subscription ends', async () => {
    const { svc, site, stateParam } = setup()
    await svc.startSignIn()
    await svc.handleDeepLink(`dslrsnap://auth?code=${site.code}&state=${stateParam()}`)
    site.active = false
    expect((await svc.refresh()).mode).toBe('trial')
  })
})

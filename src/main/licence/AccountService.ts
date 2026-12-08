import { randomBytes } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { accountState, type AccountState, type LicencePayload, pkceChallenge, type TrialTicket, verifyLicence, verifyTrial } from './licence'

export interface AccountStore {
  get(key: string): string | undefined
  set(key: string, value: string | null): void
}

/** Encrypts the refresh token at rest (Electron safeStorage → Windows DPAPI). */
export interface SecretBox {
  encrypt(plain: string): string
  decrypt(stored: string): string
}

export interface AccountDeps {
  store: AccountStore
  secrets: SecretBox
  /** e.g. https://dslrsnap.com, no trailing slash. */
  accountUrl: string
  /** Base64 SPKI DER Ed25519 key; empty when this build has none. */
  publicKey: string
  packaged: boolean
  machineHash: string
  deviceName: string
  openExternal(url: string): Promise<void> | void
  fetch?: typeof fetch
  now?: () => number
  log?: (level: 'info' | 'warn', msg: string) => void
}

const KEY = { licence: 'account.licence', refresh: 'account.refresh', lastSeen: 'account.lastSeen', trial: 'account.trial', reminder: 'account.trialReminder' }
const PENDING_TTL_MS = 15 * 60_000
/** Upgrade goes through signup and checkout first, which can take a while. */
const UPGRADE_PENDING_TTL_MS = 60 * 60_000
export const REFRESH_EVERY_MS = 6 * 60 * 60_000
/** How often a booth that hasn't started its trial yet (no internet so far) tries again. */
export const TRIAL_RETRY_MS = 2 * 60_000
/** After sign-in or Upgrade without a plan yet: check this often for the payment to land, for up to 10 minutes. */
export const PLAN_WATCH_MS = 30_000
const PLAN_WATCH_TRIES = 20

/** The trial watermark: names the product and where to buy it, on every photo, GIF and video. */
export const WATERMARK = 'DSLR Snap free trial · dslrsnap.com'

export class AccountError extends Error {
  constructor(public code: string, message: string) {
    super(message)
  }
}

/**
 * Signs the booth in through the website (browser + PKCE), keeps the signed licence fresh, and
 * answers "is this booth licensed?". Contains no Electron imports so it runs in tests.
 */
export class AccountService extends EventEmitter {
  private pending?: { verifier: string; state: string; at: number; ttl: number }
  private timer?: NodeJS.Timeout
  private trialTimer?: NodeJS.Timeout
  private planTimer?: NodeJS.Timeout

  constructor(private deps: AccountDeps) {
    super()
  }

  private get now(): number {
    return (this.deps.now ?? Date.now)()
  }
  private get configured(): boolean {
    return !!this.deps.publicKey && !!this.deps.accountUrl
  }

  private licence(): LicencePayload | null {
    const token = this.deps.store.get(KEY.licence)
    return token && this.configured ? verifyLicence(token, this.deps.publicKey, this.deps.machineHash) : null
  }

  private trial(): TrialTicket | null {
    const token = this.deps.store.get(KEY.trial)
    return token && this.configured ? verifyTrial(token, this.deps.publicKey, this.deps.machineHash) : null
  }

  private refreshToken(): string | undefined {
    const stored = this.deps.store.get(KEY.refresh)
    if (!stored) return undefined
    try {
      return this.deps.secrets.decrypt(stored)
    } catch {
      return undefined // e.g. the database was copied from another Windows user or PC
    }
  }

  state(): AccountState {
    const now = this.now
    const lastSeen = Number(this.deps.store.get(KEY.lastSeen)) || 0
    if (now > lastSeen) this.deps.store.set(KEY.lastSeen, String(now))
    const state = accountState({
      configured: this.configured,
      packaged: this.deps.packaged,
      licence: this.licence(),
      trial: this.trial(),
      signedIn: !!this.refreshToken(),
      now,
      lastSeen
    })
    const reminder = this.deps.store.get(KEY.reminder)
    return reminder ? { ...state, reminderEmail: reminder } : state
  }

  /** "Email me before my trial ends": saved on the website (it sends the emails). Empty clears it. */
  async setTrialReminder(email: string): Promise<AccountState> {
    if (!this.configured) throw new AccountError('not_configured', 'This build of DSLR Snap cannot reach the website.')
    const res = await this.post<{ email: string | null }>('/api/app/trial-reminder', { machine: this.deps.machineHash, email: email.trim() })
    this.deps.store.set(KEY.reminder, res.email || null)
    this.emit('changed')
    return this.state()
  }

  /** What the booth sends to the website's /api/app routes; null when signed out. */
  apiCredentials(): { refreshToken: string; machine: string } | null {
    const refreshToken = this.refreshToken()
    return refreshToken && this.configured ? { refreshToken, machine: this.deps.machineHash } : null
  }

  /**
   * Calls one of the website's /api/app routes as this booth (credentials added). Null when signed
   * out or this build has no account; a "signed out" answer signs the booth out like a refresh does.
   */
  async call<T>(path: string, body: Record<string, unknown> = {}): Promise<T | null> {
    const creds = this.apiCredentials()
    if (!creds) return null
    try {
      return await this.post<T>(path, { ...body, ...creds })
    } catch (e) {
      if (e instanceof AccountError && e.code === 'signed_out') this.clear()
      throw e
    }
  }

  get accountUrl(): string {
    return this.deps.accountUrl
  }

  /** Text stamped on everything the booth makes while unlicensed; undefined when licensed (or in a developer build). */
  watermark(): string | undefined {
    const { mode } = this.state()
    return mode === 'licensed' || mode === 'dev' ? undefined : WATERMARK
  }

  /** Why guests can't start a session right now, or undefined when they can. */
  blocked(): string | undefined {
    const s = this.state()
    return s.mode === 'locked' ? s.message : undefined
  }

  /**
   * Asks the website for this computer's trial ticket. The first ask starts the trial; later asks
   * return the same start date, so reinstalling doesn't reset it. Offline is fine: the stored ticket
   * keeps counting down, and a booth without one tries again every few minutes.
   */
  async refreshTrial(): Promise<void> {
    if (!this.configured) return
    try {
      const res = await this.post<{ trial: string }>('/api/app/trial', { machine: this.deps.machineHash })
      if (!verifyTrial(res.trial, this.deps.publicKey, this.deps.machineHash)) throw new Error('the website sent a trial this app could not verify')
      const changed = this.deps.store.get(KEY.trial) !== res.trial
      this.deps.store.set(KEY.trial, res.trial)
      if (changed) this.emit('changed')
    } catch (e) {
      this.deps.log?.('warn', `trial check failed: ${e instanceof Error ? e.message : e}`)
    }
  }

  /**
   * Opens the website in the default browser; it comes back via dslrsnap://auth or a typed code.
   * With `upgrade`, the website takes someone without a plan through checkout before handing back.
   */
  async startSignIn(opts: { upgrade?: boolean } = {}): Promise<void> {
    if (!this.configured) throw new AccountError('not_configured', 'This build of DSLR Snap cannot sign in.')
    const verifier = randomBytes(32).toString('base64url')
    const state = randomBytes(16).toString('base64url')
    this.pending = { verifier, state, at: this.now, ttl: opts.upgrade ? UPGRADE_PENDING_TTL_MS : PENDING_TTL_MS }
    const q = new URLSearchParams({ challenge: pkceChallenge(verifier), state, name: this.deps.deviceName })
    if (opts.upgrade) q.set('upgrade', '1')
    await this.deps.openExternal(`${this.deps.accountUrl}/app/sign-in?${q}`)
  }

  /**
   * The Upgrade button. Not signed in: sign in through checkout ('sign_in', the app then waits for the
   * code). Signed in without a plan: open the plans page ('browser') and watch for the payment.
   */
  async upgrade(): Promise<'sign_in' | 'browser'> {
    if (this.refreshToken()) {
      await this.deps.openExternal(`${this.deps.accountUrl}/account/billing?tab=plan`)
      this.watchForPlan()
      return 'browser'
    }
    await this.startSignIn({ upgrade: true })
    return 'sign_in'
  }

  /** Refreshes the licence every 30 s until it shows a plan, for up to 10 minutes. */
  private watchForPlan(): void {
    clearInterval(this.planTimer)
    let tries = 0
    this.planTimer = setInterval(() => {
      if (++tries >= PLAN_WATCH_TRIES || this.state().mode === 'licensed') return clearInterval(this.planTimer)
      void this.refresh().then((s) => {
        if (s.mode === 'licensed') clearInterval(this.planTimer)
      })
    }, PLAN_WATCH_MS)
  }

  /** dslrsnap://auth?code=…&state=… from the browser. Ignores links this app didn't start. */
  async handleDeepLink(link: string): Promise<boolean> {
    let url: URL
    try {
      url = new URL(link)
    } catch {
      return false
    }
    if (url.protocol !== 'dslrsnap:' || url.hostname !== 'auth') return false
    const code = url.searchParams.get('code')
    if (!code || !this.pending || url.searchParams.get('state') !== this.pending.state) return false
    await this.redeemCode(code)
    return true
  }

  /** The code from the browser, delivered by deep link or typed in by the operator. */
  async redeemCode(code: string): Promise<AccountState> {
    const p = this.pending
    if (!p || this.now - p.at > p.ttl) throw new AccountError('no_pending', 'Press "Sign in" first, then finish signing in on the website.')
    const res = await this.post('/api/app/token', {
      code: code.trim().toUpperCase(),
      verifier: p.verifier,
      machine: this.deps.machineHash,
      name: this.deps.deviceName
    })
    this.pending = undefined
    this.save(res.refreshToken, res.licence)
    this.deps.log?.('info', 'signed in')
    const state = this.state()
    // Just paid? Stripe's webhook can reach the website a few seconds after the browser does.
    if (state.mode !== 'licensed') this.watchForPlan()
    return state
  }

  /** Fetches a fresh licence. Offline is fine (the stored licence keeps working until it expires). */
  async refresh(): Promise<AccountState> {
    const token = this.refreshToken()
    if (!token || !this.configured) return this.state()
    try {
      const res = await this.post('/api/app/licence', { refreshToken: token, machine: this.deps.machineHash })
      this.deps.store.set(KEY.licence, res.licence)
      this.emit('changed')
    } catch (e) {
      if (e instanceof AccountError && e.code === 'signed_out') {
        // Removed on the website, or signed in on another PC with the same id.
        this.clear()
        this.deps.log?.('warn', 'signed out by the website')
      } else {
        this.deps.log?.('warn', `licence refresh failed: ${e instanceof Error ? e.message : e}`)
      }
    }
    return this.state()
  }

  async signOut(): Promise<AccountState> {
    const token = this.refreshToken()
    if (token) await this.post('/api/app/sign-out', { refreshToken: token }).catch(() => undefined)
    this.clear()
    return this.state()
  }

  start(): void {
    const tick = () => void this.refresh().then(() => this.refreshTrial())
    tick()
    this.timer = setInterval(tick, REFRESH_EVERY_MS)
    // Until the first trial check gets through, keep trying (the booth can't run without it).
    this.trialTimer = setInterval(() => {
      if (!this.trial()) void this.refreshTrial()
    }, TRIAL_RETRY_MS)
  }

  stop(): void {
    clearInterval(this.timer)
    clearInterval(this.trialTimer)
    clearInterval(this.planTimer)
  }

  private save(refreshToken: string, licence: string): void {
    if (!verifyLicence(licence, this.deps.publicKey, this.deps.machineHash)) {
      throw new AccountError('bad_licence', 'The website sent a licence this app could not verify. Update DSLR Snap.')
    }
    this.deps.store.set(KEY.refresh, this.deps.secrets.encrypt(refreshToken))
    this.deps.store.set(KEY.licence, licence)
    this.emit('changed')
  }

  private clear(): void {
    this.deps.store.set(KEY.refresh, null)
    this.deps.store.set(KEY.licence, null)
    this.emit('changed')
  }

  private async post<T = { refreshToken: string; licence: string }>(path: string, body: unknown): Promise<T> {
    const res = await (this.deps.fetch ?? fetch)(`${this.deps.accountUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000)
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
    if (!res.ok) throw new AccountError(json.error ?? `http_${res.status}`, json.message ?? `The website returned ${res.status}.`)
    return json as T
  }
}

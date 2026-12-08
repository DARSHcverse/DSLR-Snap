import { createHash, createPublicKey, verify } from 'node:crypto'
import type { AccountState } from '../../shared/types'

export type { AccountState }

/**
 * What dslrsnap.com signs for one computer. The website holds the private key; the app only has the
 * public key, so a licence can be checked offline but can't be forged or edited.
 */
export interface LicencePayload {
  v: 1
  /** Account id. */
  sub: string
  email: string
  /** Hashed machine id this licence was issued to. */
  dev: string
  plan: 'monthly' | 'yearly' | null
  /** The account had a paid subscription when this was issued. */
  active: boolean
  /** Issued at, ms since epoch. */
  iat: number
  /** After this the app must reach the website again (offline grace), ms since epoch. */
  exp: number
}

const b64url = (s: string) => Buffer.from(s, 'base64url')

/** Checks the signature and that the licence belongs to this computer. Returns null for anything invalid. */
export function verifyLicence(token: string, publicKeyB64: string, machineHash: string): LicencePayload | null {
  const [body, sig, extra] = token.split('.')
  if (!body || !sig || extra !== undefined) return null
  try {
    const key = createPublicKey({ key: Buffer.from(publicKeyB64, 'base64'), format: 'der', type: 'spki' })
    if (!verify(null, Buffer.from(body), key, b64url(sig))) return null
    const p = JSON.parse(b64url(body).toString('utf8')) as LicencePayload
    if (p.v !== 1 || p.dev !== machineHash || typeof p.exp !== 'number' || typeof p.iat !== 'number') return null
    return p
  } catch {
    return null
  }
}

/**
 * The website's signed record of when this computer's free trial started. Like a licence it can't
 * be forged or edited, and it's issued per machine, so reinstalling or wiping the app's data doesn't
 * start a new trial. Deliberately not a licence: it has no `v`, so verifyLicence refuses it.
 */
export interface TrialTicket {
  t: 'trial'
  dev: string
  /** Trial started (the first time this computer asked), ms since epoch. */
  start: number
  /** Trial ends, ms since epoch. */
  end: number
  /** Issued at, by the website's clock. */
  iat: number
}

export function verifyTrial(token: string, publicKeyB64: string, machineHash: string): TrialTicket | null {
  const [body, sig, extra] = token.split('.')
  if (!body || !sig || extra !== undefined) return null
  try {
    const key = createPublicKey({ key: Buffer.from(publicKeyB64, 'base64'), format: 'der', type: 'spki' })
    if (!verify(null, Buffer.from(body), key, b64url(sig))) return null
    const p = JSON.parse(b64url(body).toString('utf8')) as TrialTicket
    if (p.t !== 'trial' || p.dev !== machineHash || ![p.start, p.end, p.iat].every((n) => typeof n === 'number')) return null
    return p
  } catch {
    return null
  }
}

/** Allowed clock drift before a backwards clock counts as tampering. */
const CLOCK_SLACK_MS = 60 * 60 * 1000

/**
 * Decides whether the booth is licensed right now. Pure, so every rule is unit-tested.
 * `lastSeen` is the latest time the app has ever observed; a clock wound back past it can't extend a
 * licence or a trial.
 *
 * Without a licence the booth runs the free trial (watermarked) until the trial ticket's end date,
 * then it's locked: settings stay open but guests can't start a session. A booth that has never
 * reached the website has no ticket yet, and must connect once to start its trial.
 */
export function accountState(input: {
  configured: boolean
  packaged: boolean
  licence: LicencePayload | null
  trial: TrialTicket | null
  signedIn: boolean
  now: number
  lastSeen: number
}): AccountState {
  const { configured, packaged, licence, trial, signedIn, now, lastSeen } = input
  if (!configured && !packaged) {
    return { mode: 'dev', message: 'Developer build: licensing is off.', signedIn: false, canSignIn: false }
  }
  if (!configured) {
    return { mode: 'locked', lock: 'needs_internet', message: 'This copy of DSLR Snap cannot be licensed. Install it from dslrsnap.com.', signedIn: false, canSignIn: false }
  }
  const base = { signedIn, canSignIn: true, email: licence?.email, plan: licence?.plan }
  const clockBehind = now < lastSeen - CLOCK_SLACK_MS || (!!trial && now < trial.iat - CLOCK_SLACK_MS)
  if (signedIn && licence && !clockBehind && licence.active && now <= licence.exp) {
    return { ...base, mode: 'licensed', message: 'Licensed', offlineUntil: licence.exp }
  }

  // Not licensed. For a signed-in booth, say why first.
  const why =
    !signedIn || !licence
      ? ''
      : !licence.active
        ? 'No active subscription on this account. Choose a plan at dslrsnap.com. '
        : 'Connect to the internet once to confirm your subscription. '
  if (clockBehind) {
    return { ...base, mode: 'locked', lock: 'clock', trialEndsAt: trial?.end, message: "The computer's clock is behind. Fix the date and time, then connect to the internet." }
  }
  if (!trial) {
    return { ...base, mode: 'locked', lock: 'needs_internet', message: `${why}Connect this computer to the internet once to start your free trial.` }
  }
  if (now >= trial.end) {
    return { ...base, mode: 'locked', lock: 'trial_ended', trialEndsAt: trial.end, message: `${why}Your free trial has ended. Choose a plan at dslrsnap.com, then sign in under Account.` }
  }
  const days = Math.max(1, Math.ceil((trial.end - now) / 86_400_000))
  return {
    ...base,
    mode: 'trial',
    trialEndsAt: trial.end,
    message: `${why}Free trial: ${days} day${days === 1 ? '' : 's'} left. Photos carry a watermark until you choose a plan and sign in.`
  }
}

/** Machine ids are hashed with an app-specific salt so the raw Windows id never leaves the computer. */
export function hashMachineId(raw: string): string {
  return createHash('sha256').update(`dslrsnap:${raw.trim().toLowerCase()}`).digest('hex')
}

/** PKCE (RFC 7636) S256 challenge for a verifier. */
export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

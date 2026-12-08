import type { AccountState } from './types'

export interface TrialBanner {
  text: string
  /** busy = trial running, warn = 3 days or fewer, bad = the booth is locked. */
  tone: 'busy' | 'warn' | 'bad'
  /** The ended trial and a broken clock both stop guests; only the trial ones can be fixed by paying. */
  canUpgrade: boolean
}

const DAY = 86_400_000
/** From this many days left the banner turns amber and says so. */
export const TRIAL_WARN_DAYS = 3

/** The strip across the top of the operator menu while the booth has no plan. Null = no strip. */
export function trialBanner(state: AccountState | null, now = Date.now()): TrialBanner | null {
  if (!state || state.mode === 'licensed' || state.mode === 'dev') return null
  if (state.mode === 'locked') {
    if (state.lock === 'trial_ended') return { text: "Your free trial has ended. Guests can't start a session until you choose a plan.", tone: 'bad', canUpgrade: true }
    return null // needs internet / clock: the Account page explains, paying doesn't fix it
  }
  const days = state.trialEndsAt ? Math.max(1, Math.ceil((state.trialEndsAt - now) / DAY)) : null
  if (days === null) return { text: 'Free trial. Photos carry a watermark until you choose a plan.', tone: 'busy', canUpgrade: true }
  const left = `${days} day${days === 1 ? '' : 's'} left`
  if (days <= TRIAL_WARN_DAYS) {
    return { text: `Free trial: ${left}. After that guests can't start a session until you choose a plan.`, tone: 'warn', canUpgrade: true }
  }
  return { text: `Free trial: ${left}. Photos carry a watermark until you choose a plan.`, tone: 'busy', canUpgrade: true }
}

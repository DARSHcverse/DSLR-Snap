import { describe, expect, it } from 'vitest'
import { trialBanner } from '../src/shared/trialBanner'
import type { AccountState } from '../src/shared/types'

const NOW = Date.UTC(2026, 11, 8, 12)
const DAY = 86_400_000
const trial = (daysLeft: number): AccountState => ({ mode: 'trial', message: '', canSignIn: true, signedIn: false, trialEndsAt: NOW + daysLeft * DAY })

describe('trialBanner', () => {
  it('shows nothing once the booth is licensed or in a developer build', () => {
    expect(trialBanner({ mode: 'licensed', message: '', canSignIn: true, signedIn: true }, NOW)).toBeNull()
    expect(trialBanner({ mode: 'dev', message: '', canSignIn: false, signedIn: false }, NOW)).toBeNull()
    expect(trialBanner(null, NOW)).toBeNull()
  })

  it('counts down the trial, warning from 3 days left', () => {
    expect(trialBanner(trial(10), NOW)).toMatchObject({ tone: 'busy', text: expect.stringContaining('10 days left') })
    expect(trialBanner(trial(4), NOW)?.tone).toBe('busy')
    expect(trialBanner(trial(3), NOW)).toMatchObject({ tone: 'warn', text: expect.stringContaining('3 days left') })
    expect(trialBanner(trial(0.2), NOW)).toMatchObject({ tone: 'warn', text: expect.stringContaining('1 day left') })
  })

  it('says the trial ended when locked for that reason, and offers the upgrade', () => {
    const ended: AccountState = { mode: 'locked', lock: 'trial_ended', message: '', canSignIn: true, signedIn: false }
    expect(trialBanner(ended, NOW)).toMatchObject({ tone: 'bad', canUpgrade: true })
  })

  it("stays out of the way when paying wouldn't help (no internet yet, clock set back)", () => {
    expect(trialBanner({ mode: 'locked', lock: 'needs_internet', message: '', canSignIn: true, signedIn: false }, NOW)).toBeNull()
    expect(trialBanner({ mode: 'locked', lock: 'clock', message: '', canSignIn: true, signedIn: false }, NOW)).toBeNull()
  })
})

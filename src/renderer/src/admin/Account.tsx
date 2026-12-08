import { useEffect, useState } from 'react'
import type { AccountState } from '@shared/types'
import { trialBanner } from '@shared/trialBanner'

/** Live licence state for the admin header and the Account screen. */
export function useAccount(): AccountState | null {
  const [state, setState] = useState<AccountState | null>(null)
  useEffect(() => {
    window.booth.accountState().then(setState)
    return window.booth.onAccount(setState)
  }, [])
  return state
}

const PLAN = { monthly: 'Monthly plan', yearly: 'Yearly plan' } as const

/** The short licence label: Licensed, "Trial · 9 days left", "Trial ended"… */
export function licenceLabel(state: AccountState, now = Date.now()): { text: string; tone: '' | 'ok' | 'busy' | 'bad' } {
  if (state.mode === 'licensed') return { text: 'Licensed', tone: 'ok' }
  if (state.mode === 'dev') return { text: 'Developer build', tone: '' }
  if (state.mode === 'trial') {
    const days = state.trialEndsAt ? Math.max(1, Math.ceil((state.trialEndsAt - now) / 86_400_000)) : 0
    return { text: days ? `Trial · ${days} day${days === 1 ? '' : 's'} left` : 'Trial', tone: 'busy' }
  }
  return { text: state.lock === 'trial_ended' ? 'Trial ended' : state.lock === 'clock' ? 'Check the clock' : 'Trial not started', tone: 'bad' }
}

/** The strip across the top of the operator menu while the booth has no plan, with the Upgrade button. */
export function TrialStrip({ account, onSignIn, onOpenAccount }: { account: AccountState | null; onSignIn: () => void; onOpenAccount: () => void }) {
  const banner = trialBanner(account)
  if (!banner) return null
  const upgrade = async () => {
    if ((await window.booth.accountUpgrade()) === 'sign_in') onSignIn()
  }
  return (
    <div className={`trial-strip ${banner.tone}`} role="status">
      <span>{banner.text}</span>
      <span className="row">
        {account?.mode === 'trial' && !account.reminderEmail && <button className="btn ghost small" onClick={onOpenAccount}>Email me a reminder</button>}
        {banner.canUpgrade && <button className="btn primary small" onClick={upgrade}>Upgrade</button>}
      </span>
    </div>
  )
}

/** `upgrading`: opened from the Upgrade button, so the browser is already on its way and the code box shows. */
export default function AccountTab({ upgrading = false }: { upgrading?: boolean }) {
  const state = useAccount()
  const [waiting, setWaiting] = useState(upgrading)
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => window.booth.onAccountError(setMsg), [])
  useEffect(() => {
    if (state?.signedIn) setWaiting(false)
  }, [state?.signedIn])
  if (!state) return <div className="spinner" />

  const run = async (fn: () => Promise<unknown>) => {
    setMsg(null)
    try {
      await fn()
    } catch (e) {
      // Electron prefixes IPC errors with the channel name; operators only need the reason.
      setMsg(String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Account)?Error: /, ''))
    }
  }
  const signIn = () =>
    run(async () => {
      await window.booth.accountSignIn()
      setWaiting(true)
    })
  const upgrade = () =>
    run(async () => {
      if ((await window.booth.accountUpgrade()) === 'sign_in') setWaiting(true)
    })

  return (
    <section className="devices">
      <div className="card">
        <h3>Licence</h3>
        <p>
          <span className={`pill ${licenceLabel(state).tone}`}>{licenceLabel(state).text}</span>
        </p>
        <p className="muted">{state.mode === 'licensed' ? 'Photos and prints have no watermark.' : state.message}</p>
        {state.mode === 'trial' && <TrialReminder current={state.reminderEmail} />}
        {state.mode === 'locked' && (
          <div className="row">
            <button className="btn" onClick={() => run(() => window.booth.accountRefresh())}>Check again</button>
          </div>
        )}
        {state.signedIn && (
          <p className="muted small">
            Signed in as {state.email}
            {state.plan ? ` · ${PLAN[state.plan]}` : ''}
            {state.offlineUntil ? ` · works offline until ${new Date(state.offlineUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}
          </p>
        )}

        {state.canSignIn && !state.signedIn && (
          <>
            <div className="row">
              <button className="btn primary" onClick={upgrade}>Upgrade</button>
              <button className="btn" onClick={signIn}>I already have a plan: sign in</button>
              <button className="btn ghost" onClick={() => window.booth.openAccountWebsite('pricing')}>See plans</button>
            </div>
            {waiting && (
              <div className="field">
                <span className="field-label">
                  Finish signing in in your browser. It returns here by itself. If it doesn't, type the code the website shows:
                </span>
                <div className="row">
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="ABCD2345"
                    maxLength={9}
                    style={{ width: 160, letterSpacing: '0.2em' }}
                  />
                  <button className="btn" disabled={code.trim().length < 8} onClick={() => run(() => window.booth.accountRedeemCode(code))}>
                    Use code
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {state.signedIn && (
          <>
            <div className="row">
              {state.mode !== 'licensed' && <button className="btn primary" onClick={upgrade}>Choose a plan</button>}
              <button className="btn" onClick={() => run(() => window.booth.accountRefresh())}>Check again</button>
              <button className="btn" onClick={() => window.booth.openAccountWebsite('account')}>Manage plan & computers</button>
            </div>
            {/* Rarely needed, so it sits apart from the everyday buttons instead of wrapping onto its own row. */}
            <button className="btn ghost danger small sign-out" onClick={() => confirm('Sign this computer out? Photos will carry the trial watermark until you sign in again.') && run(() => window.booth.accountSignOut())}>
              Sign this computer out
            </button>
          </>
        )}
        {msg && <p className="muted" style={{ color: 'var(--bad)' }}>{msg}</p>}
      </div>
      <SetupCard signedIn={!!state.signedIn} />
      <div className="card">
        <h3>Need help?</h3>
        <p className="muted small">Chat with the DSLR Snap team. We reply by email too, so you don't need to keep the page open.</p>
        <div className="row">
          <button className="btn" onClick={() => window.booth.openAccountWebsite('support')}>Help & chat</button>
        </div>
      </div>
      <div className="card">
        <h3>How licensing works</h3>
        <p className="muted small">
          One plan covers 2 booth computers. The booth checks your plan whenever it's online and keeps working offline for 14 days, so venue Wi-Fi never stops an event.
          Without a plan you get a 14-day free trial: everything works, but photos, prints, GIFs and videos carry a "DSLR Snap free trial" watermark.
          After 14 days guests can't start a session until you choose a plan.
        </p>
      </div>
    </section>
  )
}

/** "Email me before my trial ends": two emails at most, 3 days before and when it ends. */
function TrialReminder({ current }: { current?: string }) {
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async (value: string) => {
    setBusy(true)
    setMsg(null)
    try {
      await window.booth.accountTrialReminder(value)
      setEmail('')
    } catch (e) {
      setMsg(String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Account)?Error: /, ''))
    } finally {
      setBusy(false)
    }
  }
  if (current) {
    return (
      <p className="muted small">
        We'll email {current} 3 days before the trial ends.{' '}
        <button className="btn ghost small" disabled={busy} onClick={() => save('')}>Stop reminder</button>
      </p>
    )
  }
  return (
    <form className="field" onSubmit={(e) => { e.preventDefault(); void save(email) }}>
      <span className="field-label">Email me before my trial ends (optional)</span>
      <div className="row">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" style={{ width: 260 }} />
        <button className="btn" disabled={busy || !email.includes('@')}>Remind me</button>
      </div>
      <span className="muted small">Two emails at most: 3 days before it ends, and when it has ended. Nothing else.</span>
      {msg && <span className="small" style={{ color: 'var(--bad)' }}>{msg}</span>}
    </form>
  )
}

type SetupInfo = Awaited<ReturnType<typeof window.booth.setupInfo>>
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

/**
 * Running two booths: save this computer's templates and booth preferences to the account, then
 * copy them onto the other computer. Camera and printer choices stay with each computer.
 */
function SetupCard({ signedIn }: { signedIn: boolean }) {
  const [info, setInfo] = useState<SetupInfo | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [includePin, setIncludePin] = useState(false)
  const [what, setWhat] = useState({ templates: true, prefs: true, pin: false })

  useEffect(() => {
    if (signedIn) window.booth.setupInfo().then(setInfo).catch(() => setInfo(null))
  }, [signedIn])

  const run = async (fn: () => Promise<string>) => {
    setBusy(true)
    setMsg(null)
    try {
      setMsg(await fn())
    } catch (e) {
      setMsg(String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Account)?Error: /, ''))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card">
      <h3>Use this setup on another computer</h3>
      <p className="muted small">Running more than one booth? Save your templates, booth lock and pedal key to your account, then copy them onto the other computer. Camera, printer and webcam choices stay with each computer; your saved camera settings already follow you.</p>
      {!signedIn ? (
        <p className="muted small">Sign in under Licence to use this.</p>
      ) : (
        <>
          <p className="small">
            {info === undefined ? 'Checking your account…' : info ? <>Saved from <strong>{info.savedFrom}</strong> on {when(info.savedAt)}: {info.templates} template{info.templates === 1 ? '' : 's'}{info.hasPin ? ', operator PIN' : ''}.</> : 'Nothing saved to your account yet.'}
          </p>
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => run(async () => {
              const r = await window.booth.setupSave(includePin)
              setInfo(r)
              return `Saved ${r.templates} template${r.templates === 1 ? '' : 's'} and your booth preferences${r.hasPin ? ' and PIN' : ''}.`
            })}>{busy ? 'Working…' : "Save this computer's setup"}</button>
            <label className="check small"><input type="checkbox" checked={includePin} onChange={(e) => setIncludePin(e.target.checked)} /> Include the operator PIN</label>
          </div>
          {info && (
            <div className="field">
              <span className="field-label">Copy to this computer</span>
              <div className="row">
                <label className="check small"><input type="checkbox" checked={what.templates} onChange={(e) => setWhat({ ...what, templates: e.target.checked })} /> Templates</label>
                <label className="check small"><input type="checkbox" checked={what.prefs} onChange={(e) => setWhat({ ...what, prefs: e.target.checked })} /> Booth lock & pedal key</label>
                {info.hasPin && <label className="check small"><input type="checkbox" checked={what.pin} onChange={(e) => setWhat({ ...what, pin: e.target.checked })} /> Operator PIN</label>}
              </div>
              <button className="btn primary" disabled={busy || !(what.templates || what.prefs || what.pin)} onClick={() => confirm('Copy the saved setup onto this computer? Templates copied before are updated, not duplicated.') && run(async () => {
                const r = await window.booth.setupCopy(what)
                const parts = [r.templates ? `${r.templates} template${r.templates === 1 ? '' : 's'}` : '', r.prefs ? 'booth preferences' : '', r.pin ? 'operator PIN' : ''].filter(Boolean)
                return `Copied ${parts.join(', ') || 'nothing'}.${r.skipped.length ? ` Couldn't fetch the design for: ${r.skipped.join(', ')}. Save it again on the other computer.` : ''}`
              })}>Copy setup to this computer</button>
            </div>
          )}
          {msg && <p className="muted small">{msg}</p>}
        </>
      )}
    </div>
  )
}

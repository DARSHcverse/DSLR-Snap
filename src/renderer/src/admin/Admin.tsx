import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { DeviceSnapshot, RemoteInfo, StationInfo } from '@shared/api'
import type { BoothEvent, DeviceSettings, DeviceState, EventStats, PrinterDetection, PrintJob, SessionRecord } from '@shared/types'
import AccountTab, { TrialStrip, useAccount } from './Account'
import CameraSetup from './CameraSetup'
import EventsTab from './Events'
import Home from './Home'
import TemplatesTab, { message } from './Templates'
import { isPedalKey, keyLabel } from '@shared/trigger'

type Tab = 'home' | 'events' | 'templates' | 'prints' | 'sessions' | 'camera' | 'devices' | 'account'

/** Sidebar groups follow when the operator needs them: set up an event, run it, then rarely-touched setup. */
const NAV: { group?: string; items: { tab: Tab; label: string; icon: ReactNode }[] }[] = [
  { items: [{ tab: 'home', label: 'Home', icon: <path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /> }] },
  {
    group: 'Event',
    items: [
      { tab: 'events', label: 'Events', icon: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></> },
      { tab: 'templates', label: 'Templates', icon: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 9v12" /></> }
    ]
  },
  {
    group: 'During the event',
    items: [
      { tab: 'prints', label: 'Print queue', icon: <><path d="M7 9V4h10v5" /><rect x="3" y="9" width="18" height="8" rx="1.5" /><path d="M7 14h10v6H7z" /></> },
      { tab: 'sessions', label: 'Photos & stats', icon: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><rect x="13" y="13" width="8" height="8" rx="1.5" /></> }
    ]
  },
  {
    group: 'Setup',
    items: [
      { tab: 'camera', label: 'Camera', icon: <><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13" r="3.5" /></> },
      { tab: 'devices', label: 'Printer & devices', icon: <><path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8" /><circle cx="12" cy="12" r="3" /></> },
      { tab: 'account', label: 'Account', icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></> }
    ]
  }
]

const dot = (s?: DeviceState) => (s === 'ready' ? 'ok' : s === 'busy' || s === 'connecting' ? 'busy' : 'bad')

export default function Admin({ onExit }: { onExit: () => void }) {
  const [tab, setTab] = useState<Tab>('home')
  const [upgrading, setUpgrading] = useState(false)
  const [devices, setDevices] = useState<DeviceSnapshot | null>(null)
  const [failedPrints, setFailedPrints] = useState(0)
  const account = useAccount()

  useEffect(() => {
    window.booth.getDevices().then(setDevices)
    return window.booth.onDevices(setDevices)
  }, [])
  useEffect(() => {
    const load = () =>
      window.booth.listPrintJobs().then((jobs) => setFailedPrints(jobs.filter((j) => j.status === 'failed' || j.status === 'needs_check').length))
    void load()
    return window.booth.onPrintJobs(() => void load())
  }, [])

  /** Small status shown next to a menu item: a coloured dot or a count. */
  const marker = (t: Tab): ReactNode => {
    if (t === 'camera') return <span className={`side-dot ${dot(devices?.camera.state)}`} title={devices?.camera.state} />
    if (t === 'devices') return <span className={`side-dot ${dot(devices?.printer.state)}`} title={devices?.printer.state} />
    if (t === 'prints') {
      if (failedPrints) return <span className="side-badge bad">{failedPrints}</span>
      if (devices?.printer.queueLength) return <span className="side-badge">{devices.printer.queueLength}</span>
    }
    if (t === 'account' && account?.mode === 'trial') return <span className="side-badge busy">Trial</span>
    if (t === 'account' && account?.mode === 'locked') return <span className="side-badge bad">!</span>
    return null
  }

  return (
    <div className="admin">
      <aside className="side">
        <div className="side-brand">
          <img src="/logo-wordmark.png" alt="DSLR Snap" />
          <span className="muted small">Operator</span>
        </div>
        <nav className="side-nav">
          {NAV.map((g, i) => (
            <div key={g.group ?? i} className="side-group">
              {g.group && <p className="side-label">{g.group}</p>}
              {g.items.map((it) => (
                <button key={it.tab} className={`side-item ${tab === it.tab ? 'on' : ''}`} onClick={() => setTab(it.tab)} title={it.label}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{it.icon}</svg>
                  <span className="side-text">{it.label}</span>
                  {marker(it.tab)}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <button className="btn primary side-start" onClick={onExit}>▶ <span className="side-text">Start booth</span></button>
      </aside>
      <main className="admin-body">
        <TrialStrip account={account} onSignIn={() => { setUpgrading(true); setTab('account') }} onOpenAccount={() => setTab('account')} />
        {tab === 'home' && <Home devices={devices} account={account} onStart={onExit} onNavigate={setTab} />}
        {tab === 'events' && <EventsTab devices={devices} onLaunch={onExit} />}
        {tab === 'templates' && <TemplatesTab />}
        {tab === 'camera' && <CameraSetup devices={devices} />}
        {tab === 'devices' && <DevicesTab devices={devices} />}
        {tab === 'prints' && <PrintsTab />}
        {tab === 'sessions' && <SessionsTab />}
        {tab === 'account' && <AccountTab key={String(upgrading)} upgrading={upgrading} />}
      </main>
    </div>
  )
}

function DevicesTab({ devices }: { devices: DeviceSnapshot | null }) {
  const [s, setS] = useState<DeviceSettings | null>(null)
  const [found, setFound] = useState<PrinterDetection | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const detect = () => window.booth.detectPrinters().then(setFound).catch(() => setFound(null))
  useEffect(() => {
    window.booth.getDeviceSettings().then(setS)
    void detect()
    // Pick up a printer plugged in while this screen is open.
    const t = setInterval(() => void detect(), 5000)
    return () => clearInterval(t)
  }, [])
  if (!s) return <div className="spinner" />

  const save = async (next: DeviceSettings) => {
    setS(next)
    await window.booth.saveDeviceSettings(next)
    void detect()
  }
  const printerField = (key: 'printerName4x6' | 'printerName2x6', label: string) => {
    const detected = key === 'printerName4x6' ? found?.queue4x6 : found?.queue2x6
    const installed = found?.installed ?? []
    return (
      <label>{label}
        <select value={s[key]} onChange={(e) => save({ ...s, [key]: e.target.value })}>
          <option value="">Automatic — {detected ?? 'no DNP printer found'}</option>
          {installed.map((p) => <option key={p} value={p}>{p}</option>)}
          {s[key] && !installed.includes(s[key]) && <option value={s[key]}>{s[key]} (not connected)</option>}
        </select>
      </label>
    )
  }
  const test = async (format: '4x6' | '2x6') => {
    setMsg(`Sending ${format} test print…`)
    try {
      await window.booth.testPrint(format)
      setMsg(`${format} test print sent. Check: red border just trimmed, blue box fully visible${format === '2x6' ? ', cut on the green line' : ''}.`)
    } catch (e) {
      setMsg(String(e))
    }
  }

  return (
    <section className="devices">
      <div className="card">
        <h3>Camera</h3>
        <p className="muted">{devices?.camera.model ?? '—'} · {devices?.camera.state}{devices?.camera.message ? ` · ${devices.camera.message}` : ''}</p>
        <label>Driver
          <select value={s.cameraDriver} onChange={(e) => save({ ...s, cameraDriver: e.target.value as DeviceSettings['cameraDriver'] })}>
            <option value="auto">Automatic (Canon or Nikon over USB)</option>
            <option value="canon-edsdk">Canon EOS via USB</option>
            <option value="nikon">Nikon via USB (beta)</option>
            <option value="mock">Mock camera (testing)</option>
          </select>
        </label>
        <button className="btn" onClick={() => window.booth.reconnectCamera()}>Reconnect camera</button>
      </div>
      <div className="card">
        <h3>Printer</h3>
        <p className="muted">{devices?.printer.printerName ?? '—'} · {devices?.printer.state}{devices?.printer.message ? ` · ${devices.printer.message}` : ''}</p>
        <label>Driver
          <select value={s.printerDriver} onChange={(e) => save({ ...s, printerDriver: e.target.value as DeviceSettings['printerDriver'] })}>
            <option value="auto">Automatic (DNP via Windows)</option>
            <option value="windows-driver">Windows printer driver (DNP)</option>
            <option value="mock">Mock printer (saves to folder)</option>
          </select>
        </label>
        {devices?.printer.driver === 'windows-driver' && (
          <>
            {printerField('printerName4x6', 'Printer for 4×6')}
            {printerField('printerName2x6', 'Printer for 2×6 strips')}
            <CutSettings found={found} onChanged={detect} />
          </>
        )}
        <div className="row">
          <button className="btn" onClick={() => test('4x6')}>Test print 4×6</button>
          <button className="btn" onClick={() => test('2x6')}>Test print 2×6</button>
        </div>
        {msg && <p className="muted">{msg}</p>}
      </div>
      <PaperCard paper={devices?.paper ?? null} />
      <WebcamCard settings={s} save={save} />
      <div className="card">
        <h3>360 camera (GoPro)</h3>
        <p className={devices?.gopro.state === 'ready' ? '' : 'muted'}>
          <span className={`side-dot ${devices?.gopro.state === 'ready' ? 'ok' : devices?.gopro.state === 'connecting' || devices?.gopro.state === 'recording' ? 'busy' : 'bad'}`} style={{ display: 'inline-block', marginRight: 8 }} />
          {devices?.gopro.state === 'ready' ? 'GoPro connected by USB' : devices?.gopro.state === 'recording' ? 'Recording…' : (devices?.gopro.message ?? 'Looking for a GoPro…')}
        </p>
        <p className="muted small">GoPro HERO9–12. Plug it in by USB and switch it on; it's found automatically within a few seconds, no GoPro app needed. Use a memory card with space and keep it charging.</p>
      </div>
      <PhoneRemoteCard />
      <SharingStationCard />
      <PedalCard settings={s} save={save} />
      <div className="card">
        <h3>Booth lock</h3>
        <label className="check">
          <input type="checkbox" checked={s.kioskLock} onChange={(e) => save({ ...s, kioskLock: e.target.checked })} />
          Lock the screen while guests use the booth
        </label>
        <p className="muted small">
          Full screen over the Windows taskbar, and close or quit shortcuts are ignored. To leave, open the operator menu (five taps in the top-left corner, or Ctrl+Shift+A), so set an operator PIN too.
          Works in the installed app. The Windows key can't be blocked by any app, so for public venues also turn on Windows' own kiosk mode (Assigned Access).
        </p>
      </div>
      <div className="card">
        <h3>Phone alerts</h3>
        <label className="check">
          <input type="checkbox" checked={s.phoneAlerts !== false} onChange={(e) => save({ ...s, phoneAlerts: e.target.checked })} />
          Email me when the booth needs attention
        </label>
        <p className="muted small">
          When this computer is signed in, your account email gets a message (so it pops up on your phone) when paper is running low, a print fails, the camera is
          disconnected for a minute while guests use the booth, or a print package is nearly used up. At most one per problem every half hour.
        </p>
      </div>
      <div className="card">
        <h3>Digital delivery</h3>
        <p className="muted">
          {devices?.uploads.enabled
            ? `Cloud gallery connected · ${devices.uploads.done} uploaded, ${devices.uploads.pending} pending, ${devices.uploads.failed} retrying`
            : 'Off. QR downloads and the host gallery need this booth signed in with an active plan (Account).'}
        </p>
      </div>
      <PinCard />
      <AppInfo />
    </section>
  )
}

/** Foot pedal or Bluetooth clicker: they type a key; the booth starts on it (from any booth type). */
function PedalCard({ settings, save }: { settings: DeviceSettings; save: (s: DeviceSettings) => Promise<void> }) {
  const [learning, setLearning] = useState(false)
  const [lastPress, setLastPress] = useState<string | null>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (learning) {
        e.preventDefault()
        setLearning(false)
        void save({ ...settings, pedalKey: e.code })
      } else if (settings.pedalKey !== 'off' && isPedalKey(e, settings.pedalKey)) {
        setLastPress(keyLabel(e.code))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [learning, settings, save])
  return (
    <div className="card">
      <h3>Foot pedal / clicker</h3>
      <p>
        Starts with: <strong>{keyLabel(settings.pedalKey)}</strong>
        {settings.pedalKey === 'auto' && <span className="muted small"> (Space, Enter, Page Up/Down, arrows)</span>}
      </p>
      <div className="row">
        <button className={`btn ${learning ? 'primary' : ''}`} onClick={() => setLearning(!learning)}>{learning ? 'Press the pedal now…' : 'Learn key'}</button>
        {settings.pedalKey !== 'auto' && <button className="btn ghost" onClick={() => save({ ...settings, pedalKey: 'auto' })}>Use common keys</button>}
        {settings.pedalKey !== 'off' && <button className="btn ghost" onClick={() => save({ ...settings, pedalKey: 'off' })}>Turn off</button>}
      </div>
      {lastPress && <p className="muted small" style={{ color: 'var(--ok)' }}>✓ Pedal works ({lastPress}). On the booth screen it starts a session.</p>}
      <p className="muted small">
        Any USB foot pedal or Bluetooth presentation clicker works: they act like a key. One press starts a photo session, a video message or a 360 spin from the start screen; on the final screen it goes back to the start. Presses during a countdown or spin are ignored. The phone remote has a Start button too.
      </p>
    </div>
  )
}

/** A photo wall for guests on a tablet (venue Wi-Fi) or a second screen: they find their photo and take it home. */
function SharingStationCard() {
  const [info, setInfo] = useState<StationInfo | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => void window.booth.stationInfo().then(setInfo), [])
  const run = (p: Promise<StationInfo>) => {
    setMsg(null)
    return p.then(setInfo).catch((e) => setMsg(message(e)))
  }
  return (
    <div className="card">
      <h3>Sharing station</h3>
      <label className="check">
        <input type="checkbox" checked={!!info?.enabled} onChange={(e) => run(window.booth.stationSetEnabled(e.target.checked))} />
        Show guests a wall of this event's photos
      </label>
      <p className="muted small">
        Guests tap their photo and scan its QR code, or have it emailed. It only shows the running event, and can't control the booth.
        Put it on a tablet on the same Wi-Fi, or on a second screen plugged into this computer.
      </p>
      {info?.enabled && (
        <>
          <div className="row">
            <button className="btn" disabled={(info.screens ?? 1) < 2} onClick={() => window.booth.stationOpenScreen().catch((e) => setMsg(message(e)))}>
              Show on second screen
            </button>
            {(info.screens ?? 1) < 2 && <span className="muted small">No second screen found.</span>}
          </div>
          {info.url && (
            <div className="row host-link">
              <img src={info.qr} alt="QR code to open the sharing station on a tablet" />
              <div className="field">
                <span className="muted small">On the tablet, scan this or type the address into the browser:</span>
                <code className="small">{info.url}</code>
                <button className="btn small" onClick={() => confirm('Make a new link? Tablets using the old one stop working.') && run(window.booth.stationNewLink())}>New link</button>
              </div>
            </div>
          )}
        </>
      )}
      {info?.problem && <p className="warn small">{info.problem}</p>}
      {msg && <p className="warn small">{msg}</p>}
    </div>
  )
}

/** Status, pause, retries and reprints from the operator's phone, over the venue network. */
function PhoneRemoteCard() {
  const [info, setInfo] = useState<RemoteInfo | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => void window.booth.remoteInfo().then(setInfo), [])
  const run = (p: Promise<RemoteInfo>) => p.then(setInfo).catch((e) => setMsg(message(e)))
  return (
    <div className="card">
      <h3>Phone remote</h3>
      <label className="check">
        <input type="checkbox" checked={!!info?.enabled} onChange={(e) => run(window.booth.remoteSetEnabled(e.target.checked))} />
        Control the booth from my phone
      </label>
      {info?.enabled && info.url && (
        <div className="row host-link">
          <img src={info.qr} alt="QR code for the phone remote" />
          <div className="field">
            <span className="muted small">Scan with your phone's camera. The phone must be on the same Wi-Fi or hotspot as this computer.</span>
            <button className="btn small" onClick={() => confirm('Make a new link? Phones using the old one stop working.') && run(window.booth.remoteNewLink())}>New link</button>
          </div>
        </div>
      )}
      {info?.problem && <p className="warn small">{info.problem}</p>}
      <p className="muted small">See the camera, printer, paper and guest count, pause the booth, retry failed prints and reprint recent sessions. If Windows asks, allow DSLR Snap on private networks.</p>
      {msg && <p className="warn small">{msg}</p>}
    </div>
  )
}

/**
 * "2inch cut" lives in the DNP driver's Printing Preferences. These buttons open that Windows dialog
 * for the right printer; DSLR Snap comes back to the front when it's closed.
 */
function CutSettings({ found, onChanged }: { found: PrinterDetection | null; onChanged: () => void }) {
  const [format, setFormat] = useState<'4x6' | '2x6' | null>(null)
  const [settingUp, setSettingUp] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [eventFormat, setEventFormat] = useState<'4x6' | '2x6' | null>(null)
  useEffect(() => void window.booth.getActiveEvent().then((a) => setEventFormat(a?.template.format ?? null)).catch(() => undefined), [])
  if (!found?.queue4x6) return null
  const separate = !!found.queue2x6 && found.queue2x6 !== found.queue4x6

  const open = async (f: '4x6' | '2x6') => {
    setFormat(f)
    setMsg(null)
    try {
      const t = await window.booth.openPrinterPreferences(f)
      setMsg(`Back from the settings for ${t.printer}. Press "Test print ${f === '2x6' ? '2×6' : '4×6'}" to check the ${f === '2x6' ? 'cut' : 'print'}.`)
      onChanged()
    } catch (e) {
      setMsg(message(e))
    } finally {
      setFormat(null)
    }
  }

  const setUp = async () => {
    setSettingUp(true)
    setMsg(null)
    try {
      const r = await window.booth.setupStripCutting()
      setMsg(
        r.status === 'done'
          ? `Done: "${r.printer}" cuts 2×6 strips${r.fourBySixUncut ? ' and 4×6 prints stay uncut' : ''}. Press "Test print 2×6" to check${r.fourBySixUncut ? '' : ', and make sure 4×6 has the cut OFF'}.`
          : `Added "${r.printer}". If you ticked 2inch cut ON and pressed OK, strips now cut by themselves. Press "Test print 2×6" to check.`
      )
      onChanged()
    } catch (e) {
      setMsg(message(e))
    } finally {
      setSettingUp(false)
    }
  }

  return (
    <div className="field cut-settings">
      <span className="field-label">2-inch cut (strips)</span>
      {settingUp ? (
        <p className="busy-note">
          Setting up a second printer entry for strips… If Windows asks for permission, press <strong>Yes</strong>. If the printer settings open, set{' '}
          <strong>2inch cut</strong> to <strong>ON</strong> and press <strong>OK</strong>.
        </p>
      ) : format ? (
        <p className="busy-note">
          Printer settings are open: find <strong>2inch cut</strong> (usually under Advanced or Options), set it to{' '}
          <strong>{format === '2x6' ? 'ON' : 'OFF'}</strong>, then press <strong>OK</strong>. You&apos;ll come straight back here.
        </p>
      ) : separate ? (
        <>
          <div className="row">
            <button className="btn" onClick={() => open('2x6')}>2×6 printer settings (cut ON)</button>
            <button className="btn" onClick={() => open('4x6')}>4×6 printer settings (cut OFF)</button>
          </div>
          <p className="muted small">Two printer entries: strips print cut, 4×6 prints uncut, automatically. Use these to check or fix the cut setting on each.</p>
        </>
      ) : (
        <>
          <div className="row">
            <button className="btn primary" onClick={setUp}>Set up automatic 2×6 cutting</button>
          </div>
          <p className="muted small">
            Recommended, once: adds a second printer entry for strips with the cut on, so strips cut and 4×6 prints don&apos;t, without changing settings between events.
          </p>
          <div className="row">
            <button className="btn" onClick={() => open('2x6')}>Turn cut ON (for 2×6 strips)</button>
            <button className="btn" onClick={() => open('4x6')}>Turn cut OFF (for 4×6 prints)</button>
          </div>
          <p className="muted small">
            One printer entry, so it cuts or doesn&apos;t for every print. {eventFormat ? `The active event prints ${eventFormat === '2x6' ? '2×6 strips: cut ON' : '4×6: cut OFF'}. ` : ''}
            Each button opens the printer&apos;s settings; change <strong>2inch cut</strong>, press OK, and you&apos;re back here.
          </p>
        </>
      )}
      {msg && <p className="muted small">{msg}</p>}
    </div>
  )
}

/** Video guestbook: which webcam and microphone to record with, with a live check. */
function WebcamCard({ settings, save }: { settings: DeviceSettings; save: (s: DeviceSettings) => Promise<void> }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const preview = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    let stream: MediaStream | null = null
    ;(async () => {
      try {
        // Device names only appear once access is granted, so open the chosen camera first.
        stream = await navigator.mediaDevices.getUserMedia({
          video: settings.videoInputId ? { deviceId: { exact: settings.videoInputId } } : true,
          audio: settings.audioInputId ? { deviceId: { exact: settings.audioInputId } } : true
        })
        if (preview.current) preview.current.srcObject = stream
        setDevices(await navigator.mediaDevices.enumerateDevices())
        setError(null)
      } catch (e) {
        setError(e instanceof Error && e.name === 'NotFoundError' ? 'No webcam or microphone found.' : `Can't open the webcam: ${e instanceof Error ? e.message : e}`)
      }
    })()
    return () => stream?.getTracks().forEach((t) => t.stop())
  }, [settings.videoInputId, settings.audioInputId])
  const pick = (kind: MediaDeviceKind, key: 'videoInputId' | 'audioInputId', label: string) => (
    <label>{label}
      <select value={settings[key]} onChange={(e) => save({ ...settings, [key]: e.target.value })}>
        <option value="">System default</option>
        {devices.filter((d) => d.kind === kind && d.deviceId).map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Unnamed device'}</option>)}
      </select>
    </label>
  )
  return (
    <div className="card">
      <h3>Video guestbook</h3>
      <video ref={preview} className="webcam-preview mirror" autoPlay muted playsInline />
      {pick('videoinput', 'videoInputId', 'Webcam')}
      {pick('audioinput', 'audioInputId', 'Microphone')}
      <p className="muted small">Any USB webcam, or a GoPro in webcam mode. The DSLR stays the photo camera.</p>
      {error && <p className="warn small">{error}</p>}
    </div>
  )
}

/** DS-RX1HS rolls: 700 × 4×6 (strip pairs print as one 4×6 sheet), or 350 × 6×8. */
const ROLL_SIZES = [700, 350]

function PaperCard({ paper }: { paper: DeviceSnapshot['paper'] }) {
  const [custom, setCustom] = useState('')
  const load = (n: number) => confirm(`Start counting a new roll of ${n} prints?`) && void window.booth.newPaperRoll(n)
  const pct = paper ? Math.round((paper.remaining / paper.capacity) * 100) : 0
  return (
    <div className="card">
      <h3>Paper</h3>
      {paper ? (
        <>
          <p className={paper.remaining <= 50 ? 'warn' : ''}>
            <strong>{paper.remaining}</strong> of {paper.capacity} prints left
          </p>
          <div className="meter"><span style={{ width: `${pct}%` }} className={paper.remaining <= 50 ? 'low' : ''} /></div>
          <p className="muted small">Counted from prints sent since you loaded the roll on {new Date(paper.loadedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}. Test prints aren't counted. With Phone alerts on, you get an email at 50 and 15 prints left.</p>
        </>
      ) : (
        <p className="muted">Press the button when you load a roll, and the booth counts down the prints left and warns you before it runs out.</p>
      )}
      <div className="row">
        {ROLL_SIZES.map((n) => <button key={n} className="btn" onClick={() => load(n)}>New roll: {n} prints</button>)}
        <input value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))} placeholder="Other" style={{ width: 90 }} inputMode="numeric" />
        <button className="btn ghost" disabled={!Number(custom)} onClick={() => load(Number(custom))}>Set</button>
      </div>
    </div>
  )
}

function AppInfo() {
  const [info, setInfo] = useState<{ version: string; dataDir: string; logFile: string } | null>(null)
  useEffect(() => void window.booth.appInfo().then(setInfo), [])
  return (
    <div className="card">
      <h3>App</h3>
      {info && <p className="muted small">Version {info.version}<br />Photos folder: {info.dataDir}<br />Log: {info.logFile}</p>}
      <div className="row">
        <button className="btn" onClick={() => window.booth.openEventFolder()}>Open photos folder</button>
        <button className="btn" onClick={async () => {
          await window.booth.setPhotosFolder(true)
          setInfo(await window.booth.appInfo())
        }}>Change folder…</button>
        <button className="btn ghost danger" onClick={() => confirm('Quit the booth app?') && window.booth.quit()}>Quit app</button>
      </div>
    </div>
  )
}

function PrintsTab() {
  const [jobs, setJobs] = useState<PrintJob[]>([])
  useEffect(() => {
    const load = () => window.booth.listPrintJobs().then(setJobs)
    load()
    return window.booth.onPrintJobs(load)
  }, [])
  const label: Record<PrintJob['status'], string> = {
    queued: 'Queued', sending: 'Sending…', sent: 'Sent to printer', failed: 'Failed', needs_check: 'Check printer', cancelled: 'Cancelled'
  }
  return (
    <section>
      <h2>Print queue</h2>
      <p className="muted small">Failed jobs are never retried automatically, so nothing prints twice by accident. "Check printer" means the app closed mid-send — look at the printer before reprinting.</p>
      <table className="table">
        <tbody>
          {jobs.map((j) => (
            <tr key={j.id}>
              <td><strong>{new Date(j.createdAt).toLocaleTimeString('en-GB')}</strong> · {j.format} · {j.copies} cop{j.copies > 1 ? 'ies' : 'y'}
                {j.lastError && <div className="warn small">{j.lastError}</div>}</td>
              <td><span className={`pill ${j.status === 'sent' ? 'ok' : j.status === 'failed' || j.status === 'needs_check' ? 'bad' : 'busy'}`}>{label[j.status]}</span></td>
              <td className="actions">
                {(j.status === 'failed' || j.status === 'needs_check') && <button className="btn small" onClick={() => window.booth.retryPrintJob(j.id)}>Retry</button>}
                {j.status === 'needs_check' && <button className="btn small ghost" onClick={() => window.booth.markPrintJobPrinted(j.id)}>It printed</button>}
                {(j.status === 'queued' || j.status === 'failed' || j.status === 'needs_check') && <button className="btn small ghost" onClick={() => window.booth.cancelPrintJob(j.id)}>Cancel</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {jobs.length === 0 && <p className="muted">No print jobs yet.</p>}
    </section>
  )
}

function SessionsTab() {
  const [eventId, setEventId] = useState<string | null>(null)
  const [eventName, setEventName] = useState('')
  const [events, setEvents] = useState<BoothEvent[]>([])
  // The event being looked at: the running one until the operator picks a past event.
  const picked = useRef<string | null>(null)
  const [sessions, setSessions] = useState<SessionRecord[]>([])
  const [stats, setStats] = useState<EventStats | null>(null)
  const [pkg, setPkg] = useState<{ used: number; limit: number } | null>(null)
  const [guestEmails, setGuestEmails] = useState(0)
  const [originals, setOriginals] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  const load = async () => {
    const all = await window.booth.listEvents()
    setEvents(all)
    const ev = all.find((e) => e.id === picked.current) ?? (await window.booth.getActiveEvent())?.event
    if (!ev) return
    setEventId(ev.id)
    setEventName(ev.name)
    setSessions(await window.booth.listSessions(ev.id))
    setStats(await window.booth.eventStats(ev.id))
    setPkg(ev.printLimit ? { used: await window.booth.eventPrintCount(ev.id), limit: ev.printLimit } : null)
    setGuestEmails(await window.booth.guestEmailCount(ev.id))
  }
  const pick = (id: string) => {
    picked.current = id
    void load()
  }
  useEffect(() => {
    void load()
    return window.booth.onPrintJobs(() => void load())
  }, [])

  const exportPhotos = async () => {
    if (!eventId) return
    setStatus('Choose a folder or USB stick…')
    try {
      const res = await window.booth.exportEventPhotos(eventId, originals)
      setStatus(res ? `Copied ${res.prints} print${res.prints === 1 ? '' : 's'}${originals ? ` and ${res.originals} original photo${res.originals === 1 ? '' : 's'}` : ''} to ${res.folder}${res.missing ? ` (${res.missing} file${res.missing === 1 ? '' : 's'} missing on disk)` : ''}.` : null)
    } catch (e) {
      setStatus(message(e))
    }
  }

  if (!eventId) return <p className="muted">No active event. Launch an event to see its stats.</p>
  const done = sessions.filter((s) => s.status === 'complete')
  return (
    <section className="stats">
      <div className="row stats-head">
        <h2>{eventName}</h2>
        {events.length > 1 && (
          <select value={eventId} onChange={(e) => pick(e.target.value)} aria-label="Event">
            {events.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.date}</option>)}
          </select>
        )}
      </div>
      {stats && (
        <div className="stat-grid">
          <Stat value={stats.sessions} label="Guest sessions" />
          <Stat value={stats.photos} label="Photos taken" />
          <Stat value={stats.prints.sent} label="Prints sent" />
          {stats.gifs > 0 && <Stat value={stats.gifs} label="GIFs & boomerangs" />}
          {stats.emails.sent + stats.emails.waiting > 0 && (
            <Stat value={stats.emails.sent} label="Photos emailed" detail={stats.emails.waiting ? `${stats.emails.waiting} waiting for internet` : undefined} />
          )}
          {pkg && <Stat value={pkg.used} label={`of ${pkg.limit} prints in the package`} bad={pkg.used >= pkg.limit} detail={pkg.used >= pkg.limit ? 'Used up: guests get their photos digitally. Raise the limit in the event to keep printing.' : `${pkg.limit - pkg.used} left`} />}
          {stats.ended > 0 && <Stat value={stats.ended} label="Ended early" detail="Stopped before printing: no paper used. Their photos are in the event's Photos folder." />}
          <Stat value={stats.prints.pending + stats.prints.failed} label="Prints waiting or failed" bad={stats.prints.failed > 0} detail={stats.prints.lastError} />
          <Stat value={stats.uploads.done} label="QR downloads ready" bad={stats.uploads.failed > 0}
            detail={stats.uploads.failed || stats.uploads.pending ? `${stats.uploads.pending} uploading, ${stats.uploads.failed} retrying${stats.uploads.lastError ? ` · ${stats.uploads.lastError}` : ''}` : undefined} />
        </div>
      )}
      {stats && stats.hours.length > 1 && <HourChart hours={stats.hours} />}
      <div className="card">
        <h3>Give the client their photos</h3>
        <p className="muted small">Copies every finished design into a folder named after the event, for example on a USB stick. Run it again later to add new sessions.</p>
        <label className="check"><input type="checkbox" checked={originals} onChange={(e) => setOriginals(e.target.checked)} /> Include the original camera photos</label>
        <div className="row">
          <button className="btn primary" disabled={!done.length} onClick={exportPhotos}>Export photos…</button>
          <button className="btn ghost" onClick={() => window.booth.openEventFolder(eventId)}>Open event folder</button>
        </div>
        {status && <p className="muted small">{status}</p>}
      </div>
      {guestEmails > 0 && (
        <div className="card">
          <h3>Guest emails</h3>
          <p className="muted small">{guestEmails} guest{guestEmails === 1 ? '' : 's'} asked for their photos by email. The list shows who ticked your marketing box; only contact those who did.</p>
          <div className="row">
            <button className="btn" onClick={async () => {
              try {
                const r = await window.booth.exportGuestEmails(eventId)
                if (r) setStatus(`Saved ${r.count} emails to ${r.path}`)
              } catch (e) {
                setStatus(message(e))
              }
            }}>Save guest list (CSV)…</button>
          </div>
        </div>
      )}
      <HostGallery eventId={eventId} />
      <table className="table">
        <tbody>
          {done.map((s) => (
            <tr key={s.id}>
              <td>{new Date(s.createdAt).toLocaleTimeString('en-GB')} · {s.photoPaths.length} photos {s.galleryUrl ? '· uploaded' : ''}</td>
              <td className="actions"><button className="btn small" onClick={() => window.booth.reprint(s.id, crypto.randomUUID(), 1)}>Reprint</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** The host's shareable page with every photo of the event: show the QR at the end of the night, or send the link. */
function HostGallery({ eventId }: { eventId: string }) {
  const [link, setLink] = useState<{ url: string; qr: string } | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const get = async () => {
    setStatus('Creating the link…')
    try {
      setLink(await window.booth.eventGalleryLink(eventId))
      setStatus(null)
    } catch (e) {
      setStatus(message(e))
    }
  }
  return (
    <div className="card">
      <h3>Host gallery</h3>
      <p className="muted small">One page with every photo from this event, for the couple or client. Photos appear as they upload and stay online for a year.</p>
      {link ? (
        <div className="row host-link">
          <img src={link.qr} alt="QR code for the host gallery" />
          <div className="field">
            <code className="small">{link.url}</code>
            <div className="row">
              <button className="btn small" onClick={() => void navigator.clipboard.writeText(link.url).then(() => setStatus('Link copied.'))}>Copy link</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="row"><button className="btn" onClick={get}>Get host gallery link</button></div>
      )}
      {status && <p className="muted small">{status}</p>}
    </div>
  )
}

/** Guests per hour, so the operator can tell the client when the booth was busiest. */
function HourChart({ hours }: { hours: { at: number; sessions: number }[] }) {
  const max = Math.max(...hours.map((h) => h.sessions))
  const label = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const busiest = hours.find((h) => h.sessions === max)!
  return (
    <div className="card">
      <h3>Guests per hour</h3>
      <p className="muted small">Busiest: {label(busiest.at)} to {label(busiest.at + 3_600_000)}, {max} guest{max === 1 ? '' : 's'}.</p>
      <div className="hour-chart" role="img" aria-label={hours.map((h) => `${label(h.at)}: ${h.sessions}`).join(', ')}>
        {hours.map((h) => (
          <div key={h.at} className="hour-col" title={`${label(h.at)}: ${h.sessions} guest${h.sessions === 1 ? '' : 's'}`}>
            <span className="hour-n small">{h.sessions || ''}</span>
            <div className="hour-bar" style={{ height: `${max ? (h.sessions / max) * 100 : 0}%` }} />
            <span className="hour-label small muted">{new Date(h.at).getHours().toString().padStart(2, '0')}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Stat({ value, label, bad, detail }: { value: number; label: string; bad?: boolean; detail?: string }) {
  return (
    <div className={`stat${bad ? ' bad' : ''}`}>
      <span className="stat-value">{value}</span>
      <span className="muted small">{label}</span>
      {detail && <span className={`small ${bad ? 'warn' : 'muted'}`}>{detail}</span>}
    </div>
  )
}

function PinCard() {
  const [has, setHas] = useState<boolean | null>(null)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  useEffect(() => void window.booth.hasPin().then(setHas), [])

  const save = async (value: string | null) => {
    try {
      await window.booth.setPin(has ? current : null, value)
      setHas(value !== null)
      setCurrent('')
      setNext('')
      setStatus(value === null ? 'PIN removed.' : 'PIN saved. It is needed to leave the booth screen.')
    } catch (e) {
      setStatus(message(e))
    }
  }
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 8)

  return (
    <div className="card">
      <h3>Operator PIN</h3>
      <p className="muted">{has ? 'Guests need this PIN to leave the booth screen.' : 'No PIN set: anyone can open this menu from the booth (hidden corner or Ctrl+Shift+A).'}</p>
      {has && <label>Current PIN<input type="password" inputMode="numeric" value={current} onChange={(e) => setCurrent(digits(e.target.value))} /></label>}
      <label>{has ? 'New PIN' : 'PIN (4 to 8 digits)'}<input type="password" inputMode="numeric" value={next} onChange={(e) => setNext(digits(e.target.value))} /></label>
      <div className="row">
        <button className="btn" disabled={next.length < 4 || (!!has && !current)} onClick={() => save(next)}>{has ? 'Change PIN' : 'Set PIN'}</button>
        {has && <button className="btn ghost danger" disabled={!current} onClick={() => save(null)}>Remove PIN</button>}
      </div>
      {status && <p className="muted small">{status}</p>}
    </div>
  )
}

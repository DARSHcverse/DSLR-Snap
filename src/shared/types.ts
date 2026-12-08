// Types shared by main process, preload and renderer.

export type PrintFormat = '4x6' | '2x6'
export type Orientation = 'portrait' | 'landscape'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface TextItem {
  /** Supports tokens: {event} {date} {time} */
  text: string
  x: number
  y: number
  size: number
  color: string
  fontFamily?: string
  weight?: 'normal' | 'bold'
  align?: 'start' | 'middle' | 'end'
}

export interface Template {
  id: string
  name: string
  format: PrintFormat
  /** 2x6 strips are always portrait. */
  orientation: Orientation
  background: string
  /** Absolute path to a transparent PNG sized to the design canvas. Drawn on top of photos. */
  overlayPath?: string
  /** Absolute path to an image sized to the design canvas. Drawn behind photos (designs without transparency). */
  backgroundPath?: string
  logo?: Rect & { path: string }
  /** A square where each guest's QR code (their download link) is printed; empty when there's no link. */
  qr?: Rect
  slots: Rect[]
  texts: TextItem[]
}

/** How an imported design is fitted to the print canvas. */
export type FitMode = 'stretch' | 'fit' | 'fill'

/** Choices the operator can override when importing; anything left out is guessed from the image. */
export interface TemplateImportOptions {
  /** Re-use the artwork file of an import in progress instead of creating another one. */
  draftId?: string
  format?: PrintFormat
  orientation?: Orientation
  fit?: FitMode
}

export interface TemplateImportDraft {
  /** Unsaved template; its artwork file already exists in the app's template folder. */
  template: Template
  /** Small preview of the fitted artwork for the editor. */
  artwork: string
  source: { fileName: string; width: number; height: number }
  fit: FitMode
  /** How the photo boxes were found: see-through holes, flat placeholder boxes, or not at all (defaults used). */
  detection: 'transparent' | 'placeholder' | 'none'
  notes: string[]
}

export interface BoothEvent {
  id: string
  name: string
  date: string // ISO date
  templateId: string
  photosPerSession: number
  countdownSeconds: number
  retakesAllowed: number
  printCopies: number
  autoPrint: boolean
  galleryEnabled: boolean
  /** Countdown before photos 2, 3… and before a retake (countdownSeconds is before the first photo). */
  shotIntervalSeconds: number
  /** How long each photo is shown after it's taken, with a Retake button; 0 = not shown. */
  photoReviewSeconds: number
  /** How long the final "printing" screen stays before returning to "Tap to start". */
  doneScreenSeconds: number
  /** Guests see an End button during their session (nothing prints when they use it). */
  guestCanEnd: boolean
  /** Only print when the guest taps Print on their last photo; walk-aways don't print. */
  confirmPrint: boolean
  /** Print package: stop printing after this many prints for the event (0 = no limit); then digital only. */
  printLimit: number
  /** The done screen offers "Email me my photos" (needs QR downloads on and the booth signed in). */
  emailPhotos: boolean
  /** Wording for an optional, unticked marketing box, e.g. "Keep me updated about offers from Acme". Empty = no box. */
  consentText: string
  /** Guests can browse this event's photos and GIFs from the welcome screen. */
  showGallery: boolean
  /** Camera exposure for this venue; applied whenever the camera connects. */
  exposure?: ExposureSettings
  /** Filter applied to every photo (print, screen and download). Originals are always kept untouched. */
  look: Look
  /** Glam only: 0 = off … 100 = strong. */
  skinSmoothing: number
  /** With a filter: also save the photo in colour, so guests can have both. */
  colourCopy: boolean
  /** After the photos, record a short back-and-forth clip from the live view. */
  boomerang: boolean
  /**
   * Replace what's behind the guests with one of `backgrounds` (e.g. a client's branded artwork):
   * a green/blue screen backdrop, or 'ai' to cut people out with no backdrop at all.
   */
  backdrop: Backdrop
  backgrounds: BackgroundRef[]
  /** Photo booth (stills), video guestbook (webcam message) or 360 booth (GoPro on a spinner). */
  mode: BoothMode
  /** Video guestbook: longest recording, in seconds. */
  videoSeconds: number
  /** Video guestbook: shown before recording, e.g. "Leave a message for Priya & Tom". */
  videoPrompt: string
  /** 360 booth: how long the camera records each spin, and at what frame rate (slow motion needs 120+). */
  spinSeconds: number
  spinFps: 120 | 240
  /** 360 booth: imported overlay frame (PNG with transparency) and music, by id. */
  overlayId?: string
  musicId?: string
  /** The event's folder on disk, fixed at its first session (see main/eventFolders). */
  folder?: string
  createdAt: string
}

/** An imported background image (stored by the app; `id` names the file). */
export interface BackgroundRef {
  id: string
  name: string
}

export type BoothMode = 'photo' | 'video' | '360'

export type Backdrop = 'none' | 'green' | 'blue' | 'ai'

export type Look = 'colour' | 'glam' | 'bw' | 'warm' | 'vintage' | 'popart' | 'stainedglass'

export interface EventStats {
  /** Completed guest sessions. */
  sessions: number
  /** Sessions ended before printing (End button, pedal hold, remote, or nobody tapped Print). */
  ended: number
  /** sent counts sheets (copies); pending and failed count jobs. Failed includes "check printer". */
  prints: { sent: number; pending: number; failed: number; lastError?: string }
  uploads: { done: number; pending: number; failed: number; lastError?: string }
  /** Camera photos taken in completed sessions. */
  photos: number
  /** Sessions that made an animated GIF or boomerang. */
  gifs: number
  /** Guests who asked for their photos by email: sent, or still waiting for internet. */
  emails: { sent: number; waiting: number }
  /** Completed sessions per hour (local time, start of hour in ms), first to last, quiet hours included. Last 48 hours at most. */
  hours: { at: number; sessions: number }[]
}

/** Fields added after the first release; optional when saving so older callers keep working. */
type NewerEventFields = 'shotIntervalSeconds' | 'photoReviewSeconds' | 'doneScreenSeconds' | 'guestCanEnd' | 'confirmPrint' | 'printLimit' | 'emailPhotos' | 'consentText' | 'showGallery' | 'look' | 'skinSmoothing' | 'colourCopy' | 'boomerang' | 'backdrop' | 'backgrounds' | 'folder' | 'mode' | 'videoSeconds' | 'videoPrompt' | 'spinSeconds' | 'spinFps' | 'overlayId' | 'musicId'
export type EventInput = Omit<BoothEvent, 'id' | 'createdAt' | NewerEventFields> & Partial<Pick<BoothEvent, NewerEventFields>> & { id?: string }

export type ExposureKey = 'iso' | 'aperture' | 'shutter' | 'whiteBalance'

/** Human labels as the camera shows them: iso "400", aperture "5.6", shutter "1/125", whiteBalance "Flash". */
export type ExposureSettings = Partial<Record<ExposureKey, string>>

export interface ExposureState {
  /** Mode dial position, e.g. "M", "Av", "Auto". */
  mode: string
  /** Only in M can the app set ISO, aperture and shutter together. */
  manual: boolean
  current: ExposureSettings
  /** Values the camera accepts right now; empty means "not adjustable in this mode". */
  options: Record<ExposureKey, string[]>
}

export interface TestShot {
  path: string
  /** Large JPEG data URL for checking focus and exposure. */
  preview: string
  settings: ExposureSettings
  /** 64 luminance bins, fractions summing to 1. */
  histogram: number[]
  /** Mean luminance 0–255. */
  brightness: number
  verdict: 'dark' | 'good' | 'bright'
  takenAt: string
}

export type SessionStatus = 'capturing' | 'composed' | 'complete' | 'abandoned' | 'ended'

export interface SessionRecord {
  id: string
  eventId: string
  status: SessionStatus
  photoPaths: string[]
  compositePath?: string
  printPath?: string
  gifPath?: string
  galleryUrl?: string
  /** File name stem in the event folder, e.g. "20.14.05" (absent for sessions saved before event folders). */
  stamp?: string
  createdAt: string
}

export type PrintJobStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'needs_check' | 'cancelled'

export interface PrintJob {
  id: string
  sessionId: string
  filePath: string
  format: PrintFormat
  copies: number
  status: PrintJobStatus
  attempts: number
  lastError?: string
  createdAt: string
  updatedAt: string
}

export type UploadStatus = 'pending' | 'uploading' | 'done' | 'failed'

export interface UploadJob {
  id: string
  sessionId: string
  filePath: string
  status: UploadStatus
  attempts: number
  nextAttemptAt: string
  url?: string
  lastError?: string
}

export type DeviceState = 'disconnected' | 'connecting' | 'ready' | 'busy' | 'error'

export interface CameraStatus {
  driver: 'mock' | 'canon-edsdk' | 'nikon'
  state: DeviceState
  model?: string
  message?: string
  liveViewSupported: boolean
}

export interface PrinterStatus {
  driver: 'mock' | 'windows-driver'
  state: DeviceState
  printerName?: string
  message?: string
  queueLength: number
}

/** A recorded video guestbook message, ready to watch and share. */
export interface VideoResult {
  session: SessionRecord
  poster: string
  /** 360 booth: the finished edit, for playback on the booth screen. */
  video?: ArrayBuffer
  galleryUrl?: string
  qrDataUrl?: string
}

export interface DeviceSettings {
  /** 'auto' = whichever Canon or Nikon is plugged in (Windows); mock camera elsewhere. */
  cameraDriver: 'auto' | 'mock' | 'canon-edsdk' | 'nikon'
  /** 'auto' = Windows driver on Windows, mock printer elsewhere. */
  printerDriver: 'auto' | 'mock' | 'windows-driver'
  /** Windows printer queue whose default preferences are 4x6 (no cut). Empty = detect the DNP printer. */
  printerName4x6: string
  /**
   * A second Windows queue for the same DNP printer whose default preferences are
   * 4x6 with the "2 inch cut" option. Chromium printing can't pick DNP cut modes itself,
   * so each format gets its own queue. Empty = detect it (falls back to the 4x6 queue, uncut).
   */
  printerName2x6: string
  /**
   * While the booth screen shows: full screen over the taskbar, close/quit shortcuts ignored.
   * Leaving it goes through the operator menu (and its PIN). Installed app only.
   */
  kioskLock: boolean
  /** Foot pedal / clicker key that starts a session: 'auto' (common pedal keys), a learned KeyboardEvent.code, or 'off'. */
  pedalKey: string
  /** Video guestbook: webcam and microphone (browser device ids; empty = system default). */
  videoInputId: string
  audioInputId: string
  /** The operator's own camera settings ("My settings"), e.g. for their flash at a regular venue. */
  cameraPresets: SavedPreset[]
  /** Email the account (so it reaches the operator's phone) about low paper, print failures and a lost camera. */
  phoneAlerts: boolean
}

export interface SavedPreset {
  id: string
  name: string
  settings: ExposureSettings
}

/** Which printer queues the app will actually use, for the Devices screen. */
export interface PrinterDetection {
  installed: string[]
  queue4x6?: string
  queue2x6?: string
  stripsUncut: boolean
}

export interface CaptureResult {
  path: string
  /** Small preview as data URL for the review screen. */
  preview: string
}

export interface FinishResult {
  session: SessionRecord
  printPreview: string
  /** The same design in colour, when the event's look is a filter and colourCopy is on. */
  colourPreview?: string
  /** The session's boomerang (animated GIF data URL), when the event records one. */
  boomerang?: string
  /** Guest page for this session; may be live before the upload finishes. */
  galleryUrl?: string
  qrDataUrl?: string
  printJobId?: string
  /** The event's print package is used up, so this session wasn't printed. */
  printLimitReached?: boolean
}

/** Licence status of this booth (see src/main/licence). */
/** licensed: paid. trial: free trial running (watermark). locked: no session can start. dev: developer build. */
export type AccountMode = 'licensed' | 'trial' | 'locked' | 'dev'

export interface AccountState {
  mode: AccountMode
  /** Shown to the operator: why the booth is in trial mode, or when it next needs to be online. */
  message: string
  email?: string
  plan?: 'monthly' | 'yearly' | null
  /** When the booth must next be online to stay licensed. */
  offlineUntil?: number
  /** When this computer's free trial ends (or ended). */
  trialEndsAt?: number
  /** Where the website will email before the trial ends (the operator asked for it). */
  reminderEmail?: string
  /** Why a locked booth is locked. */
  lock?: 'trial_ended' | 'needs_internet' | 'clock'
  signedIn: boolean
  /** Sign-in is possible (this build knows the website and its public key). */
  canSignIn: boolean
}

/** Media left on the printer's roll, counted from sheets sent since the operator loaded it. */
export interface PaperState {
  capacity: number
  used: number
  remaining: number
  loadedAt: string
}

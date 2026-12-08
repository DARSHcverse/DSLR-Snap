import type { UpdateStatus } from './updates'
import type {
  AccountState,
  Backdrop,
  BackgroundRef,
  BoothEvent,
  CameraStatus,
  CaptureResult,
  DeviceSettings,
  SavedPreset,
  EventInput,
  EventStats,
  ExposureKey,
  ExposureSettings,
  ExposureState,
  FinishResult,
  Look,
  PaperState,
  PrintJob,
  PrinterDetection,
  PrinterStatus,
  SessionRecord,
  Template,
  TemplateImportDraft,
  TemplateImportOptions,
  TestShot,
  VideoResult
} from './types'

/** What the event editor previews: filter, and green-screen background. */
export interface PreviewLook {
  look: Look
  skinSmoothing: number
  backdrop?: Backdrop
  backgroundId?: string
}

export interface RemoteInfo {
  enabled: boolean
  url?: string
  qr?: string
  problem?: string
}

/** The guests' sharing station: a tablet link (url + QR) and how many screens this computer has. */
export interface StationInfo extends RemoteInfo {
  screens: number
}

export interface DeviceSnapshot {
  camera: CameraStatus
  printer: PrinterStatus
  uploads: { enabled: boolean; pending: number; failed: number; done: number }
  /** null until the operator records a roll. */
  paper: PaperState | null
  /** 360 booth camera (found automatically on USB). */
  gopro: { state: 'disconnected' | 'connecting' | 'ready' | 'recording' | 'error'; address?: string; message?: string }
}

/** Everything the renderer may ask the main process to do. Exposed as window.booth by the preload. */
export interface BoothApi {
  // booth flow
  getActiveEvent(): Promise<{ event: BoothEvent; template: Template } | null>
  startSession(): Promise<{ sessionId: string; event: BoothEvent }>
  /** Stopped before printing: photos so far are kept, nothing prints or uploads. */
  endSession(sessionId: string): Promise<void>
  /** Prints made or queued for the event: what its print package has used. */
  eventPrintCount(eventId: string): Promise<number>
  /** The done screen's "Email me my photos": queued, and sent through the website when online. */
  emailPhotos(sessionId: string, email: string, marketing: boolean): Promise<void>
  /** Saves the event's guest emails as CSV; null when there are none or the operator cancels. */
  exportGuestEmails(eventId: string): Promise<{ count: number; path: string } | null>
  guestEmailCount(eventId: string): Promise<number>
  capture(sessionId: string): Promise<CaptureResult>
  /** 360 booth: the GoPro records a spin, then the edit is made and shared. */
  record360(sessionId: string): Promise<VideoResult>
  /** 360 overlay frame or music: file dialog, copied into the app; null if cancelled. */
  importAsset(kind: 'overlay' | 'music'): Promise<{ id: string; name: string } | null>
  overlayPreview(id: string): Promise<string>
  /** Video guestbook: the browser recording (WebM) → MP4 + poster in the event folder, shared by QR. */
  finishVideo(sessionId: string, recording: ArrayBuffer): Promise<VideoResult>
  /** ~1.5 s from the live view, saved as the session's boomerang. false = skipped (no live view). */
  recordBoomerang(sessionId: string): Promise<boolean>
  /** backgroundId: the guest's pick on a green-screen event (default: the event's first background). */
  finish(sessionId: string, photoPaths: string[], requestKey: string, opts?: { backgroundId?: string }): Promise<FinishResult>
  reprint(sessionId: string, requestKey: string, copies: number): Promise<string>
  liveViewStart(): Promise<boolean>
  /** aiBackgroundId: return the frame already cut out over that background (AI backgrounds), mirrored. */
  liveViewFrame(opts?: { aiBackgroundId?: string }): Promise<string | null>
  /** The AI cut-out model is installed. */
  aiAvailable(): Promise<boolean>
  liveViewStop(): Promise<void>
  /** Guest gallery: finished sessions of the active event (empty if the event hides the gallery). */
  galleryList(): Promise<{ id: string; createdAt: string; thumb: string; hasGif: boolean }[]>
  galleryItem(sessionId: string): Promise<{ image: string; gif?: string; colour?: string; boomerang?: string }>

  // admin
  listEvents(): Promise<BoothEvent[]>
  duplicateEvent(id: string): Promise<BoothEvent>
  eventStats(id: string): Promise<EventStats>
  /** Asks for a folder (e.g. a USB stick), copies the event's photos there and opens it. null if cancelled. */
  exportEventPhotos(eventId: string, originals: boolean): Promise<{ folder: string; prints: number; originals: number; missing: number } | null>
  hasPin(): Promise<boolean>
  verifyPin(pin: string): Promise<{ ok: boolean; lockedForSeconds?: number }>
  /** Set, change or remove (next = null) the operator PIN; needs the current PIN once one exists. */
  setPin(current: string | null, next: string | null): Promise<void>
  saveEvent(e: EventInput): Promise<BoothEvent>
  deleteEvent(id: string): Promise<void>
  setActiveEvent(id: string): Promise<void>
  listTemplates(): Promise<Template[]>
  /** look: preview the event's filter on the sample photos. */
  previewTemplate(templateId: string, eventName: string, look?: PreviewLook): Promise<string>
  /** Copies the client's background images into the app (file dialog when no paths). */
  importBackgrounds(paths?: string[]): Promise<BackgroundRef[]>
  backgroundImage(id: string, width?: number): Promise<string>
  chooseTemplateFile(): Promise<string | null>
  prepareTemplateImport(filePath: string, opts?: TemplateImportOptions): Promise<TemplateImportDraft>
  getTemplateArtwork(templateId: string): Promise<string | null>
  /** A built-in is saved as the operator's copy; `asCopy` leaves the original unchanged. */
  saveTemplate(t: Template, opts?: { asCopy?: boolean }): Promise<Template>
  /** Names of the events that print with this template. */
  templateUsers(id: string): Promise<string[]>
  deleteTemplate(id: string): Promise<void>
  discardTemplateDraft(id: string): Promise<void>
  previewTemplateDraft(t: Template, eventName: string): Promise<string>
  testPrintTemplate(t: Template): Promise<string>
  /** Local path of a file dropped onto the window (Electron no longer exposes File.path). */
  pathForFile(file: File): string
  listSessions(eventId: string): Promise<SessionRecord[]>
  openEventFolder(eventId?: string): Promise<void>
  /** The photos folder every event folder goes in; `chosen` is false until the operator confirms it once. */
  photosFolder(): Promise<{ path: string; chosen: boolean }>
  setPhotosFolder(pick: boolean): Promise<{ path: string; chosen: boolean }>

  getDeviceSettings(): Promise<DeviceSettings>
  /** Everything except the camera presets, which keep their stored value (use saveCameraPresets). */
  saveDeviceSettings(s: DeviceSettings): Promise<void>
  saveCameraPresets(list: SavedPreset[]): Promise<void>
  detectPrinters(): Promise<PrinterDetection>
  /** Windows' Printing Preferences for the printer `format` uses (2-inch cut); resolves when closed. */
  openPrinterPreferences(format: '4x6' | '2x6'): Promise<{ printer: string; cut: 'on' | 'off'; sharedQueue: boolean }>
  /** Adds a "(2x6 cut)" printer entry with the cut on; "manual" means its preferences were opened for the operator. */
  setupStripCutting(): Promise<{ status: 'done'; printer: string; fourBySixUncut: boolean } | { status: 'manual'; printer: string }>
  reconnectCamera(): Promise<void>
  getDevices(): Promise<DeviceSnapshot>
  onDevices(cb: (d: DeviceSnapshot) => void): () => void

  /** Shutter speeds faster than flash sync are never included. */
  getExposure(): Promise<ExposureState>
  /** Applies to the camera immediately and is remembered on `eventId` (default: the active event). */
  setExposure(key: ExposureKey, value: string, eventId?: string): Promise<ExposureState>
  /** Several settings at once (presets); each snapped to the nearest value the camera allows. */
  applyExposure(settings: ExposureSettings, eventId?: string): Promise<{ state: ExposureState; skipped: ExposureKey[] }>
  testShot(): Promise<TestShot>
  /** Exposure changed on the camera itself (dial, zoom) or was re-applied after a reconnect. */
  onExposure(cb: () => void): () => void

  listPrintJobs(): Promise<PrintJob[]>
  retryPrintJob(id: string): Promise<boolean>
  cancelPrintJob(id: string): Promise<boolean>
  markPrintJobPrinted(id: string): Promise<boolean>
  onPrintJobs(cb: () => void): () => void

  /** Licence: signing in opens the website in the browser, which hands back to the app. */
  accountState(): Promise<AccountState>
  /** App updates: status plus why "Restart to update" must wait right now (null = safe). */
  updateState(): Promise<{ status: UpdateStatus; blocker: string | null }>
  updateCheck(): Promise<void>
  /** Restarts into the downloaded update; rejects with the reason if it isn't safe yet. */
  updateInstall(): Promise<void>
  onUpdate(cb: (s: UpdateStatus) => void): () => void
  accountSignIn(): Promise<void>
  /** Upgrade button: 'sign_in' = waiting for the browser to hand back a code; 'browser' = plans page opened. */
  accountUpgrade(): Promise<'sign_in' | 'browser'>
  /** Email me before my trial ends; '' stops it. */
  accountTrialReminder(email: string): Promise<AccountState>
  /** The code shown on the website, when the browser couldn't open the app by itself. */
  accountRedeemCode(code: string): Promise<AccountState>
  accountRefresh(): Promise<AccountState>
  accountSignOut(): Promise<AccountState>
  /** The setup saved to the account for copying to other computers; null when there's none. */
  setupInfo(): Promise<{ savedFrom: string; savedAt: string; templates: number; hasPin: boolean } | null>
  setupSave(includePin: boolean): Promise<{ savedFrom: string; savedAt: string; templates: number; hasPin: boolean }>
  setupCopy(what: { templates: boolean; prefs: boolean; pin: boolean }): Promise<{ templates: number; skipped: string[]; prefs: boolean; pin: boolean }>
  /** Opens dslrsnap.com: the account page, pricing, or the support chat. */
  openAccountWebsite(page: 'account' | 'pricing' | 'support'): Promise<void>
  onAccount(cb: (s: AccountState) => void): () => void
  /** Sign-in finished in the browser but the website refused it (e.g. both computers already in use). */
  onAccountError(cb: (message: string) => void): () => void

  testPrint(format: '4x6' | '2x6'): Promise<string>
  /** The operator loaded a new roll with room for `capacity` prints. */
  newPaperRoll(capacity: number): Promise<PaperState>
  /** Shareable page with every photo of the event, for the host (link + QR image). */
  eventGalleryLink(eventId: string): Promise<{ url: string; qr: string }>
  /** Free bytes on the drive that holds the photos. */
  diskFree(): Promise<number>
  /** Phone remote on the local network: link + QR while on. */
  remoteInfo(): Promise<RemoteInfo>
  remoteSetEnabled(on: boolean): Promise<RemoteInfo>
  /** Replaces the secret link; phones holding the old one lose access. */
  remoteNewLink(): Promise<RemoteInfo>
  stationInfo(): Promise<StationInfo>
  stationSetEnabled(on: boolean): Promise<StationInfo>
  /** A new link: tablets using the old one stop working. */
  stationNewLink(): Promise<StationInfo>
  /** Opens the station full screen on the second display; rejects with the reason if there isn't one. */
  stationOpenScreen(): Promise<void>
  /** Pause / resume the guest screen (also from the phone remote). */
  setPaused(paused: boolean): Promise<void>
  onPaused(cb: (paused: boolean) => void): () => void
  /** Start pressed on the phone remote. */
  onRemoteStart(cb: () => void): () => void
  /** The phone remote's End session button. */
  onRemoteEnd(cb: () => void): () => void
  /** Booth screen shown/hidden: applies the kiosk lock if it's on. */
  setBoothShowing(showing: boolean): Promise<void>
  appInfo(): Promise<{ version: string; dataDir: string; logFile: string }>
  quit(): Promise<void>
}

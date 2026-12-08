import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { BoothApi, DeviceSnapshot } from '../shared/api'
import type { AccountState } from '../shared/types'
import type { UpdateStatus } from '../shared/updates'

const invoke = (channel: string) => (...args: unknown[]) => ipcRenderer.invoke(channel, ...args)

const methods = [
  'getActiveEvent', 'startSession', 'capture', 'endSession', 'eventPrintCount', 'emailPhotos', 'exportGuestEmails', 'guestEmailCount', 'recordBoomerang', 'finishVideo', 'record360', 'importAsset', 'overlayPreview', 'finish', 'reprint', 'liveViewStart', 'liveViewFrame', 'aiAvailable', 'liveViewStop', 'galleryList', 'galleryItem',
  'listEvents', 'saveEvent', 'deleteEvent', 'setActiveEvent', 'listTemplates', 'previewTemplate', 'importBackgrounds', 'backgroundImage', 'listSessions', 'openEventFolder', 'photosFolder', 'setPhotosFolder',
  'chooseTemplateFile', 'prepareTemplateImport', 'getTemplateArtwork', 'saveTemplate', 'templateUsers', 'deleteTemplate', 'discardTemplateDraft',
  'previewTemplateDraft', 'testPrintTemplate',
  'getDeviceSettings', 'saveDeviceSettings', 'saveCameraPresets', 'detectPrinters', 'openPrinterPreferences', 'setupStripCutting', 'reconnectCamera', 'getDevices',
  'getExposure', 'setExposure', 'applyExposure', 'testShot',
  'duplicateEvent', 'eventStats', 'exportEventPhotos', 'hasPin', 'verifyPin', 'setPin',
  'listPrintJobs', 'retryPrintJob', 'cancelPrintJob', 'markPrintJobPrinted', 'testPrint', 'newPaperRoll', 'eventGalleryLink', 'diskFree', 'remoteInfo', 'remoteSetEnabled', 'remoteNewLink', 'stationInfo', 'stationSetEnabled', 'stationNewLink', 'stationOpenScreen', 'setPaused', 'setBoothShowing', 'appInfo', 'quit',
  'accountState', 'accountSignIn', 'accountUpgrade', 'accountTrialReminder', 'accountRedeemCode', 'accountRefresh', 'accountSignOut', 'openAccountWebsite', 'setupInfo', 'setupSave', 'setupCopy',
  'updateState', 'updateCheck', 'updateInstall'
] as const

const api = Object.fromEntries(methods.map((m) => [m, invoke(`booth:${m}`)])) as unknown as BoothApi

api.pathForFile = (file: File) => webUtils.getPathForFile(file)
api.onDevices = (cb: (d: DeviceSnapshot) => void) => {
  const listener = (_: unknown, d: DeviceSnapshot) => cb(d)
  ipcRenderer.on('booth:devices', listener)
  return () => ipcRenderer.removeListener('booth:devices', listener)
}
api.onExposure =(cb: () => void) => {
  const listener = () => cb()
  ipcRenderer.on('booth:exposure', listener)
  return () => ipcRenderer.removeListener('booth:exposure', listener)
}
api.onPrintJobs = (cb: () => void) => {
  const listener = () => cb()
  ipcRenderer.on('booth:printJobs', listener)
  return () => ipcRenderer.removeListener('booth:printJobs', listener)
}

api.onUpdate = (cb: (s: UpdateStatus) => void) => {
  const listener = (_: unknown, s: UpdateStatus) => cb(s)
  ipcRenderer.on('booth:update', listener)
  return () => ipcRenderer.removeListener('booth:update', listener)
}
api.onAccount = (cb: (s: AccountState) => void) => {
  const listener = (_: unknown, s: AccountState) => cb(s)
  ipcRenderer.on('booth:account', listener)
  return () => ipcRenderer.removeListener('booth:account', listener)
}

api.onAccountError = (cb: (message: string) => void) => {
  const listener = (_: unknown, m: string) => cb(m)
  ipcRenderer.on('booth:accountError', listener)
  return () => ipcRenderer.removeListener('booth:accountError', listener)
}

api.onPaused = (cb: (paused: boolean) => void) => {
  const listener = (_: unknown, p: boolean) => cb(p)
  ipcRenderer.on('booth:paused', listener)
  return () => ipcRenderer.removeListener('booth:paused', listener)
}

api.onRemoteStart = (cb: () => void) => {
  const listener = () => cb()
  ipcRenderer.on('booth:remoteStart', listener)
  return () => ipcRenderer.removeListener('booth:remoteStart', listener)
}

api.onRemoteEnd = (cb: () => void) => {
  const listener = () => cb()
  ipcRenderer.on('booth:remoteEnd', listener)
  return () => ipcRenderer.removeListener('booth:remoteEnd', listener)
}

contextBridge.exposeInMainWorld('booth', api)

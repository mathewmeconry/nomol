import type { RunUp } from '@nomol/core/detection/session';
import type { Zone } from '@nomol/core/detection/zone';
import {
  SETTINGS_KEYS,
  formatSoundOn,
  formatWide,
  parseRunUp,
  parseSoundOn,
  parseWide,
  parseZones,
} from '@nomol/core/settings';
import Storage from 'expo-sqlite/kv-store';

// Synchronous like the web app's local storage, so settings are there on the first render.
// Everything here belongs to this device and where it's mounted.

export function loadZones(): Zone[] {
  return parseZones(Storage.getItemSync(SETTINGS_KEYS.zone));
}

export function saveZones(zones: Zone[]) {
  Storage.setItemSync(SETTINGS_KEYS.zone, JSON.stringify(zones));
}

export function loadRunUp(): RunUp | null {
  return parseRunUp(Storage.getItemSync(SETTINGS_KEYS.runUp));
}

export function saveRunUp(runUp: RunUp | null) {
  if (runUp) Storage.setItemSync(SETTINGS_KEYS.runUp, runUp);
  else Storage.removeItemSync(SETTINGS_KEYS.runUp);
}

export function loadCameraId(): string | null {
  return Storage.getItemSync(SETTINGS_KEYS.camera);
}

export function saveCameraId(id: string) {
  Storage.setItemSync(SETTINGS_KEYS.camera, id);
}

export function loadWide(): boolean {
  return parseWide(Storage.getItemSync(SETTINGS_KEYS.zoom));
}

export function saveWide(wide: boolean) {
  Storage.setItemSync(SETTINGS_KEYS.zoom, formatWide(wide));
}

/** Following blobs instead of skeletons (`BlobTracker`): an experiment, off unless switched on. */
export function loadBlobs(): boolean {
  return Storage.getItemSync(SETTINGS_KEYS.blobs) === 'on';
}

export function saveBlobs(on: boolean) {
  Storage.setItemSync(SETTINGS_KEYS.blobs, on ? 'on' : 'off');
}

/** Everything the camera sees as 5-minute videos, footage for testing: off unless switched on. */
export function loadTestVideos(): boolean {
  return Storage.getItemSync(SETTINGS_KEYS.testVideos) === 'on';
}

export function saveTestVideos(on: boolean) {
  Storage.setItemSync(SETTINGS_KEYS.testVideos, on ? 'on' : 'off');
}

export function loadSoundOn(): boolean {
  return parseSoundOn(Storage.getItemSync(SETTINGS_KEYS.sound));
}

export function saveSoundOn(on: boolean) {
  Storage.setItemSync(SETTINGS_KEYS.sound, formatSoundOn(on));
}

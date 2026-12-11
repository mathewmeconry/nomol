import { NitroModules } from 'react-native-nitro-modules';
import type { BlobTracker } from './specs/BlobTracker.nitro';
import type { ClipRecorder } from './specs/ClipRecorder.nitro';
import type { FileShare } from './specs/FileShare.nitro';
import type { PoseLandmarker } from './specs/PoseLandmarker.nitro';
import type { StartSound } from './specs/StartSound.nitro';

export type { Blobs, BlobTracker } from './specs/BlobTracker.nitro';
export type { ClipRecorder } from './specs/ClipRecorder.nitro';
export type { Detection, Model } from './specs/PoseLandmarker.nitro';

export function createPoseLandmarker(): PoseLandmarker {
  return NitroModules.createHybridObject<PoseLandmarker>('PoseLandmarker');
}

export function createBlobTracker(): BlobTracker {
  return NitroModules.createHybridObject<BlobTracker>('BlobTracker');
}

export function createStartSound(): StartSound {
  return NitroModules.createHybridObject<StartSound>('StartSound');
}

export function createClipRecorder(): ClipRecorder {
  return NitroModules.createHybridObject<ClipRecorder>('ClipRecorder');
}

export function createFileShare(): FileShare {
  return NitroModules.createHybridObject<FileShare>('FileShare');
}

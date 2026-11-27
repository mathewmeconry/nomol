import { NitroModules } from 'react-native-nitro-modules';
import type { ClipRecorder } from './specs/ClipRecorder.nitro';
import type { FileShare } from './specs/FileShare.nitro';
import type { PoseLandmarker } from './specs/PoseLandmarker.nitro';
import type { SkeletonLandmarker } from './specs/SkeletonLandmarker.nitro';
import type { StartSound } from './specs/StartSound.nitro';

export type { ClipRecorder } from './specs/ClipRecorder.nitro';
export type { Detection, Model } from './specs/PoseLandmarker.nitro';
export type {
  SkeletonLandmarker,
  SkeletonModel,
  VideoFrames,
} from './specs/SkeletonLandmarker.nitro';

export function createPoseLandmarker(): PoseLandmarker {
  return NitroModules.createHybridObject<PoseLandmarker>('PoseLandmarker');
}

export function createSkeletonLandmarker(): SkeletonLandmarker {
  return NitroModules.createHybridObject<SkeletonLandmarker>('SkeletonLandmarker');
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

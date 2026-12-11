import type { Pose } from '@nomol/core/detection/pose';
import type { Zone } from '@nomol/core/detection/zone';
import {
  routineRange,
  type Clip,
  type ClipFrame,
  type RecordedWith,
} from '@nomol/core/recording/clip';
import { PREROLL_MAX_MS, tracePreroll, type Seen } from '@nomol/core/recording/preroll';
import type { Recording } from '~/lib/recording/recorder.client';
import { captureThumbnail } from '~/lib/recording/thumbnail.client';

/**
 * The clip's thumbnail should come from the middle of the routine, whose timing isn't known
 * in advance, so candidate stills are grabbed this often and one is picked at the end.
 */
const STILL_EVERY_MS = 500;

/** Everything gathered while recording. Times in `frames` and `stills` are video times. */
export type ActiveRecording = {
  recording: Recording;
  /** The video's time 0, in camera capture time. */
  startedAt: number;
  startedDate: Date;
  frames: ClipFrame[];
  stills: { time: number; url: string }[];
  zone: Zone;
  aspectRatio: number;
  recordedWith: RecordedWith;
};

let thumbnailCanvas: HTMLCanvasElement | null = null;

export function beginRecording(
  recording: Recording,
  startedAt: number,
  zone: Zone,
  aspectRatio: number,
  start: Omit<RecordedWith, 'appVersion'>,
): ActiveRecording {
  return {
    recording,
    startedAt,
    startedDate: new Date(),
    frames: [],
    stills: [],
    zone,
    aspectRatio,
    recordedWith: { appVersion: __APP_VERSION__, ...start },
  };
}

/** The tracked person's pose. */
export function recordPose(active: ActiveRecording, time: number, pose: Pose) {
  active.frames.push({ time: time - active.startedAt, pose });
}

export function recordStill(active: ActiveRecording, frame: VideoFrame, time: number) {
  const last = active.stills.at(-1);
  if (last && time - active.startedAt - last.time < STILL_EVERY_MS) return;
  thumbnailCanvas ??= document.createElement('canvas');
  active.stills.push({
    time: time - active.startedAt,
    url: captureThumbnail(frame, thumbnailCanvas),
  });
}

/** While waiting for an automatic start: keeps the detections of the last `PREROLL_MAX_MS`. */
export function rememberFrame(seen: Seen[], time: number, poses: Pose[]): Seen[] {
  return [...seen.filter((frame) => time - frame.time <= PREROLL_MAX_MS), { time, poses }];
}

/** Adds the gymnast's poses from the pre-roll, before the trigger. */
export function addPreroll(
  active: ActiveRecording,
  seen: Seen[],
  pose: Pose,
  poses: Pose[],
  time: number,
) {
  const { startReason, runUp } = active.recordedWith;
  const traced = tracePreroll(
    seen,
    active.startedAt,
    pose,
    poses,
    time,
    active.aspectRatio,
    startReason === 'runUp' ? runUp : null,
  );
  for (const frame of traced) {
    active.frames.push({ time: frame.time - active.startedAt, pose: frame.pose });
  }
}

/** The finished clip, with its thumbnail from the middle of the routine. */
export function toClip(active: ActiveRecording, video: Blob, time: number): Clip {
  const durationMs = time - active.startedAt;
  const routine = routineRange({ ...active, durationMs });
  const middle = (routine.startMs + routine.endMs) / 2;
  const still = active.stills.reduce<(typeof active.stills)[number] | null>(
    (best, candidate) =>
      !best || Math.abs(candidate.time - middle) < Math.abs(best.time - middle) ? candidate : best,
    null,
  );
  return {
    id: crypto.randomUUID(),
    url: URL.createObjectURL(video),
    startedAt: active.startedDate,
    durationMs,
    frames: active.frames,
    thumbnail: still?.url ?? null,
    zone: active.zone,
    aspectRatio: active.aspectRatio,
    recordedWith: active.recordedWith,
  };
}

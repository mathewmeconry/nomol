import { scalePose, type Pose } from '../detection/pose';
import type { RunUp, SessionEvent } from '../detection/session';
import { isOnFloor, scaleZone, type Zone } from '../detection/zone';

/** Body points of the recorded person at a time (ms since the recording started). */
export type ClipFrame = { time: number; pose: Pose };

export type Clip = {
  id: string;
  url: string;
  /** Wall-clock time the recording started. */
  startedAt: Date;
  /** Measured by us: MediaRecorder WebM files often report an unknown duration. */
  durationMs: number;
  /** MediaPipe's live tracking of the gymnast: drives start, stop and trimming. */
  frames: ClipFrame[];
  /** Still from the middle of the routine, as a data URL, for the clip list. */
  thumbnail: string | null;
  /** Start zone and camera aspect ratio at recording time, so exports can be replayed. */
  zone: Zone;
  aspectRatio: number;
  /** How it was recorded, for analyzing exports. Missing in clips stored before it existed. */
  recordedWith?: RecordedWith;
};

export type RecordedWith = {
  /** Commit the app was built from. */
  appVersion: string;
  startReason: Extract<SessionEvent, { type: 'start' }>['reason'];
  /** Automatic start setting, null when off. */
  runUp: RunUp | null;
  /** How the gymnast was followed: by their pose, or as a blob (Android experiment). */
  tracking?: 'poses' | 'blobs';
};

/** Shown before the first element, e.g. the run-up. */
const ROUTINE_LEAD_MS = 1500;
/** Shown after the last element: the landing and standing up. */
const ROUTINE_TAIL_MS = 2000;

/**
 * The part of a clip worth replaying: from shortly before the first element to shortly after the
 * last one, an element being any moment not standing on both feet. Cuts the wait before the
 * routine and the idle time or walking away after it; breaks in between stay. The whole clip if
 * no element was recognized (e.g. the floor line is drawn too low).
 */
export function routineRange(clip: Pick<Clip, 'frames' | 'zone' | 'aspectRatio' | 'durationMs'>): {
  startMs: number;
  endMs: number;
} {
  const zone = scaleZone(clip.zone, clip.aspectRatio);
  const elements = clip.frames.filter(
    (frame) => !isOnFloor(scalePose(frame.pose, clip.aspectRatio), zone),
  );
  const first = elements[0];
  const last = elements[elements.length - 1];
  if (!first || !last) return { startMs: 0, endMs: clip.durationMs };
  return {
    startMs: Math.max(0, first.time - ROUTINE_LEAD_MS),
    endMs: Math.min(clip.durationMs, last.time + ROUTINE_TAIL_MS),
  };
}

/** Fallback when a clip has too few frames to measure the camera's frame rate. */
const DEFAULT_FRAME_MS = 1000 / 30;

/**
 * Duration of one camera frame, measured from the detection frames of the clip. Uses the median
 * gap: frames where the gymnast wasn't detected leave longer gaps that would skew an average.
 */
export function frameDuration(clip: Clip): number {
  const { frames } = clip;
  if (frames.length < 2) return DEFAULT_FRAME_MS;
  const gaps = frames
    .slice(1)
    .map((frame, i) => frame.time - frames[i].time)
    .sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

import type { Pose } from '../detection/pose';
import { traceBack, type RunUp } from '../detection/session';

/**
 * An automatic start's clip begins up to this long before the trigger; detections older than
 * that aren't needed.
 */
export const PREROLL_MAX_MS = 3000;

/** A detection kept while waiting for an automatic start. */
export type Seen = { time: number; poses: Pose[] };

/**
 * The gymnast's poses before the trigger, from `videoStart` on, traced back from `pose` (see
 * `traceBack`).
 */
export function tracePreroll(
  seen: Seen[],
  videoStart: number,
  pose: Pose,
  poses: Pose[],
  time: number,
  aspectRatio: number,
  runUp: RunUp | null,
): { time: number; pose: Pose }[] {
  const inVideo = seen.filter((frame) => frame.time >= videoStart);
  return traceBack(inVideo, pose, poses, time, aspectRatio, runUp);
}

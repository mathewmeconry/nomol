import { unmirrorPose } from '@nomol/core/detection/camera-frame';
import type { Pose } from '@nomol/core/detection/pose';
import type { Zone } from '@nomol/core/detection/zone';
import {
  routineRange,
  type Clip,
  type ClipFrame,
  type RecordedWith,
} from '@nomol/core/recording/clip';
import { PREROLL_MAX_MS, tracePreroll, type Seen } from '@nomol/core/recording/preroll';
import type { ClipRecorder } from '@nomol/native-modules';
import { APP_VERSION } from './app-version';
import { filePath, newClipFolder, saveClip, type ClipFolder } from './clip-store';

/**
 * An automatic start's video begins at the last keyframe (every 0.5 s) at least this long before
 * the trigger: 1.5–2 s before it, within the 1.5–3 s the web app keeps.
 */
const PREROLL_MS = 1500;

/** A detection while waiting for an automatic start; nothing of the frame is kept. */
export type SeenFrame = Seen<null>;

/**
 * Everything gathered while recording. Times are camera times until the clip is made. Poses and
 * the zone are as in the video, which is never mirrored, while the live picture of a front
 * camera is (as are the poses detected in it).
 */
export type ActiveRecording = {
  recorder: ClipRecorder;
  folder: ClipFolder;
  startedDate: Date;
  /** Camera time of the video's first frame, its time 0. */
  started: Promise<number>;
  frames: ClipFrame[];
  zone: Zone;
  aspectRatio: number;
  recordedWith: RecordedWith;
  /** The live picture and its poses are mirrored. */
  mirrored: boolean;
};

/**
 * Starts a clip at the frame detected at `time`. An automatic start's video begins before it,
 * from the frames `recorder` kept while buffering. `zone` is as in the live picture.
 */
export function startRecording(
  recorder: ClipRecorder,
  time: number,
  zone: Zone,
  aspectRatio: number,
  mirrored: boolean,
  start: Omit<RecordedWith, 'appVersion'>,
): ActiveRecording {
  const startedDate = new Date();
  const folder = newClipFolder(startedDate);
  const from = start.startReason === 'runUp' ? time - PREROLL_MS : time;
  const started = recorder.start(filePath(folder.video), from);
  // Errors surface when the recording is finished.
  started.catch(() => {});
  return {
    recorder,
    folder,
    startedDate,
    started,
    frames: [],
    zone: mirrored ? { ...zone, left: 1 - zone.right, right: 1 - zone.left } : zone,
    aspectRatio,
    recordedWith: { appVersion: APP_VERSION, ...start },
    mirrored,
  };
}

/** A live pose as in the video. */
function asRecorded(active: ActiveRecording, pose: Pose): Pose {
  return active.mirrored ? unmirrorPose(pose) : pose;
}

/** Keeps the detections of the last `PREROLL_MAX_MS`. */
export function rememberFrame(seen: SeenFrame[], time: number, poses: Pose[]): SeenFrame[] {
  return [
    ...seen.filter((frame) => time - frame.time <= PREROLL_MAX_MS),
    { time, poses, kept: null },
  ];
}

/**
 * Adds the runner's poses before the trigger. The video's start isn't known yet;
 * `finishRecording` drops poses from before it.
 */
export function addPreroll(
  active: ActiveRecording,
  seen: SeenFrame[],
  pose: Pose,
  poses: Pose[],
  time: number,
) {
  const traced = tracePreroll(
    seen,
    -Infinity,
    pose,
    poses,
    time,
    active.aspectRatio,
    active.recordedWith.runUp,
  );
  for (const frame of traced) {
    active.frames.push({ time: frame.time, pose: asRecorded(active, frame.pose) });
  }
}

/** The tracked person's pose in a frame detected while recording. */
export function recordFrame(active: ActiveRecording, time: number, pose: Pose | null) {
  if (pose) active.frames.push({ time, pose: asRecorded(active, pose) });
}

/**
 * Stops the recorder and stores the clip, with its thumbnail from the middle of the routine.
 * On failure the folder is removed and the error rethrown.
 */
export async function finishRecording(active: ActiveRecording): Promise<Clip> {
  try {
    // Stopped first: a clip that never got a frame rejects `started` then.
    const endedAt = await active.recorder.stop();
    const startedAt = await active.started;

    const relative = <T extends { time: number }>(item: T) => ({
      ...item,
      time: item.time - startedAt,
    });
    // The video may end before the last detection (e.g. the camera was set up anew).
    const frames = active.frames
      .filter((frame) => frame.time >= startedAt && frame.time <= endedAt)
      .map(relative);
    const durationMs = Math.max(0, endedAt - startedAt);
    const routine = routineRange({ ...active, frames, durationMs });
    const { folder } = active;
    const thumbnail = await active.recorder
      .saveThumbnail(
        filePath(folder.video),
        (routine.startMs + routine.endMs) / 2,
        filePath(folder.thumbnail),
      )
      .then(
        () => folder.thumbnail.uri,
        // Only costs the thumbnail.
        () => null,
      );

    const clip: Clip = {
      id: folder.id,
      url: folder.video.uri,
      startedAt: active.startedDate,
      durationMs,
      frames,
      skeleton: [],
      thumbnail,
      zone: active.zone,
      aspectRatio: active.aspectRatio,
      recordedWith: active.recordedWith,
    };
    await saveClip(folder, clip);
    return clip;
  } catch (error) {
    if (active.folder.dir.exists) active.folder.dir.delete();
    throw error;
  }
}

import { posesInArea } from '@nomol/core/detection/camera-frame';
import { insertFrame, routineRange, type Clip, type ClipFrame } from '@nomol/core/recording/clip';
import {
  createFrameTracker,
  framePasses,
  liveAround,
  posesFromView,
} from '@nomol/core/skeleton/rotation';
import {
  createSkeletonLandmarker,
  type SkeletonLandmarker,
  type SkeletonModel,
} from '@nomol/native-modules';
import { finishSkeleton, loadPendingSkeleton, saveSkeleton } from './clip-store';

/** See `SkeletonModel`. */
const MODEL: SkeletonModel = 'rtmpose';

/** How often the skeleton computed so far is stored, so little is lost when the app closes. */
const SAVE_EVERY_MS = 3000;

const VIEW = { left: 0, top: 0, right: 1, bottom: 1 };

export type SkeletonProgress = { stage: 'compute' | 'failed'; percent: number };

export type SkeletonJob = {
  clip: Clip;
  onSkeleton: (skeleton: ClipFrame[]) => void;
  /** Null once done. */
  onProgress: (progress: SkeletonProgress | null) => void;
  /** e.g. the clip was deleted meanwhile */
  isCancelled: () => boolean;
};

/**
 * Computes the replay skeleton on every frame of each clip's video, one clip after the other
 * (`createFrameTracker` in core): a pose model (`MODEL`) in native code on views centred on the
 * live tracking and turned so the gymnast appears upright. The JS thread only decides which
 * views to look at. Stored as it goes; after a restart the done frames are fed back to the
 * tracker instead of being detected again, which puts it where it was.
 */
export function createSkeletonRefiner() {
  let queue = Promise.resolve();
  /** Pending while paused (see `pause`). */
  let unpaused = Promise.resolve();
  let resume: (() => void) | null = null;
  let landmarker: Promise<SkeletonLandmarker> | null = null;

  async function load() {
    const created = createSkeletonLandmarker();
    await created.load(MODEL);
    return created;
  }

  async function run(job: SkeletonJob) {
    const { clip } = job;
    const pending = await loadPendingSkeleton(clip.id);
    if (!pending || job.isCancelled()) return;
    const { done } = pending;
    landmarker ??= load();
    // A failed load is tried again with the next clip.
    const target = await landmarker.catch((error: unknown) => {
      landmarker = null;
      throw error;
    });
    const video = await target.openVideo(pending.video);
    const total = Math.max(1, video.times.length);
    job.onProgress({ stage: 'compute', percent: Math.floor((done / total) * 100) });
    const live = [...clip.frames].sort((a, b) => a.time - b.time);
    const frames = video.times.map((time, index) => ({ time, index }));
    const stored = new Map(clip.skeleton.map((frame) => [frame.time, frame.pose]));
    let skeleton = clip.skeleton;
    let count = 0;
    let savedAt = Date.now();

    for (const pass of framePasses(frames, routineRange(clip).startMs)) {
      const next = createFrameTracker(video.width, video.height);
      for (const frame of pass) {
        await unpaused;
        if (job.isCancelled()) return;
        const around = liveAround(live, frame.time);
        if (count < done || !around) {
          const pose = stored.get(frame.time);
          await next(around, () => (pose ? [pose] : []));
        } else {
          await target.readFrame(frame.index);
          const pose = await next(around, async (view) =>
            posesFromView(
              posesInArea(
                await target.detect(view.center.x, view.center.y, view.size, view.angle),
                VIEW,
              ),
              view,
              video.width,
              video.height,
            ),
          );
          if (pose) {
            skeleton = insertFrame(
              skeleton.filter((other) => other.time !== frame.time),
              { time: frame.time, pose },
            );
            job.onSkeleton(skeleton);
          }
        }
        count++;
        job.onProgress({ stage: 'compute', percent: Math.floor((count / total) * 100) });
        if (count > done && Date.now() - savedAt > SAVE_EVERY_MS) {
          await saveSkeleton(clip.id, skeleton, count);
          savedAt = Date.now();
        }
      }
    }
    if (!job.isCancelled()) await finishSkeleton(clip.id, skeleton);
  }

  return {
    compute(job: SkeletonJob) {
      const result = queue.then(() => run(job));
      queue = result.then(
        () => job.onProgress(null),
        () => job.onProgress({ stage: 'failed', percent: 0 }),
      );
    },
    /**
     * Holds off between frames while recording: in the web app, computing the skeleton
     * alongside dropped recordings on a Pixel 8 from ~43 to ~25 fps and slowed live detection.
     */
    pause() {
      if (resume) return;
      unpaused = new Promise((resolve) => (resume = resolve));
    },
    resume() {
      resume?.();
      resume = null;
    },
  };
}

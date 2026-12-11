import z from 'zod';
import { zoneSchema } from '../settings';
import type { Clip, ClipFrame } from './clip';

/**
 * Bump when the JSON layout changes, so old exports can still be read correctly.
 * 2: adds `skeleton`, more body points next to `frames`.
 * 3: adds `appVersion`, `startReason` and `runUp` (null for clips recorded before version 3).
 * 4: without `skeleton`.
 * 5: adds `tracking`, how the gymnast was followed (null when unknown).
 */
const EXPORT_VERSION = 5;

/** e.g. "nomol-2026-11-10_17-45-02", in local time like the clip list. */
export function exportBaseName(startedAt: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${startedAt.getFullYear()}-${pad(startedAt.getMonth() + 1)}-${pad(startedAt.getDate())}`;
  const time = `${pad(startedAt.getHours())}-${pad(startedAt.getMinutes())}-${pad(startedAt.getSeconds())}`;
  return `nomol-${date}_${time}`;
}

/**
 * JSON turns NaN and Infinity into null, which `parseExport` refuses: one such number would hide
 * a whole clip stored by the Android app, so frames with one are left out.
 */
function finiteFrames(frames: ClipFrame[]): ClipFrame[] {
  return frames.filter(
    ({ time, pose }) =>
      Number.isFinite(time) &&
      pose.every(
        ({ x, y, visibility }) =>
          Number.isFinite(x) &&
          Number.isFinite(y) &&
          (visibility === undefined || Number.isFinite(visibility)),
      ),
  );
}

/** Everything needed to replay the detection on the video later, without the video itself. */
export function exportData(clip: Clip, userAgent: string) {
  return {
    version: EXPORT_VERSION,
    appVersion: clip.recordedWith?.appVersion ?? null,
    startReason: clip.recordedWith?.startReason ?? null,
    runUp: clip.recordedWith?.runUp ?? null,
    tracking: clip.recordedWith?.tracking ?? null,
    startedAt: clip.startedAt.toISOString(),
    durationMs: Number.isFinite(clip.durationMs) ? clip.durationMs : 0,
    aspectRatio: clip.aspectRatio,
    zone: clip.zone,
    userAgent,
    frames: finiteFrames(clip.frames),
  };
}

const frameSchema = z.object({
  time: z.number(),
  pose: z.array(z.object({ x: z.number(), y: z.number(), visibility: z.number().optional() })),
});

const exportSchema = z.object({
  // Phones still hold clips stored as earlier versions.
  version: z.literal([3, 4, EXPORT_VERSION]),
  appVersion: z.string().nullable(),
  startReason: z.enum(['sign', 'button', 'runUp']).nullable(),
  runUp: z.enum(['left', 'right', 'any']).nullable(),
  tracking: z.enum(['poses', 'blobs']).nullable().default(null),
  startedAt: z.iso.datetime(),
  durationMs: z.number().nonnegative(),
  aspectRatio: z.number().positive(),
  zone: zoneSchema,
  frames: z.array(frameSchema),
});

/**
 * Reads back what `exportData` wrote (since version 3); the Android app stores its clips this
 * way. Null if it isn't such an export.
 */
export function parseExport(raw: unknown): Omit<Clip, 'id' | 'url' | 'thumbnail'> | null {
  const result = exportSchema.safeParse(raw);
  if (!result.success) return null;
  const {
    version: _version,
    appVersion,
    startReason,
    runUp,
    tracking,
    startedAt,
    ...data
  } = result.data;
  return {
    ...data,
    startedAt: new Date(startedAt),
    recordedWith:
      appVersion !== null && startReason !== null
        ? { appVersion, startReason, runUp, ...(tracking && { tracking }) }
        : undefined,
  };
}

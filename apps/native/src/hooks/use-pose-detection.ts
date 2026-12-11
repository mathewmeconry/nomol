import {
  bufferCrop,
  cropArea,
  posesInAreas,
  type PixelRect,
} from '@nomol/core/detection/camera-frame';
import { measureSpeed } from '@nomol/core/detection/model-speed';
import type { Pose } from '@nomol/core/detection/pose';
import { mergeAreas, type Zone } from '@nomol/core/detection/zone';
import { createPoseLandmarker, type Blobs, type BlobTracker } from '@nomol/native-modules';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFrameOutput, type Frame } from 'react-native-vision-camera';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';

/**
 * 4:3 like the preview, so both show the same part of the sensor. 1.2 MP keeps enough pixels in
 * the crop around a start zone at the back of the hall.
 */
const FRAME_SIZE = { width: 960, height: 1280 };

/** Clockwise degrees from VisionCamera's frame orientation to the upright picture. */
const ROTATION = { up: 0, left: 90, down: 180, right: 270 } as const;

const WHOLE: Zone = { left: 0, top: 0, right: 1, bottom: 1 };

/** What the frame worklet needs from the screen, written on the JS thread. */
type Look = {
  /** Where to detect (`detectionAreas`), in the picture. */
  areas: Zone[];
  /** The preview mirrors front cameras. */
  mirrored: boolean;
  paused: boolean;
  /** Follow blobs (`BlobTracker`): MediaPipe then only looks where something changed. */
  blobs: boolean;
};

/** One detection as it leaves the worklet. */
type Raw = {
  landmarks: number[];
  counts: number[];
  ms: number;
  time: number;
  crops: PixelRect[];
  width: number;
  height: number;
  rotation: number;
  mirrored: boolean;
  blobs: Blobs | null;
};

export type Detected = {
  /** Null unless blobs are followed. */
  blobs: Blobs | null;
  /** In picture coordinates, as on screen. */
  poses: Pose[];
  /** When the camera captured the frame, in ms. */
  time: number;
  /** Width / height of the picture. */
  aspectRatio: number;
};

/**
 * MediaPipe on every camera frame it can keep up with, in VisionCamera's frame worklet (the
 * camera thread); a frame arriving meanwhile is dropped, so the newest one is detected next.
 * Results go to `onDetected` on the JS thread. Starts on the heavy model and switches to lite
 * when that is too slow (`measureSpeed`).
 */
export function usePoseDetection(
  onDetected: (detected: Detected) => void,
  blobTracker: BlobTracker,
) {
  const [landmarker] = useState(createPoseLandmarker);
  const [look] = useState(() =>
    createSynchronizable<Look>({ areas: [WHOLE], mirrored: false, paused: true, blobs: false }),
  );
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timingsRef = useRef<number[] | null>([]);
  const onDetectedRef = useRef(onDetected);
  useEffect(() => {
    onDetectedRef.current = onDetected;
  });

  useEffect(() => {
    landmarker.load('heavy').then(
      () => setReady(true),
      (e: unknown) => setError(String(e)),
    );
  }, [landmarker]);

  const deliver = useCallback(
    (raw: Raw) => {
      const orientation = { rotation: raw.rotation, mirrored: raw.mirrored };
      const areas = raw.crops.map((crop) => cropArea(crop, raw.width, raw.height, orientation));
      const turned = raw.rotation === 90 || raw.rotation === 270;
      const aspectRatio = turned ? raw.height / raw.width : raw.width / raw.height;
      onDetectedRef.current({
        poses: mergeAreas(posesInAreas(raw.landmarks, raw.counts, areas), aspectRatio),
        time: raw.time,
        aspectRatio,
        blobs: raw.blobs,
      });
      const timings = timingsRef.current;
      if (!timings || raw.crops.length === 0) return;
      const speed = measureSpeed(timings, raw.ms);
      timingsRef.current = speed.slow ? null : speed.timings;
      // Stays on heavy if lite fails to load.
      if (speed.slow) landmarker.load('lite').catch(() => {});
    },
    [landmarker],
  );

  const onFrame = useCallback(
    (frame: Frame) => {
      'worklet';
      try {
        const { areas, mirrored, paused, blobs: follow } = look.getDirty();
        if (paused) return;
        const rotation = ROTATION[frame.orientation];
        const blobs = follow
          ? blobTracker.track(frame, rotation, mirrored, frame.timestamp / 1e6)
          : null;
        let lookAt = areas;
        if (blobs?.recording) {
          // Only whether there is someone in a recorded blob and if they stand, twice a second.
          const [left, top, right, bottom] = blobs.dueBox;
          const padX = (right - left) * 0.25 + 0.02;
          const padY = (bottom - top) * 0.25 + 0.02;
          lookAt =
            blobs.due < 0
              ? []
              : [
                  {
                    left: Math.max(left - padX, 0),
                    top: Math.max(top - padY, 0),
                    right: Math.min(right + padX, 1),
                    bottom: Math.min(bottom + padY, 1),
                  },
                ];
        } else if (blobs && !blobs.lookAnyway) {
          // Waiting: only where something changed in a start zone's area.
          lookAt = areas.filter((area) => {
            for (let i = 0; i + 3 < blobs.boxes.length; i += 4) {
              if (
                blobs.boxes[i] < area.right &&
                blobs.boxes[i + 2] > area.left &&
                blobs.boxes[i + 1] < area.bottom &&
                blobs.boxes[i + 3] > area.top
              ) {
                return true;
              }
            }
            return false;
          });
        }
        const crops = lookAt.map((area) =>
          bufferCrop(area, frame.width, frame.height, { rotation, mirrored }),
        );
        // Nanoseconds since boot; MediaPipe and the session work in ms.
        const time = frame.timestamp / 1e6;
        const { landmarks, counts, ms } =
          crops.length > 0
            ? landmarker.detect(frame, crops, rotation, mirrored, time)
            : { landmarks: [], counts: [], ms: 0 };
        scheduleOnRN(deliver, {
          landmarks,
          counts,
          ms,
          time,
          crops,
          width: frame.width,
          height: frame.height,
          rotation,
          mirrored,
          blobs,
        });
      } finally {
        frame.dispose();
      }
    },
    [look, landmarker, blobTracker, deliver],
  );

  const frameOutput = useFrameOutput({
    targetResolution: FRAME_SIZE,
    pixelFormat: 'yuv',
    dropFramesWhileBusy: true,
    onFrame,
  });

  /** Where to look next; nothing is detected while `paused` or before the model is loaded. */
  const setLook = useCallback(
    (areas: Zone[], mirrored: boolean, paused: boolean, blobs: boolean) => {
      look.setBlocking({ areas, mirrored, paused: paused || !ready, blobs });
    },
    [look, ready],
  );

  return { frameOutput, ready, error, setLook };
}

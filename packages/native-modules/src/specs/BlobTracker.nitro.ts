import type { HybridObject } from 'react-native-nitro-modules';
import type { Frame } from 'react-native-vision-camera';

/** Boxes are left, top, right, bottom per blob in one list, normalized to the picture on screen. */
export interface Blobs {
  /** Everything that differs from the background. */
  boxes: number[];
  /** The blobs being recorded. */
  recorded: number[];
  recording: boolean;
  /** Why the recording ended, once; empty otherwise. */
  stopped: string;
  /** The recorded blob to look for people in now (`checked`), -1 for none, and its box. */
  due: number;
  dueBox: number[];
  /** Nothing has been looked at for a while. */
  lookAnyway: boolean;
  /** How long it took, in ms. */
  ms: number;
}

/**
 * Follows what differs from a learned background, without knowing who is who. Called from the
 * camera's frame worklet (`track`) and the JS thread (the rest).
 */
export interface BlobTracker extends HybridObject<{ android: 'kotlin' }> {
  track(frame: Frame, rotation: number, mirrored: boolean, timeMs: number): Blobs;
  /**
   * Records the blob at a point of the picture; false if there is none. Ends by itself after
   * `idleMs` without an element, `begun`: the start itself was one.
   */
  start(x: number, y: number, idleMs: number, begun: boolean): boolean;
  stop(): void;
  /** What MediaPipe found in a `due` blob: how many people, and if all stand upright. */
  checked(id: number, people: number, upright: boolean): void;
  /** Where people are (boxes), so they aren't learned as background. */
  saw(boxes: number[]): void;
}

import { makePose } from '../tests/poses';
import { LM, type Pose } from './pose';
import {
  IDLE_MS,
  LOST_IN_ELEMENT_MS,
  LOST_MS,
  RUN_UP_IDLE_MS,
  SIGN_HOLD_MS,
  gymnastArea,
  initialSession,
  step,
  traceBack,
  type RunUp,
  type SessionEvent,
  type SessionState,
} from './session';
import type { Zone } from './zone';

const zone: Zone = { left: 0.3, top: 0.3, right: 0.6, bottom: 0.9 };
const FPS = 30;
/** Long enough that an idle stop would have happened. */
const LONG = IDLE_MS + 4000;

type Scene = (time: number) => Pose[];

/** Runs the session over a scene and returns the events with their times. */
function run(
  scene: Scene,
  durationMs: number,
  options: {
    from?: SessionState;
    start?: number;
    armed?: boolean;
    runUp?: RunUp;
    aspectRatio?: number;
    /** Detections per second. */
    fps?: number;
    zones?: Zone[];
  } = {},
) {
  let state = options.from ?? initialSession;
  const events: { time: number; event: SessionEvent }[] = [];
  const start = options.start ?? 0;
  for (let time = start; time <= start + durationMs; time += 1000 / (options.fps ?? FPS)) {
    const result = step(state, {
      time,
      poses: scene(time),
      zones: options.zones ?? [zone],
      armed: options.armed ?? false,
      runUp: options.runUp ?? null,
      aspectRatio: options.aspectRatio ?? 1,
    });
    state = result.state;
    if (result.event) events.push({ time, event: result.event });
  }
  return { state, events };
}

describe('starting', () => {
  it('starts after the sign is held for a second inside the start zone', () => {
    const { events } = run(() => [makePose({ x: 0.45, feetY: 0.9, kind: 'sign' })], 1500);
    expect(events).toHaveLength(1);
    expect(events[0].event).toMatchObject({ type: 'start', reason: 'sign' });
    expect(events[0].time).toBeGreaterThanOrEqual(SIGN_HOLD_MS);
  });

  it('recognizes the sign on a 16:9 camera image', () => {
    // MediaPipe normalizes x by the image width, so on 16:9 the shoulders look 1.78× narrower
    // in raw coordinates than they are. Found with a real recording.
    const aspectRatio = 16 / 9;
    const squeezed = (pose: Pose) =>
      pose.map((p) => ({ ...p, x: 0.45 + (p.x - 0.45) / aspectRatio }));
    const { events } = run(
      () => [squeezed(makePose({ x: 0.45, feetY: 0.9, kind: 'sign' }))],
      1500,
      {
        aspectRatio,
      },
    );
    expect(events[0]?.event).toMatchObject({ type: 'start', reason: 'sign' });
  });

  it('returns the original, unscaled pose of the person who started', () => {
    const pose = makePose({ x: 0.45, feetY: 0.9, kind: 'sign' });
    const { events } = run(() => [pose], 1500, { aspectRatio: 16 / 9 });
    expect(events[0]?.event).toMatchObject({ type: 'start', pose });
  });

  it('keeps counting when the sign drops out for a frame or two', () => {
    // Real camera: the sign is missed in single frames while it is held.
    const { events } = run(
      (t) => [makePose({ x: 0.45, feetY: 0.9, kind: t % 300 < 66 ? 'stand' : 'sign' })],
      1500,
    );
    expect(events[0]?.event).toMatchObject({ type: 'start', reason: 'sign' });
  });

  it('does not start when the sign is released too early', () => {
    const { events } = run(
      (t) => [makePose({ x: 0.45, feetY: 0.9, kind: t < 600 || t > 900 ? 'sign' : 'stand' })],
      1500,
    );
    expect(events).toHaveLength(0);
  });

  it('ignores the sign outside the start zone', () => {
    const { events } = run(() => [makePose({ x: 0.8, feetY: 0.9, kind: 'sign' })], 2000);
    expect(events).toHaveLength(0);
  });

  it('does not start without a sign or button', () => {
    const { events } = run(() => [makePose({ x: 0.45, feetY: 0.9 })], 3000);
    expect(events).toHaveLength(0);
  });

  it('starts right away after the button when someone is in the start zone', () => {
    const { events } = run(
      () => [makePose({ x: 0.8, feetY: 0.9 }), makePose({ x: 0.45, feetY: 0.9 })],
      100,
      { armed: true },
    );
    expect(events[0].event).toMatchObject({ type: 'start', reason: 'button' });
  });

  it('waits after the button until someone is in the start zone', () => {
    const { events } = run(() => [makePose({ x: 0.8, feetY: 0.9 })], 1000, { armed: true });
    expect(events).toHaveLength(0);
  });
});

describe('several start zones', () => {
  // The floor track, started from either end.
  const left: Zone = { left: 0.05, top: 0.3, right: 0.3, bottom: 0.9 };
  const right: Zone = { left: 0.7, top: 0.2, right: 0.95, bottom: 0.7 };
  const zones = [left, right];

  it('starts with the sign in any of them', () => {
    const { events } = run(() => [makePose({ x: 0.8, feetY: 0.7, kind: 'sign' })], 1500, {
      zones,
    });
    expect(events.map((e) => e.event.type)).toEqual(['start']);
  });

  it('tells which zone the recording started in, as given', () => {
    const { events } = run(() => [makePose({ x: 0.8, feetY: 0.7, kind: 'sign' })], 1500, {
      zones,
      aspectRatio: 16 / 9,
    });
    expect(events[0].event.type === 'start' && events[0].event.zone).toBe(right);
  });

  it('takes the floor line of the zone the gymnast started in', () => {
    // Stands on the right zone's floor line, which is above the left one's.
    const standing = () => [makePose({ x: 0.8, feetY: 0.7 })];
    const started = run(standing, 0, { zones, armed: true });
    const lifted = run(() => [makePose({ x: 0.8, feetY: 0.7, lift: 0.3 })], 1000, {
      zones,
      from: started.state,
      start: 100,
    });
    const { events } = run(standing, LONG, { zones, from: lifted.state, start: 1200 });
    expect(events.map((e) => e.event)).toEqual([{ type: 'stop', reason: 'idle' }]);
  });

  it('starts the button on whoever is nearest the middle of their zone', () => {
    const scene = () => [makePose({ x: 0.27, feetY: 0.9 }), makePose({ x: 0.82, feetY: 0.7 })];
    const { events } = run(scene, 0, { zones, armed: true });
    const start = events[0].event;
    expect(start.type === 'start' && start.zone).toBe(right);
  });
});

describe('starting automatically', () => {
  /** Moves across the picture at `speed` image heights per second, from `from`. */
  function moving(from: number, speed: number): Scene {
    return (t) => {
      const x = from + (speed * t) / 1000;
      return x > -0.2 && x < 1.2 ? [makePose({ x, feetY: 0.9 })] : [];
    };
  }

  it('starts when someone runs into the start zone from the run-up side', () => {
    // Torso length here is 0.09, so 0.5 per second is ~5.5 torso lengths per second.
    const { events } = run(moving(0, 0.5), 2000, { runUp: 'left' });
    expect(events[0].event).toMatchObject({ type: 'start', reason: 'runUp' });
    // Enters the zone at 600 ms.
    expect(events[0].time).toBeGreaterThanOrEqual(600);
    expect(events[0].time).toBeLessThan(700);
  });

  it('works with the run-up from the right', () => {
    const { events } = run(moving(1, -0.5), 2000, { runUp: 'right' });
    expect(events[0].event).toMatchObject({ type: 'start', reason: 'runUp' });
  });

  it('ignores people coming from the other side, walking or running', () => {
    expect(run(moving(1, -0.15), 8000, { runUp: 'left' }).events).toEqual([]);
    expect(run(moving(1, -0.5), 3000, { runUp: 'left' }).events).toEqual([]);
  });

  it('ignores someone standing in the zone, despite jitter', () => {
    const jittery: Scene = (t) => [makePose({ x: 0.45 + 0.02 * Math.sin(t / 50), feetY: 0.9 })];
    expect(run(jittery, LONG, { runUp: 'left' }).events).toEqual([]);
  });

  it('starts on a phone managing only a few detections per second', () => {
    // Runs past someone standing by the springboard, who is nearer than the runner's previous
    // sighting.
    const scene: Scene = (t) => [
      makePose({ x: 0.5, feetY: 0.9 }),
      ...moving(0, 0.6)(t).filter((pose) => pose[LM.leftHip].x < 1),
    ];
    for (const fps of [4, 6]) {
      const { events } = run(scene, 2000, { runUp: 'left', fps });
      expect(events[0]?.event).toMatchObject({ type: 'start', reason: 'runUp' });
    }
  });

  it('ignores two people side by side, detected in turn', () => {
    // As by a springboard: mostly the left one, jittering slightly, now and then the other.
    const xs = [0.4, 0.401, 0.4, 0.401, 0.55];
    for (const fps of [6, 15, 30]) {
      let frame = 0;
      const inTurn: Scene = () => [makePose({ x: xs[frame++ % xs.length], feetY: 0.9 })];
      expect(run(inTurn, LONG, { runUp: 'left', fps }).events).toEqual([]);
    }
  });

  it('starts on anyone fast enough in any direction when set to', () => {
    // Swinging on the rings, through the zone: up to ~8 torso lengths per second.
    const swing: Scene = (t) => [
      makePose({ x: 0.45 + 0.3 * Math.sin(t / 400), feetY: 0.9, lift: 0.3 }),
    ];
    for (const scene of [moving(0, 0.5), moving(1, -0.5), swing]) {
      for (const fps of [6, 30]) {
        const { events } = run(scene, 3000, { runUp: 'any', fps });
        expect(events[0]?.event).toMatchObject({ type: 'start', reason: 'runUp' });
      }
    }
  });

  it('ignores someone walking through in any direction', () => {
    // 0.2 per second is ~2.2 torso lengths per second.
    expect(run(moving(0, 0.2), 8000, { runUp: 'any' }).events).toEqual([]);
    expect(run(moving(1, -0.2), 8000, { runUp: 'any' }).events).toEqual([]);
  });

  it('ignores people waiting in a row, detected in turn', () => {
    // From the rings: one of them missing in each frame, so the nearest sighting before hops
    // along the row.
    const row = [0.32, 0.41, 0.5, 0.59];
    for (const fps of [4, 6, 10]) {
      let frame = 0;
      const inTurn: Scene = () => {
        const missing = frame++ % row.length;
        return row.filter((_x, i) => i !== missing).map((x) => makePose({ x, feetY: 0.9 }));
      };
      expect(run(inTurn, LONG, { runUp: 'any', fps }).events).toEqual([]);
    }
  });

  it('only starts by itself when switched on', () => {
    expect(run(moving(0, 0.5), 2000).events).toEqual([]);
  });

  it('finds the runner in the frames before the start, not the person standing nearby', () => {
    const runner = (t: number) => makePose({ x: 0.1 + (0.5 * t) / 1000, feetY: 0.9 });
    const bystander = makePose({ x: 0.55, feetY: 0.9 });
    const earlier = [0, 100, 200, 300, 400].map((time) => ({
      time,
      poses: [bystander, runner(time)],
    }));
    const start = runner(500);
    const found = traceBack(earlier, start, [bystander, start], 500, 1, 'left');
    expect(found.map((frame) => frame.time)).toEqual([0, 100, 200, 300, 400]);
    expect(found.every((frame, i) => frame.pose === earlier[i].poses[1])).toBe(true);
  });

  describe('tracing the runner back', () => {
    const runner = (t: number) => makePose({ x: 0.1 + (0.6 * t) / 1000, feetY: 0.9 });
    // Half the size, on the springboard right where the runner is about to be, torso at the
    // runner's height.
    const squatting = makePose({ x: 0.37, feetY: 0.79 }).map((p) => ({
      ...p,
      x: 0.37 + (p.x - 0.37) / 2,
      y: 0.79 - (0.79 - p.y) / 2,
    }));

    it('passes someone squatting nearer than the last sighting', () => {
      const earlier = [0, 100, 200, 300, 400].map((time) => ({
        time,
        poses: [squatting, runner(time)],
      }));
      const start = runner(500);
      const found = traceBack(earlier, start, [squatting, start], 500, 1, 'left');
      expect(found.map((frame) => frame.pose)).toEqual(earlier.map((frame) => frame.poses[1]));
    });

    it('stops where the runner came into the picture, not at someone sitting there', () => {
      // At 30 per second; the runner appears at 1000 ms.
      const earlier = Array.from({ length: 45 }, (_, i) => (i * 1000) / 30).map((time) => ({
        time,
        poses: time < 1000 ? [squatting] : [squatting, runner(time - 1000)],
      }));
      const start = runner(500);
      const found = traceBack(earlier, start, [squatting, start], 1500, 1, 'left');
      expect(found.length).toBeGreaterThan(10);
      expect(found.every((frame) => frame.time >= 1000 && frame.pose !== squatting)).toBe(true);
    });

    it('follows someone who started by sign or button back while they stood', () => {
      const standing = makePose({ x: 0.45, feetY: 0.9 });
      const earlier = [0, 100, 200].map((time) => ({ time, poses: [standing] }));
      expect(traceBack(earlier, standing, [standing], 300, 1, null)).toHaveLength(3);
    });
  });
});

describe('stopping', () => {
  /** Starts a recording with the button and returns the state. */
  function recording(x: number) {
    return run(() => [makePose({ x, feetY: 0.9 })], 0, { armed: true }).state;
  }

  /** Feet rise to support height (0.3) over half a second, as when jumping onto a bar. */
  function liftAt(t: number) {
    return 0.3 * Math.min(1, t / 500);
  }

  /** Up on the bar until 1.5 s, then back down onto the floor over half a second. */
  function upAndDown(t: number) {
    return t < 1500 ? liftAt(t) : 0.3 * Math.max(0, 1 - (t - 1500) / 500);
  }

  it('keeps recording while the gymnast waits before the routine', () => {
    const { events } = run(() => [makePose({ x: 0.45, feetY: 0.9 })], LONG, {
      from: recording(0.45),
    });
    expect(events).toHaveLength(0);
  });

  it('stops when the gymnast only stands after the routine', () => {
    const scene: Scene = (t) => [makePose({ x: 0.45, feetY: 0.9, lift: upAndDown(t) })];
    const { events } = run(scene, LONG, { from: recording(0.45) });
    expect(events).toHaveLength(1);
    expect(events[0].event).toEqual({ type: 'stop', reason: 'idle' });
    // Coming down between 1.5 s and 2 s.
    expect(events[0].time).toBeGreaterThanOrEqual(1500 + IDLE_MS);
  });

  it('stops although single frames of the standing gymnast look like an element', () => {
    // Standing after the routine, every 2 s one frame is misjudged (feet lifted off the floor).
    const noise = (t: number) => t > 2500 && Math.round(t) % 2000 < 1000 / FPS;
    const scene: Scene = (t) => [
      makePose({ x: 0.45, feetY: 0.9, lift: noise(t) ? 0.3 : upAndDown(t) }),
    ];
    const { events } = run(scene, LONG, { from: recording(0.45) });
    expect(events).toHaveLength(1);
    expect(events[0].event).toEqual({ type: 'stop', reason: 'idle' });
    expect(events[0].time).toBeLessThan(2000 + IDLE_MS + 500);
  });

  it('keeps recording a long swing although single frames look like standing', () => {
    // Off the floor for the whole time; once a second a frame at the bottom of the swing has the
    // feet on the floor line.
    const touch = (t: number) => Math.round(t) % 1000 < 1000 / FPS;
    const scene: Scene = (t) => [makePose({ x: 0.45, feetY: 0.9, lift: touch(t) ? 0 : liftAt(t) })];
    const { events } = run(scene, LONG, { from: recording(0.45) });
    expect(events).toHaveLength(0);
  });

  it('stops when the gymnast walks around after the routine', () => {
    const scene: Scene = (t) => [
      makePose({ x: t < 2000 ? 0.45 : 0.45 + (t - 2000) / 50000, feetY: 0.9, lift: upAndDown(t) }),
    ];
    const { events } = run(scene, LONG, { from: recording(0.45) });
    expect(events[0]?.event).toEqual({ type: 'stop', reason: 'idle' });
  });

  it('keeps recording through a short break between elements', () => {
    // Element, 4 s standing, element again.
    const scene: Scene = (t) => [
      makePose({ x: 0.45, feetY: 0.9, lift: t < 6000 ? upAndDown(t) : upAndDown(t - 6000) }),
    ];
    const { events } = run(scene, 9000, { from: recording(0.45) });
    expect(events).toHaveLength(0);
  });

  it('stops on a landing mat slightly above the floor line', () => {
    // Lands on a mat 0.03 above the floor line.
    const scene: Scene = (t) => [
      makePose({ x: 0.45, feetY: 0.9, lift: Math.max(upAndDown(t), t > 1500 ? 0.03 : 0) }),
    ];
    const { events } = run(scene, LONG, { from: recording(0.45) });
    expect(events[0]?.event).toEqual({ type: 'stop', reason: 'idle' });
  });

  it('stops when someone who started it by running in only stands', () => {
    // Runs into the zone and stops there, as a coach walking in fast.
    const scene: Scene = (t) => [makePose({ x: Math.min(0.45, (0.5 * t) / 1000), feetY: 0.9 })];
    const { events } = run(scene, LONG, { runUp: 'any' });
    expect(events.map(({ event }) => event.type)).toEqual(['start', 'stop']);
    expect(events[1].event).toEqual({ type: 'stop', reason: 'idle' });
    expect(events[1].time - events[0].time).toBeGreaterThanOrEqual(IDLE_MS);
  });

  it('stops soon after the landing with a run-up from the side, wherever the feet seem', () => {
    // Tucked in the air until 1.5 s, then standing behind the landing mat: the feet are hidden
    // and guessed well above the floor line.
    function jump(t: number) {
      if (t >= 1500) return makePose({ x: 0.45, feetY: 0.75 });
      const pose = makePose({ x: 0.45, feetY: 0.9, lift: 0.2 });
      const hipY = pose[LM.leftHip].y;
      pose[LM.leftKnee] = { ...pose[LM.leftKnee], y: hipY };
      pose[LM.rightKnee] = { ...pose[LM.rightKnee], y: hipY };
      return pose;
    }
    const { events } = run((t) => [jump(t)], LONG, { from: recording(0.45), runUp: 'left' });
    expect(events[0]?.event).toEqual({ type: 'stop', reason: 'idle' });
    expect(events[0].time).toBeGreaterThanOrEqual(1500 + RUN_UP_IDLE_MS);
    expect(events[0].time).toBeLessThan(2000 + RUN_UP_IDLE_MS);
  });

  it('keeps recording while the gymnast rests still in support on the bar', () => {
    const scene: Scene = (t) => [makePose({ x: 0.45, feetY: 0.9, lift: liftAt(t) })];
    const { events } = run(scene, LONG, { from: recording(0.45) });
    expect(events).toHaveLength(0);
  });

  it('keeps recording while the gymnast holds a leg up', () => {
    // From a phone recording: close to a low camera, the raised foot still looks near the floor
    // in the image, but the raised knee is up at hip height.
    function legUp(t: number) {
      const pose = makePose({ x: 0.45, feetY: 0.9, lift: upAndDown(t) });
      if (t < 2000) return pose;
      const hipY = pose[LM.leftHip].y;
      pose[LM.leftKnee] = { ...pose[LM.leftKnee], y: hipY };
      pose[LM.leftAnkle] = { ...pose[LM.leftAnkle], x: 0.6, y: 0.86 };
      return pose;
    }
    const { events } = run((t) => [legUp(t)], LONG, { from: recording(0.45) });
    expect(events).toHaveLength(0);
  });

  it('keeps recording while the gymnast stands on one foot with the other bent behind', () => {
    // The knee of the bent leg still points down, only the foot is off the floor.
    function footUp(t: number) {
      const pose = makePose({ x: 0.45, feetY: 0.9, lift: upAndDown(t) });
      if (t < 2000) return pose;
      pose[LM.leftAnkle] = { ...pose[LM.leftAnkle], y: pose[LM.leftKnee].y };
      return pose;
    }
    const { events } = run((t) => [footUp(t)], LONG, { from: recording(0.45) });
    expect(events).toHaveLength(0);
  });

  it('keeps recording during a handstand on the floor', () => {
    // Upside down: hands on the floor, feet up in the air.
    function handstand(t: number) {
      if (t < 500) return makePose({ x: 0.45, feetY: 0.9 });
      // Arms up, flipped upside down so the wrists (0.42 above the feet) rest on the floor.
      const armsUp = makePose({ x: 0.45, feetY: 0.9, kind: 'armsUp' });
      return armsUp.map((p) => ({ ...p, y: 0.9 + 0.48 - p.y }));
    }
    const { events } = run((t) => [handstand(t)], LONG, { from: recording(0.45) });
    expect(events).toHaveLength(0);
  });

  it('stops when the gymnast shows the sign, anywhere in the picture', () => {
    // An element, then walks out of the start zone (x 0.3–0.6) to x 0.8 and gives the sign.
    const x = (t: number) => Math.min(0.8, 0.45 + Math.max(0, t - 2000) / 3000);
    const scene: Scene = (t) => [
      makePose({ x: x(t), feetY: 0.9, lift: upAndDown(t), kind: t > 3500 ? 'sign' : 'stand' }),
    ];
    const { events } = run(scene, 6000, { from: recording(0.45) });
    expect(events).toHaveLength(1);
    expect(events[0].event).toEqual({ type: 'stop', reason: 'sign' });
    expect(events[0].time).toBeGreaterThanOrEqual(3500 + SIGN_HOLD_MS);
  });

  it('does not stop on crossed arms while hanging from the bar or the rings', () => {
    // Hands above the head look like the sign; the feet are far above the floor line.
    const scene: Scene = () => [makePose({ x: 0.45, feetY: 0.9, lift: 0.2, kind: 'sign' })];
    const { events } = run(scene, 4000, { from: recording(0.45) });
    expect(events).toHaveLength(0);
  });

  it('does not stop on the sign that started the recording', () => {
    // Started with the sign and still holding it for a few seconds.
    const { events } = run(() => [makePose({ x: 0.45, feetY: 0.9, kind: 'sign' })], 4000);
    expect(events.map((e) => e.event.type)).toEqual(['start']);
  });

  it('starts again only after the sign that ended a recording was released', () => {
    // Ends the recording with the sign in the start zone and keeps holding it, then lowers the
    // arms for a moment and gives the sign again.
    const kind = (t: number) => (t < 3000 || t > 3500 ? 'sign' : 'stand');
    const scene: Scene = (t) => [makePose({ x: 0.45, feetY: 0.9, kind: kind(t) })];
    const { events } = run(scene, 6000, { from: recording(0.45) });
    expect(events.map((e) => [e.event.type, e.event.reason])).toEqual([
      ['stop', 'sign'],
      ['start', 'sign'],
    ]);
    expect(events[1].time).toBeGreaterThan(3500 + SIGN_HOLD_MS);
  });

  it('stops when the gymnast leaves the picture', () => {
    const scene: Scene = (t) => (t < 500 ? [makePose({ x: 0.45, feetY: 0.9 })] : []);
    const { events } = run(scene, 3000, { from: recording(0.45) });
    expect(events).toHaveLength(1);
    expect(events[0].event).toEqual({ type: 'stop', reason: 'lost' });
    expect(events[0].time).toBeGreaterThan(500 + LOST_MS);
  });

  it('finds the gymnast again after the detection jumps away', () => {
    // From a phone recording: going into a handstand the skeleton flipped and the last tracked
    // position ended up off the body. The gymnast is then 0.25 away from where tracking expects.
    const scene: Scene = (t) => [
      makePose({ x: t < 1000 ? 0.45 : 0.7, feetY: 0.9, lift: liftAt(t) }),
    ];
    const { events, state } = run(scene, 4000, { from: recording(0.45) });
    expect(events).toHaveLength(0);
    expect(state.kind === 'recording' && state.target.x).toBeCloseTo(0.7, 1);
  });

  it('follows the recorded person and not someone standing still nearby', () => {
    // A spotter stands still on the floor the whole time; the gymnast is on the bar.
    const scene: Scene = (t) => [
      makePose({ x: 0.75, feetY: 0.9 }),
      makePose({ x: 0.45, feetY: 0.9, lift: liftAt(t) }),
    ];
    const { events } = run(scene, LONG, { from: recording(0.45) });
    expect(events).toHaveLength(0);
  });

  it('follows a fast salto rather than switching to a coach standing by', () => {
    // From a Sprung recording: going into the salto the torso moved ~0.3 in one frame and ended
    // up about as far from a coach standing next to the landing as from where it had been.
    const gymnast = (t: number) =>
      t < 1000
        ? makePose({ x: 0.45, feetY: 0.9 })
        : makePose({ x: 0.55, feetY: 0.9, lift: 0.3 + (t - 1000) / 10000 });
    const scene: Scene = (t) => [makePose({ x: 0.62, feetY: 0.9 }), gymnast(t)];
    const { state } = run(scene, 1500, { from: recording(0.45) });
    expect(state.kind === 'recording' && state.target.x).toBeCloseTo(0.55, 2);
  });

  it('does not switch to someone walking past while the gymnast is not detected', () => {
    // Walks from 0.85 to 0.25 over 2 s, passing the gymnast.
    const walker = (t: number) => makePose({ x: 0.85 - (0.6 * t) / 2000, feetY: 0.9 });
    const scene: Scene = (t) => [
      walker(t),
      ...(t > 800 && t < 1600 ? [] : [makePose({ x: 0.45, feetY: 0.9, lift: liftAt(t) })]),
    ];
    const { events, state } = run(scene, 2000, { from: recording(0.45) });
    expect(events).toHaveLength(0);
    expect(state.kind === 'recording' && state.target.x).toBeCloseTo(0.45, 2);
  });

  it('does not switch to someone much larger running past close to the camera', () => {
    // From a floor recording: a girl running past close to the camera hid the small gymnast
    // waiting in the zone and was followed out of the picture instead.
    // 1.9× her size, as measured.
    const runner = (t: number) => shrink(makePose({ x: 0.2 + (0.6 * t) / 1000, feetY: 0.9 }), 1.9);
    // Detection only looks around the gymnast: the runner is first found in the frame she hides
    // the gymnast in.
    const scene: Scene = (t) =>
      Math.abs(runner(t)[LM.leftHip].x - 0.45) < 0.1
        ? [runner(t)]
        : [makePose({ x: 0.45, feetY: 0.9 })];
    // While she is hidden.
    const { state } = run(scene, 400, { from: recording(0.45) });
    expect(state.kind === 'recording' && state.target.x).toBeCloseTo(0.45, 2);
  });

  it('keeps the gymnast standing up after crouching', () => {
    // From a recording on an inclined mat: crouched, her torso looked half as long for a while.
    const scene: Scene = (t) => {
      const pose = makePose({ x: 0.45, feetY: 0.9 });
      return [t > 1500 && t < 2500 ? shrink(pose, 0.5) : pose];
    };
    const { state } = run(scene, 3500, { from: recording(0.45), fps: 10 });
    expect(state.kind === 'recording' && state.missed).toBe(0);
  });

  it('does not grow onto someone larger through partial skeletons in between', () => {
    // From the same floor recording in the app: where the runner overlapped the gymnast,
    // skeletons a little larger than her came first, then the runner's own.
    const growth = [1.15, 1.45, 2, 2.4];
    const scene: Scene = (t) => {
      const step = Math.floor((t - 1000) / 100);
      const pose = makePose({ x: 0.45, feetY: 0.9 });
      return [step < 0 ? pose : shrink(pose, growth[Math.min(step, growth.length - 1)])];
    };
    const size = (state: SessionState) => state.kind === 'recording' && state.size;
    const before = size(run(scene, 0, { armed: true }).state) as number;
    const { state } = run(scene, 1400, { from: recording(0.45), fps: 10 });
    expect(size(state)).toBeLessThan(1.5 * before);
  });

  it('keeps recording while a swing leaves the picture at the side and comes back', () => {
    // From a rings video: in the air at the left edge, back 0.4 s later 0.26 further in.
    const scene: Scene = (t) =>
      t < 1000
        ? [makePose({ x: 0.45 - (0.4 * t) / 1000, feetY: 0.9, lift: liftAt(t) })]
        : t < 1400
          ? []
          : [makePose({ x: 0.31 + (0.3 * (t - 1400)) / 1000, feetY: 0.9, lift: 0.3 })];
    const { events, state } = run(scene, 3000, { from: recording(0.45) });
    expect(events).toEqual([]);
    expect(state.kind === 'recording' && state.target.x).toBeCloseTo(0.79, 1);
  });

  it('waits longer for a gymnast last seen in the air', () => {
    // Swings out of the picture after 1 s and isn't found again.
    const scene: Scene = (t) =>
      t < 1000 ? [makePose({ x: 0.45 - (0.4 * t) / 1000, feetY: 0.9, lift: liftAt(t) })] : [];
    const { events } = run(scene, 6000, { from: recording(0.45) });
    expect(events.map((e) => e.event)).toEqual([{ type: 'stop', reason: 'lost' }]);
    // Last seen one frame before 1 s.
    expect(events[0].time).toBeGreaterThan(950 + LOST_IN_ELEMENT_MS);
  });

  it('keeps the gymnast after a second, partial skeleton showed up below them for a frame', () => {
    // From a floor recording: MediaPipe added a skeleton just below a girl standing still for
    // one frame; taken for someone else, it then claimed her own skeleton for good.
    const scene: Scene = (t) => [
      makePose({ x: 0.45, feetY: 0.9 }),
      ...(t > 100 && t < 140 ? [makePose({ x: 0.45, feetY: 0.99 })] : []),
    ];
    const { events, state } = run(scene, 3000, { from: recording(0.45) });
    expect(events).toEqual([]);
    expect(state.kind === 'recording' && state.missed).toBe(0);
  });

  it('does not take someone who shows up where the gymnast left the picture', () => {
    // From a hall recording: a girl close to the camera walked out at the side, and the one
    // hidden behind her appeared next to that spot, much smaller.
    const behind = (pose: Pose) => shrink(pose, 0.4);
    const scene: Scene = (t) =>
      t < 1000
        ? [makePose({ x: 0.55 + (0.4 * t) / 1000, feetY: 0.9 })]
        : [behind(makePose({ x: 0.9, feetY: 0.9 }))];
    const { events } = run(scene, 3000, { from: recording(0.55) });
    expect(events.map((e) => e.event)).toEqual([{ type: 'stop', reason: 'lost' }]);
  });
});

describe('gymnastArea', () => {
  const standing = () => [makePose({ x: 0.45, feetY: 0.9 })];
  const recording = () => run(standing, 0, { armed: true }).state;
  const height = (state: SessionState) => {
    const area = gymnastArea(state, 1);
    return area && area.bottom - area.top;
  };

  it('is nothing while waiting', () => {
    expect(gymnastArea(initialSession, 1)).toBeNull();
  });

  it('is centred on the gymnast', () => {
    const state = run(standing, 1000, { from: recording(), aspectRatio: 16 / 9 }).state;
    const area = gymnastArea(state, 16 / 9)!;
    expect((area.left + area.right) / 2).toBeCloseTo(0.45);
  });

  it('keeps its size when a skeleton far too large is taken for the gymnast once', () => {
    const before = run(standing, 1000, { from: recording() }).state;
    const large = run(() => [shrink(makePose({ x: 0.45, feetY: 0.9 }), 1.4)], 0, {
      from: before,
      start: 1100,
    }).state;
    expect(large.kind === 'recording' && large.missed).toBe(0);
    expect(height(large)).toBeCloseTo(height(before)!);
  });

  it('changes size while the gymnast is missing', () => {
    const missing = (frames: number) =>
      run(() => [], ((frames - 1) * 1000) / FPS, { from: recording() }).state;
    const sizes = [1, 2, 3].map((frames) => height(missing(frames)));
    expect(new Set(sizes).size).toBe(3);
  });
});

/** The same pose, smaller around its hips: someone further away. */
function shrink(pose: Pose, factor: number): Pose {
  const hip = pose[LM.leftHip];
  return pose.map((p) => ({
    ...p,
    x: hip.x + (p.x - hip.x) * factor,
    y: hip.y + (p.y - hip.y) * factor,
  }));
}

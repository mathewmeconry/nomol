import { describe, expect, it } from 'vitest';
import { makePose } from '../tests/poses';
import { tracePreroll, type Seen } from './preroll';

describe('tracePreroll', () => {
  const runner = (t: number) => makePose({ x: 0.1 + (0.5 * t) / 1000, feetY: 0.9 });
  const bystander = makePose({ x: 0.55, feetY: 0.9 });
  const seen: Seen[] = [0, 100, 200, 300, 400].map((time) => ({
    time,
    poses: [bystander, runner(time)],
  }));
  const start = runner(500);

  it('gives the runner before the trigger', () => {
    const traced = tracePreroll(seen, 0, start, [bystander, start], 500, 1, 'left');
    expect(traced.map((frame) => frame.time)).toEqual([0, 100, 200, 300, 400]);
    expect(traced.every((frame, i) => frame.pose === seen[i].poses[1])).toBe(true);
  });

  it('leaves out what was before the video', () => {
    const traced = tracePreroll(seen, 250, start, [bystander, start], 500, 1, 'left');
    expect(traced.map((frame) => frame.time)).toEqual([300, 400]);
  });
});

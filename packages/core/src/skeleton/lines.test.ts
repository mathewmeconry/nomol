import { LM } from '../detection/pose';
import { makePose } from '../tests/poses';
import { LIMB_COLORS, skeletonLines, skeletonPoints } from './lines';

describe('skeletonLines', () => {
  it('draws body, limbs and the head (shoulders to nose) of a fully visible pose', () => {
    const lines = skeletonLines(makePose({ x: 0.5, feetY: 0.9 }));
    // 12 bones and the head line.
    expect(lines).toHaveLength(13);
    expect(lines.filter(([, , color]) => color === LIMB_COLORS.leftLeg)).toHaveLength(2);
  });

  it('leaves out lines to points MediaPipe can not see', () => {
    const pose = makePose({ x: 0.5, feetY: 0.9 });
    pose[LM.leftKnee] = { ...pose[LM.leftKnee], visibility: 0.1 };
    pose[LM.nose] = { ...pose[LM.nose], visibility: 0.1 };
    const lines = skeletonLines(pose);
    // Both left leg bones and the head line go.
    expect(lines).toHaveLength(10);
  });
});

describe('skeletonPoints', () => {
  it('keeps a visible point whose neighbours are hidden, leaving out only hidden ones', () => {
    const pose = makePose({ x: 0.5, feetY: 0.9 });
    pose[LM.leftElbow] = { ...pose[LM.leftElbow], visibility: 0.2 };
    const points = skeletonPoints(pose);
    expect(points).toHaveLength(12);
    expect(points.map(([p]) => p)).toContain(pose[LM.leftWrist]);
    expect(points.map(([p]) => p)).not.toContain(pose[LM.leftElbow]);
    expect(skeletonLines(pose).filter(([, , c]) => c === LIMB_COLORS.leftArm)).toHaveLength(0);
  });

  it('draws points down to a lower threshold when given one (RTMPose scores)', () => {
    const pose = makePose({ x: 0.5, feetY: 0.9 });
    pose[LM.leftElbow] = { ...pose[LM.leftElbow], visibility: 0.45 };
    expect(skeletonPoints(pose)).toHaveLength(12);
    expect(skeletonPoints(pose, 0.4)).toHaveLength(13);
    expect(skeletonLines(pose, 0.4)).toHaveLength(13);
  });
});

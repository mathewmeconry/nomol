import type { Point } from '@nomol/core/detection/pose';
import type { Zone } from '@nomol/core/detection/zone';
import { SIGN_LOOP_MS, startFigure } from '@nomol/core/start-figure';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

/** Samples of one loop: the native driver plays them back, so JS does nothing per frame. */
const STEP_MS = 40;
const TIMES = Array.from({ length: SIGN_LOOP_MS / STEP_MS + 1 }, (_, i) => i * STEP_MS);

interface Segment {
  /** The stroke's length at the first sample; later lengths scale it. */
  length: number;
  x: number[];
  y: number[];
  /** Radians, unwrapped so an interpolation never turns the long way round. */
  angle: number[];
  scale: number[];
}

/** Every stroke of the figure as centre, angle and length per sample time. */
function segments(zone: Zone, width: number, height: number) {
  const shapes = TIMES.map((t) => startFigure(zone, width, height, t));
  const first = shapes[0];
  if (!first) return null;
  const pairs = first.strokes.flatMap((points, i) =>
    points.slice(1).map((_, j) => [i, j] as const),
  );
  const strokes = pairs.map(([i, j]): Segment => {
    const ends = shapes.map(
      (shape) => [shape!.strokes[i]![j]!, shape!.strokes[i]![j + 1]!] as [Point, Point],
    );
    const lengths = ends.map(([a, b]) => Math.hypot(b.x - a.x, b.y - a.y));
    const angle: number[] = [];
    for (const [a, b] of ends) {
      let r = Math.atan2(b.y - a.y, b.x - a.x);
      const previous = angle.at(-1);
      if (previous !== undefined) r += 2 * Math.PI * Math.round((previous - r) / (2 * Math.PI));
      angle.push(r);
    }
    return {
      length: lengths[0]!,
      x: ends.map(([a, b]) => (a.x + b.x) / 2),
      y: ends.map(([a, b]) => (a.y + b.y) / 2),
      angle,
      scale: lengths.map((l) => l / lengths[0]!),
    };
  });
  return { strokes, head: first.head, lineWidth: first.lineWidth };
}

/** The figure's strokes with their transforms driven by `time` (centre, turn, then length). */
function animate(zone: Zone, width: number, height: number, time: Animated.Value) {
  const figure = segments(zone, width, height);
  if (!figure) return null;
  const along = (output: number[]) => time.interpolate({ inputRange: TIMES, outputRange: output });
  const strokes = figure.strokes.map((segment) => ({
    length: segment.length,
    transform: [
      { translateX: along(segment.x) },
      { translateY: along(segment.y) },
      {
        rotate: time.interpolate({
          inputRange: TIMES,
          outputRange: segment.angle.map((r) => `${r}rad`),
        }),
      },
      { scaleX: along(segment.scale) },
    ],
  }));
  return { ...figure, strokes };
}

type Figure = NonNullable<ReturnType<typeof animate>>;

/** A stroke with round caps reaching past the ends, as on a canvas, centred on the origin. */
function Stroke({
  stroke,
  width,
  color,
}: {
  stroke: Figure['strokes'][number];
  width: number;
  color: string;
}) {
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: -(stroke.length + width) / 2,
        top: -width / 2,
        width: stroke.length + width,
        height: width,
        borderRadius: width / 2,
        backgroundColor: color,
        transform: stroke.transform,
      }}
    />
  );
}

/**
 * The figure drawn opaque and faded as a whole, like one stroked path on the web: separate
 * translucent strokes would stack up where they overlap and show the joints as darker blobs.
 */
function Layer({
  figure,
  width,
  color,
  opacity,
}: {
  figure: Figure;
  width: number;
  color: string;
  opacity: number;
}) {
  const { head } = figure;
  const outer = head.radius + width / 2;
  return (
    <View style={[StyleSheet.absoluteFill, { opacity }]} needsOffscreenAlphaCompositing>
      {figure.strokes.map((stroke, i) => (
        <Stroke key={i} stroke={stroke} width={width} color={color} />
      ))}
      <View
        style={{
          position: 'absolute',
          left: head.x - outer,
          top: head.y - outer,
          width: 2 * outer,
          height: 2 * outer,
          borderRadius: outer,
          borderWidth: width,
          borderColor: color,
        }}
      />
    </View>
  );
}

/**
 * Faint animated figure in the start zone showing the start sign, as in the web app; faint so
 * the gymnast standing in the zone stays visible through it, with a light dark outline for
 * bright backgrounds. `width` and `height` are the picture's size on screen. Drawn once per zone
 * and played by the native driver: animated from JS, it cost ~20 % of a core while waiting.
 */
export default function StartSign({
  zone,
  width,
  height,
}: {
  zone: Zone;
  width: number;
  height: number;
}) {
  const [time] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(time, {
        toValue: SIGN_LOOP_MS,
        duration: SIGN_LOOP_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [time]);
  const figure = useMemo(() => animate(zone, width, height, time), [zone, width, height, time]);
  if (!figure) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Layer figure={figure} width={figure.lineWidth + 3} color="#000" opacity={0.12} />
      <Layer figure={figure} width={figure.lineWidth} color="rgb(60, 211, 176)" opacity={0.35} />
    </View>
  );
}

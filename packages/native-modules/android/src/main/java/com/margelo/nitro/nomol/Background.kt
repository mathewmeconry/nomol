package com.margelo.nitro.nomol

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

private const val MODES = 4

/** Something still becomes background after this long. */
private const val TAKE_S = 30.0

/** Difference in colour (0 to 255) that counts as changed, and what still belongs to such a spot. */
private const val THRESHOLD = 13f
private const val WEAK = THRESHOLD * 0.875f
private const val CLOSE_GAPS = 5

/** Share of the picture's shorter side a blob must measure at least. */
private const val MIN_SIZE = 0.08f

/** A connected blob of changed pixels: 1 in `mask` (the whole picture), box and size in pixels. */
internal class Blob(
  val mask: ByteArray,
  val x0: Int,
  val y0: Int,
  val x1: Int,
  val y1: Int,
  val size: Int,
) {
  val long get() = max(x1 - x0, y1 - y0)
  val cx get() = (x0 + x1) / 2f
  val cy get() = (y0 + y1) / 2f
}

/**
 * The background of a fixed camera's picture (`w` × `h` RGB, 3 floats per pixel): per pixel a
 * mixture of Gaussians whose weights fade with time, the heaviest is the background. A spot that
 * changed, has been still for 4 s and where nobody is (`people`) is background right away.
 */
internal class Background(
  val w: Int,
  val h: Int,
) {
  private val n = w * h
  private val weight = FloatArray(n * MODES)
  private val mean = FloatArray(n * MODES * 3)
  private val spread = FloatArray(n * MODES)

  /** This colour was the background at some point. */
  private val former = BooleanArray(n * MODES)
  private val seen = FloatArray(n)
  private val anchor = FloatArray(n * 3)
  private val still = FloatArray(n)
  private val difference = FloatArray(n)
  private val stack = IntArray(n)
  private val skip = BooleanArray(n)
  private var bare = ByteArray(n)
  private var changed = ByteArray(n)
  private val gain = floatArrayOf(1f, 1f, 1f)
  private var nextLearn = 0.0

  /** Grey of the background, for aligning; null until learned. */
  fun grey(p: Int) = (mean[p * MODES * 3] + mean[p * MODES * 3 + 1] + mean[p * MODES * 3 + 2]) / 3

  /** Brings a picture to the background's brightness; `learn` and `blobs` want it like that. */
  fun prepare(rgb: FloatArray) {
    for (p in 0 until n * 3) rgb[p] = min(rgb[p] * gain[p % 3], 255f)
  }

  /** @param people boxes (x0, y0, x1, y1 in pixels) around people */
  fun learn(rgb: FloatArray, dt: Float, people: List<IntArray>) {
    skip.fill(false)
    for (b in people) {
      val left = b[0].coerceIn(0, w)
      val right = b[2].coerceIn(left, w)
      for (y in max(b[1], 0) until min(b[3], h)) skip.fill(true, y * w + left, y * w + right)
    }
    val rate = (dt / (TAKE_S / 0.693)).toFloat()
    for (p in 0 until n) if (!(skip[p] && seen[p] > 0)) learnPixel(p, rgb, dt, rate)
  }

  private fun learnPixel(p: Int, rgb: FloatArray, dt: Float, rate: Float) {
    val r = rgb[p * 3]
    val g = rgb[p * 3 + 1]
    val b = rgb[p * 3 + 2]
    val base = p * MODES
    seen[p] += dt
    val a = min(max(rate, dt / seen[p]), 1f)
    var hit = -1
    for (k in 0 until MODES) {
      if (hit < 0 && weight[base + k] > 0 && distance(base + k, r, g, b) < 9 * spread[base + k]) hit = k
    }
    for (k in 0 until MODES) weight[base + k] *= 1 - a
    if (hit < 0) {
      hit = 0
      for (k in 1 until MODES) if (weight[base + k] < weight[base + hit]) hit = k
      val i = base + hit
      mean[i * 3] = r
      mean[i * 3 + 1] = g
      mean[i * 3 + 2] = b
      spread[i] = 64f
      weight[i] = a
      former[i] = false
    } else {
      val i = base + hit
      weight[i] += a
      val q = min(a / weight[i], 1f)
      val d = distance(i, r, g, b)
      mean[i * 3] += q * (r - mean[i * 3])
      mean[i * 3 + 1] += q * (g - mean[i * 3 + 1])
      mean[i * 3 + 2] += q * (b - mean[i * 3 + 2])
      spread[i] = (spread[i] + q * (d - spread[i])).coerceIn(9f, 150f)
    }
    while (hit > 0 && weight[base + hit] > weight[base + hit - 1]) swap(base + hit, base + --hit)
    while (hit < MODES - 1 && weight[base + hit] < weight[base + hit + 1]) swap(base + hit, base + ++hit)
    former[base] = true
    for (k in 1 until MODES) if (weight[base + k] < 0.1f) former[base + k] = false
  }

  private fun distance(i: Int, r: Float, g: Float, b: Float): Float {
    val x = r - mean[i * 3]
    val y = g - mean[i * 3 + 1]
    val z = b - mean[i * 3 + 2]
    return (x * x + y * y + z * z) / 3
  }

  private fun swap(i: Int, j: Int) {
    weight[i] = weight[j].also { weight[j] = weight[i] }
    spread[i] = spread[j].also { spread[j] = spread[i] }
    former[i] = former[j].also { former[j] = former[i] }
    for (c in 0 until 3) mean[i * 3 + c] = mean[j * 3 + c].also { mean[j * 3 + c] = mean[i * 3 + c] }
  }

  /** The blobs in a picture.`moving`: the camera was, nothing is still. */
  fun blobs(rgb: FloatArray, dt: Float, moving: Boolean, timeMs: Double): List<Blob> {
    brightness(rgb)
    for (p in 0 until n) {
      var d = colourDifference(p * MODES, rgb, p)
      for (k in 1 until MODES) {
        if (former[p * MODES + k]) {
          d = min(d, colourDifference(p * MODES + k, rgb, p))
          break
        }
      }
      difference[p] = d
      val i = p * 3
      if (!moving && abs(rgb[i] - anchor[i]) < 15 && abs(rgb[i + 1] - anchor[i + 1]) < 15 && abs(rgb[i + 2] - anchor[i + 2]) < 15) {
        still[p] += dt
      } else {
        still[p] = 0f
        rgb.copyInto(anchor, i, i, i + 3)
      }
    }
    val found = findBlobs()
    if (timeMs >= nextLearn) {
      nextLearn = timeMs + 1000
      learnStill(rgb)
    }
    return found
  }

  /** Shadows and light patches don't count: the background is made lighter or darker to fit. */
  private fun colourDifference(i: Int, rgb: FloatArray, p: Int): Float {
    val r = mean[i * 3]
    val g = mean[i * 3 + 1]
    val b = mean[i * 3 + 2]
    val x = rgb[p * 3]
    val y = rgb[p * 3 + 1]
    val z = rgb[p * 3 + 2]
    val k = ((x * r + y * g + z * b) / (r * r + g * g + b * b + 1)).coerceIn(0.55f, 1.8f)
    return max(abs(x - k * r), max(abs(y - k * g), abs(z - k * b)))
  }

  /** How much brighter the background is than the picture, per colour, for the next picture. */
  private fun brightness(rgb: FloatArray) {
    for (c in 0 until 3) {
      val ratios = FloatArray(n / 61) { (mean[it * 61 * MODES * 3 + c] + 1) / (rgb[it * 61 * 3 + c] + 1) }
      ratios.sort()
      gain[c] = (gain[c] * ratios[ratios.size / 2]).coerceIn(0.4f, 2.5f)
    }
  }

  private fun learnStill(rgb: FloatArray) {
    val spot = ByteArray(n)
    for (p in 0 until n) if (changed[p] > 0 && still[p] >= 4 && !skip[p]) spot[p] = 1
    val solid = grow(shrink(spot, 1), 1)
    for (p in 0 until n) {
      if (solid[p] <= 0) continue
      val base = p * MODES
      for (k in 0 until MODES) {
        weight[base + k] = 0f
        former[base + k] = false
      }
      rgb.copyInto(mean, base * 3, p * 3, p * 3 + 3)
      spread[base] = 64f
      weight[base] = 1f
      former[base] = true
    }
  }

  private fun findBlobs(): List<Blob> {
    var m = ByteArray(n)
    val strong = BooleanArray(n)
    for (y in 1 until h - 1) {
      for (x in 1 until w - 1) {
        val p = y * w + x
        val d = (2 * difference[p] + difference[p - 1] + difference[p + 1] + difference[p - w] + difference[p + w]) / 6
        if (d > WEAK) m[p] = 1
        strong[p] = d > THRESHOLD
      }
    }
    val (weakLabels, weakParts) = parts(m, 1)
    val keepWeak = BooleanArray(weakParts.size + 1)
    for (p in 0 until n) if (strong[p]) keepWeak[weakLabels[p]] = true
    keepWeak[0] = false
    for (p in 0 until n) m[p] = if (keepWeak[weakLabels[p]]) 1 else 0
    bare = m
    m = shrink(grow(m, CLOSE_GAPS), CLOSE_GAPS)
    val (holeLabels, holes) = parts(m, 0)
    for (p in 0 until n) {
      val hole = if (holeLabels[p] > 0) holes[holeLabels[p] - 1] else continue
      if (hole[4] < 0.02 * n && hole[0] > 0 && hole[1] > 0 && hole[2] < w && hole[3] < h) m[p] = 1
    }
    // Ropes and other thin things alone are no blob.
    val solid = grow(shrink(m, 1), 1)
    val (labels, all) = parts(m, 1)
    val firm = IntArray(all.size + 1)
    for (p in 0 until n) if (solid[p] > 0) firm[labels[p]]++
    val least = MIN_SIZE * min(w, h)
    val kept = all.indices.filter { max(all[it][2] - all[it][0], all[it][3] - all[it][1]) >= least && firm[it + 1] >= 25 }
    val keep = BooleanArray(all.size + 1)
    for (i in kept) keep[i + 1] = true
    changed = ByteArray(n) { if (keep[labels[it]]) 1 else 0 }
    return kept.map { blob(labels, it + 1, all[it]) }
  }

  private fun blob(labels: IntArray, id: Int, part: IntArray): Blob {
    val mask = ByteArray(n)
    for (y in part[1] until part[3]) for (x in part[0] until part[2]) if (labels[y * w + x] == id) mask[y * w + x] = 1
    return Blob(mask, part[0], part[1], part[2], part[3], part[4])
  }

  /** A blob taken apart where only closing the gaps joined it: people side by side. */
  fun loosen(blob: Blob): List<Blob> {
    val inside = ByteArray(n) { if (bare[it] > 0 && blob.mask[it] > 0) 1 else 0 }
    val (labels, list) = parts(shrink(grow(inside, 2), 2), 1)
    val least = MIN_SIZE * min(w, h)
    return list.indices
      .filter { list[it][4] >= 40 && max(list[it][2] - list[it][0], list[it][3] - list[it][1]) >= least }
      .map { blob(labels, it + 1, list[it]) }
  }

  /** Grows where `mask` is `value` by `r` pixels in every direction. */
  private fun grow(mask: ByteArray, r: Int, value: Int = 1): ByteArray = pass(pass(mask, r, value, w, h, 1, w), r, value, h, w, w, 1)

  private fun shrink(mask: ByteArray, r: Int) = grow(mask, r, 0)

  private fun pass(src: ByteArray, r: Int, value: Int, length: Int, lines: Int, step: Int, lineStep: Int): ByteArray {
    val out = ByteArray(n)
    val yes = value.toByte()
    val no = (1 - value).toByte()
    for (line in 0 until lines) {
      val base = line * lineStep
      var count = 0
      for (i in 0 until min(r, length)) if (src[base + i * step] == yes) count++
      for (i in 0 until length) {
        if (i + r < length && src[base + (i + r) * step] == yes) count++
        if (i - r - 1 >= 0 && src[base + (i - r - 1) * step] == yes) count--
        out[base + i * step] = if (count > 0) yes else no
      }
    }
    return out
  }

  /** Connected parts of where `mask` is `value`: labels from 1, and x0, y0, x1, y1, size of each. */
  private fun parts(mask: ByteArray, value: Int): Pair<IntArray, List<IntArray>> {
    val yes = value.toByte()
    val labels = IntArray(n)
    val list = mutableListOf<IntArray>()
    for (s in 0 until n) {
      if (mask[s] != yes || labels[s] != 0) continue
      val id = list.size + 1
      val part = intArrayOf(w, h, 0, 0, 0)
      var top = 0
      stack[top++] = s
      labels[s] = id
      while (top > 0) {
        val p = stack[--top]
        val y = p / w
        val x = p - y * w
        part[4]++
        if (x < part[0]) part[0] = x
        if (x >= part[2]) part[2] = x + 1
        if (y < part[1]) part[1] = y
        if (y >= part[3]) part[3] = y + 1
        if (x > 0 && mask[p - 1] == yes && labels[p - 1] == 0) { labels[p - 1] = id; stack[top++] = p - 1 }
        if (x < w - 1 && mask[p + 1] == yes && labels[p + 1] == 0) { labels[p + 1] = id; stack[top++] = p + 1 }
        if (y > 0 && mask[p - w] == yes && labels[p - w] == 0) { labels[p - w] = id; stack[top++] = p - w }
        if (y < h - 1 && mask[p + w] == yes && labels[p + w] == 0) { labels[p + w] = id; stack[top++] = p + w }
      }
      list.add(part)
    }
    return labels to list
  }
}

package com.margelo.nitro.nomol

import android.util.Log
import androidx.annotation.Keep
import androidx.camera.core.ImageProxy
import com.facebook.proguard.annotations.DoNotStrip
import com.margelo.nitro.camera.HybridFrameSpec
import com.margelo.nitro.camera.public.NativeFrame
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** The longer side of the small picture everything is followed in. */
private const val LONG_SIDE = 320

/** At most this often; more isn't needed to follow someone and warms up the phone. */
private const val EVERY_MS = 90.0
private const val ALIGN_EVERY_MS = 500.0
private const val MAX_SHIFT = 30
private const val LOOK_ANYWAY_MS = 1000.0
private const val KEEP_PEOPLE_MS = 5000.0

// Not "TAG": the generated base class has one.
private const val LOG_TAG = "NomolBlobs"

/** The small picture's background (`Background`) and blobs (`BlobRecorder`), from camera frames. */
@Keep
@DoNotStrip
class HybridBlobTracker : HybridBlobTrackerSpec() {
  private val lock = Any()
  private var w = 0
  private var h = 0
  private var background: Background? = null
  private var recorder: BlobRecorder? = null
  private var rgb = FloatArray(0)
  private var y = ByteArray(0)
  private var u = ByteArray(0)
  private var v = ByteArray(0)

  /** How far the picture has moved against the background, in pixels (the phone was bumped). */
  private var shiftX = 0
  private var shiftY = 0
  private var last = -1.0
  private var nextAlign = 0.0
  private var settle = 0.0
  private var lookedAt = 0.0
  private var people = listOf<Pair<Double, DoubleArray>>()
  private var lastBoxes = DoubleArray(0)
  private var lastRecorded = DoubleArray(0)
  private var count = 0

  override fun track(frame: HybridFrameSpec, rotation: Double, mirrored: Boolean, timeMs: Double): Blobs =
    synchronized(lock) {
      val begin = System.nanoTime()
      val anyway = timeMs - lookedAt > LOOK_ANYWAY_MS
      if (anyway) lookedAt = timeMs
      if (last >= 0 && timeMs - last < EVERY_MS) return result(null, anyway, begin)
      val image = (frame as NativeFrame).image
      val turned = rotation == 90.0 || rotation == 270.0
      val longest = max(image.width, image.height)
      val width = (if (turned) image.height else image.width) * LONG_SIDE / longest
      val height = (if (turned) image.width else image.height) * LONG_SIDE / longest
      // Another picture shape, or the app was away: start over.
      if (width != w || height != h || timeMs < last) reset(width, height)
      if (last >= 0 && timeMs - last > 3000) recorder!!.forget()
      val dt = if (last < 0) 0.1f else min((timeMs - last) / 1000, 0.3).toFloat()
      val first = last < 0
      last = timeMs
      read(image, rotation.toInt(), mirrored)
      if (!first && timeMs >= nextAlign) {
        nextAlign = timeMs + ALIGN_EVERY_MS
        if (align(background!!, image, rotation.toInt(), mirrored)) settle = timeMs + 300
      }
      val scene = background!!
      scene.prepare(rgb)
      people = people.filter { timeMs - it.first < KEEP_PEOPLE_MS }
      val around = people.flatMap { (_, b) -> (0 until b.size / 4).map { padded(b, it * 4) } }
      if (timeMs >= settle) scene.learn(rgb, dt, around)
      recorder!!.step(timeMs, scene.blobs(rgb, dt, timeMs < settle, timeMs), scene::loosen)
      lastBoxes = boxes(recorder!!.tracks.filter { it.seen == timeMs })
      lastRecorded = boxes(recorder!!.recorded.filter { it.seen == timeMs })
      val due = recorder!!.due()
      due?.let { recorder!!.looked(it) }
      result(due, anyway, begin).also {
        if (++count % 100 == 0) Log.d(LOG_TAG, "${w}x$h: ${"%.1f".format(it.ms)} ms, ${recorder!!.tracks.size} blobs, shift $shiftX $shiftY")
      }
    }

  private fun result(due: Track?, anyway: Boolean, begin: Long) =
    Blobs(
      lastBoxes,
      lastRecorded,
      recorder?.recording ?: false,
      recorder?.takeEnded() ?: "",
      due?.id?.toDouble() ?: -1.0,
      due?.let { boxes(listOf(it)) } ?: DoubleArray(0),
      anyway,
      (System.nanoTime() - begin) / 1e6,
    )

  override fun start(x: Double, y: Double, idleMs: Double, begun: Boolean): Boolean =
    synchronized(lock) { recorder?.start((x * w).toFloat(), (y * h).toFloat(), idleMs, begun) ?: false }

  override fun stop() = synchronized(lock) { recorder?.stop() ?: Unit }

  override fun checked(id: Double, people: Double, upright: Boolean) =
    synchronized(lock) { recorder?.checked(id.toInt(), people.toInt(), upright) ?: Unit }

  override fun saw(boxes: DoubleArray) =
    synchronized(lock) {
      // Only the newest few: several frames a second see the same people.
      people = (people + (last to boxes)).takeLast(30)
    }

  private fun reset(width: Int, height: Int) {
    w = width
    h = height
    background = Background(w, h)
    recorder = BlobRecorder(w, h)
    rgb = FloatArray(w * h * 3)
    shiftX = 0
    shiftY = 0
    last = -1.0
    people = listOf()
    lastBoxes = DoubleArray(0)
    lastRecorded = DoubleArray(0)
  }

  private fun boxes(tracks: List<Track>) =
    tracks
      .flatMap { listOf(it.blob.x0 / w.toDouble(), it.blob.y0 / h.toDouble(), it.blob.x1 / w.toDouble(), it.blob.y1 / h.toDouble()) }
      .toDoubleArray()

  private fun padded(b: DoubleArray, i: Int): IntArray {
    val px = 0.2 * (b[i + 2] - b[i])
    val py = 0.15 * (b[i + 3] - b[i + 1])
    return intArrayOf(((b[i] - px) * w).toInt(), ((b[i + 1] - py) * h).toInt(), ((b[i + 2] + px) * w).toInt(), ((b[i + 3] + py) * h).toInt())
  }

  /** The frame as the small upright picture in `rgb`, moved by the shift. */
  private fun read(image: ImageProxy, rotation: Int, mirrored: Boolean) {
    y = bytes(image.planes[0], y)
    u = bytes(image.planes[1], u)
    v = bytes(image.planes[2], v)
    val yRow = image.planes[0].rowStride
    val uvRow = image.planes[1].rowStride
    val uvStep = image.planes[1].pixelStride
    val bw = image.width
    val bh = image.height
    var out = 0
    for (row in 0 until h) {
      for (column in 0 until w) {
        val px = ((column + shiftX).coerceIn(0, w - 1) + 0.5f) / w
        val py = ((row + shiftY).coerceIn(0, h - 1) + 0.5f) / h
        val pu = if (mirrored) 1 - px else px
        val fx = when (rotation) { 90 -> py; 180 -> 1 - pu; 270 -> 1 - py; else -> pu }
        val fy = when (rotation) { 90 -> 1 - pu; 180 -> 1 - py; 270 -> pu; else -> py }
        val x = (fx * bw).toInt().coerceIn(0, bw - 2)
        val r = (fy * bh).toInt().coerceIn(0, bh - 2)
        val i = r * yRow + x
        val light = ((y[i].toInt() and 255) + (y[i + 1].toInt() and 255) + (y[i + yRow].toInt() and 255) + (y[i + yRow + 1].toInt() and 255)) / 4f
        val c = (r / 2) * uvRow + (x / 2) * uvStep
        val cb = (u[min(c, u.size - 1)].toInt() and 255) - 128
        val cr = (v[min(c, v.size - 1)].toInt() and 255) - 128
        rgb[out++] = (light + 1.402f * cr).coerceIn(0f, 255f)
        rgb[out++] = (light - 0.344f * cb - 0.714f * cr).coerceIn(0f, 255f)
        rgb[out++] = (light + 1.772f * cb).coerceIn(0f, 255f)
      }
    }
  }

  private fun bytes(plane: ImageProxy.PlaneProxy, into: ByteArray): ByteArray {
    val buffer = plane.buffer.duplicate().apply { rewind() }
    val target = if (into.size == buffer.remaining()) into else ByteArray(buffer.remaining())
    buffer.get(target)
    return target
  }

  /**
   * Slides the picture over the background, always to the neighbour with the least difference,
   * until none is better. True if it moved.
   */
  private fun align(scene: Background, image: ImageProxy, rotation: Int, mirrored: Boolean): Boolean {
    var dx = 0
    var dy = 0
    var best = mismatch(scene, 0, 0)
    val start = best
    while (abs(dx) < 12 && abs(dy) < 12) {
      val (nx, ny, value) = listOf(1 to 0, -1 to 0, 0 to 1, 0 to -1)
        .map { (a, b) -> Triple(dx + a, dy + b, mismatch(scene, dx + a, dy + b)) }
        .minBy { it.third }
      if (value >= best) break
      dx = nx
      dy = ny
      best = value
    }
    // A little better can be people moving; a bump fits clearly better.
    if ((dx == 0 && dy == 0) || best > 0.93f * start) return false
    shiftX += dx
    shiftY += dy
    Log.d(LOG_TAG, "moved $dx $dy to $shiftX $shiftY")
    if (abs(shiftX) > MAX_SHIFT || abs(shiftY) > MAX_SHIFT) {
      shiftX = 0
      shiftY = 0
      background = Background(w, h)
    }
    read(image, rotation, mirrored)
    return true
  }

  private fun mismatch(scene: Background, dx: Int, dy: Int): Float {
    var sum = 0f
    var n = 0
    for (row in 14 until h - 14 step 2) {
      for (column in 14 until w - 14 step 2) {
        val i = ((row + dy) * w + column + dx) * 3
        // People count for no more than a clear edge.
        sum += min(abs((rgb[i] + rgb[i + 1] + rgb[i + 2]) / 3 - scene.grey(row * w + column)), 40f)
        n++
      }
    }
    return sum / n
  }
}

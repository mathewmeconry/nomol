package com.margelo.nitro.nomol

import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min

/** Out of sight this long it is gone; longer in an element (a swing leaves the picture and comes back). */
private const val GONE_MS = 1500
private const val GONE_IN_ELEMENT_MS = 3000

/** How often people are looked for in each recorded blob; after this many looks in vain it's dropped. */
private const val CHECK_MS = 500
private const val NO_PERSON_CHECKS = 4

/** Body lengths per second: walking stays below 1, running and swinging are above. */
private const val FAST = 1.5f
private const val FAST_UNSEEN = 1f

/** Blobs have to be together this long before the recording passes on. */
private const val HOLD_MS = 1000

/** A blob is the same one if this share of the smaller of the two overlaps. */
private const val SAME = 0.3f

/** Coming apart, a bit smaller than this share of the whole is an arm or noise, not someone. */
private const val PART = 0.3f

/** A blob is someone once it was on its own this long and at least this large, in pixels. */
private const val SOMEONE_MS = 500
private const val SOMEONE_SIZE = 80

internal class Track(
  var blob: Blob,
  val born: Double,
) {
  var id = -1
  val recorded get() = id >= 0
  var vx = 0f
  var vy = 0f
  var path = listOf(Triple(born, blob.cx, blob.cy))
  var speed = 0f
  var seen = born

  /** Who is in it, as they were before touching; empty when alone. */
  var members = listOf<Member>()

  /** The last moment it was in an element; null before its first. */
  var active: Double? = null
  var upright: Boolean? = null
  var uprightAt = 0.0
  var noPerson = 0
  var nextCheck = born
}

internal class Member(
  val track: Track,
  val t: Double,
) {
  val cx = track.blob.cx
  val cy = track.blob.cy
  val vx = track.vx
  val vy = track.vy
  val size = track.blob.size
  val long = track.blob.long
}

/**
 * Follows blobs of changed pixels from frame to frame, and which of them are being recorded. It
 * doesn't know who is who: what changes where a blob should be by now is still that blob. Blobs
 * that touch become one; if they part again soon, each goes on as before, and only after being
 * together for `HOLD_MS` is everything that comes out recorded. The recording ends when all
 * recorded blobs have stopped.
 */
internal class BlobRecorder(
  private val w: Int,
  private val h: Int,
) {
  var tracks = mutableListOf<Track>()
    private set
  var recording = false
    private set
  private var ended = ""
  private var count = 0
  private var begun = false
  private var startedAt = 0.0
  private var idleMs = 6000.0
  private var now = 0.0

  val recorded get() = tracks.filter { it.recorded }

  fun start(x: Float, y: Float, idle: Double, inElement: Boolean): Boolean {
    val at = tracks
      .filter { it.seen == now && x >= it.blob.x0 - 3 && x <= it.blob.x1 + 3 && y >= it.blob.y0 - 3 && y <= it.blob.y1 + 3 }
      .minByOrNull { it.blob.size } ?: return false
    stop()
    count = 0
    recording = true
    begun = inElement
    startedAt = now
    idleMs = idle
    at.members = listOf()
    record(at, if (inElement) now else null)
    return true
  }

  fun stop() {
    recording = false
    tracks.forEach(::drop)
  }

  /** Why the recording ended by itself, once. */
  fun takeEnded() = ended.also { ended = "" }

  fun due(): Track? = if (!recording) null else recorded.filter { it.seen == now && now >= it.nextCheck }.minByOrNull { it.nextCheck }

  fun checked(id: Int, people: Int, upright: Boolean) {
    val q = recorded.find { it.id == id } ?: return
    q.noPerson = if (people > 0) 0 else q.noPerson + 1
    if (people > 0) {
      q.upright = upright
      q.uprightAt = now
    }
  }

  private fun record(q: Track, active: Double?) {
    if (q.recorded) return
    q.id = count++
    q.active = active
    q.noPerson = 0
    q.upright = null
    q.nextCheck = now + (count * 137) % CHECK_MS
  }

  private fun drop(q: Track) {
    q.id = -1
    q.members.forEach { it.track.id = -1 }
  }

  /** How many pixels of a blob are where a track should be now; 0 if too few to be the same. */
  private fun shared(q: Track, b: Blob): Int {
    val dt = min((now - q.seen) / 1000, 0.5).toFloat()
    val dx = Math.round(q.vx * dt)
    val dy = Math.round(q.vy * dt)
    var n = 0
    for (y in max(max(b.y0, q.blob.y0 + dy), 0) until min(min(b.y1, q.blob.y1 + dy), h)) {
      for (x in max(max(b.x0, q.blob.x0 + dx), 0) until min(min(b.x1, q.blob.x1 + dx), w)) {
        if (b.mask[y * w + x] > 0 && q.blob.mask[(y - dy) * w + x - dx] > 0) n++
      }
    }
    return if (n >= max(6f, SAME * min(q.blob.size, b.size))) n else 0
  }

  private fun move(q: Track, b: Blob, jump: Boolean = false) {
    val last = q.path.last()
    if (!jump) {
      val dt = max((now - last.first) / 1000, 0.02).toFloat()
      q.vx = 0.6f * q.vx + 0.4f * (b.cx - last.second) / dt
      q.vy = 0.6f * q.vy + 0.4f * (b.cy - last.third) / dt
    }
    // A blob that suddenly has another shape hasn't moved by that.
    q.path = (if (jump) listOf() else q.path.filter { now - it.first < 600 }) + Triple(now, b.cx, b.cy)
    q.blob = b
    q.seen = now
    // The usual step, so one jump isn't speed.
    val steps = q.path.zipWithNext { i, j -> hypot(j.second - i.second, j.third - i.third) / max((j.first - i.first) / 1000, 0.02).toFloat() }.sorted()
    q.speed = if (steps.size < 3) 0f else steps[steps.size / 2] / max(b.long, 10)
  }

  private fun merge(owners: List<Track>, b: Blob) {
    val lead = owners.firstOrNull { it.recorded } ?: owners.maxBy { it.blob.size }
    val all = owners
      // Bits that come and go (an arm, noise) are nobody.
      .filter { it === lead || it.recorded || (now - it.born > SOMEONE_MS && it.blob.size >= SOMEONE_SIZE) }
      .flatMap { it.members.ifEmpty { listOf(Member(it, now)) } }
    lead.members = if (all.size < 2) listOf() else all.filter { it.track.recorded } + all.filter { !it.track.recorded }.sortedByDescending { it.size }.take(4)
    for (q in owners) {
      if (q === lead) continue
      if (q.recorded) q.active?.let { lead.active = max(lead.active ?: 0.0, it) }
      tracks.remove(q)
    }
    move(lead, b, true)
  }

  private fun split(q: Track, blobs: List<Blob>) {
    val whole = blobs.sumOf { it.size }
    // A gymnast coming out of a whole group is small against it, but as large as before.
    val smallest = q.members.filter { it.track.recorded }.minOfOrNull { it.size } ?: whole
    val (big, bits) = blobs.sortedByDescending { it.size }.partition { it.size >= min(PART * whole, 0.5f * smallest) }
    bits.forEach { tracks.add(Track(it, now)) }
    if (big.size < 2) return move(q, big.firstOrNull() ?: blobs[0], true)

    if (q.members.size < 2) {
      // Never known apart: all of them.
      move(q, big[0], true)
      for (b in big.drop(1)) {
        val other = Track(b, now)
        tracks.add(other)
        if (q.recorded) record(other, q.active)
      }
      return
    }

    // Each one goes on as they were before touching. The recorded ones choose first.
    val left = big.toMutableList()
    val groups = LinkedHashMap<Blob, MutableList<Member>>()
    val members = q.members
    val active = q.active
    val wasRecorded = q.recorded
    val since = members.filter { it.track.recorded }.minOfOrNull { it.t } ?: now
    for (m in members.sortedByDescending { it.track.recorded }) {
      val best = left.ifEmpty { big }.minBy { unfit(m, it) }
      left.remove(best)
      groups.getOrPut(best) { mutableListOf() }.add(m)
    }
    tracks.remove(q)
    for ((b, who) in groups) {
      val main = (who.find { it.track.recorded } ?: who[0]).track
      move(main, b, true)
      main.members = if (who.size > 1) who else listOf()
      tracks.add(main)
      if (!wasRecorded) continue
      if (main.recorded) {
        active?.let { main.active = max(main.active ?: 0.0, it) }
      } else if (who.maxOf { now - max(it.t, since) } >= HOLD_MS) {
        // Passed on to whoever was with a recorded one for long enough.
        record(main, active)
      }
    }
    left.forEach { tracks.add(Track(it, now)) }
  }

  /** How badly a blob fits someone as they were before touching. */
  private fun unfit(m: Member, b: Blob): Float {
    val dt = min((now - m.t) / 1000, 1.0).toFloat()
    return hypot(b.cx - m.cx - m.vx * dt, b.cy - m.cy - m.vy * dt) / max(m.long, 10) + abs(ln(b.size.toFloat() / m.size))
  }

  fun step(t: Double, found: List<Blob>, loosen: (Blob) -> List<Blob>) {
    now = t
    var blobs = found
    var claims = tracks.associateWith { q -> blobs.filter { shared(q, it) > 0 }.toMutableList() }
    // Several blobs in one: first try if only closing gaps joined them.
    val finer = blobs.flatMap { b ->
      if (claims.values.count { b in it } < 2) return@flatMap listOf(b)
      loosen(b).let { if (it.size > 1) it else listOf(b) }
    }
    if (finer.size > blobs.size) {
      blobs = finer
      claims = tracks.associateWith { q -> blobs.filter { shared(q, it) > 0 }.toMutableList() }
    }

    // Too fast to overlap, or out of sight for a moment: the nearest blob that is nobody's, of a
    // similar size and close to the path.
    val taken = claims.values.flatten().toMutableSet()
    for (q in tracks.sortedByDescending { it.recorded }) {
      val own = claims.getValue(q)
      if (own.isNotEmpty()) continue
      val dt = min((now - q.seen) / 1000, 1.0).toFloat()
      val near = blobs
        .filter { it !in taken && it.size > 0.5f * q.blob.size && it.size < 2f * q.blob.size }
        .map { it to hypot(it.cx - q.blob.cx - q.vx * dt, it.cy - q.blob.cy - q.vy * dt) / max(q.blob.long, 10) }
        .filter { it.second < 0.5f + 0.5f * dt }
        .minByOrNull { it.second }?.first ?: continue
      own.add(near)
      taken.add(near)
    }

    // Tracks and blobs that belong together, one group at a time.
    val open = tracks.toMutableSet()
    for (first in tracks.toList()) {
      if (!open.remove(first)) continue
      val group = mutableListOf(first)
      val list = LinkedHashSet(claims.getValue(first))
      var i = 0
      while (i < group.size) {
        for (b in claims.getValue(group[i++])) {
          list.add(b)
          for (q in open.filter { b in claims.getValue(it) }) {
            open.remove(q)
            group.add(q)
          }
        }
      }
      when {
        list.isEmpty() -> {}
        group.size == 1 && list.size == 1 -> {
          val b = list.first()
          // A sudden change of size (an arm joining, half of them vanishing) isn't movement.
          move(first, b, b.size > 1.6f * first.blob.size || first.blob.size > 1.6f * b.size)
        }
        list.size == 1 -> merge(group, list.first())
        group.size == 1 -> split(first, list.toList())
        else -> {
          // Several of both: the best pairs, then whoever is left joins their largest blob.
          val pairs = group.flatMap { q -> claims.getValue(q).map { b -> Triple(q, b, shared(q, b)) } }.sortedByDescending { it.third }
          val blobOf = HashMap<Track, Blob>()
          val used = LinkedHashSet<Blob>()
          for ((q, b) in pairs) if (q !in blobOf && b !in used) { blobOf[q] = b; used.add(b) }
          for ((q, b) in pairs) if (q !in blobOf) blobOf[q] = b
          for (b in used) {
            val owners = group.filter { blobOf[it] === b }
            if (owners.size > 1) merge(owners, b) else move(owners[0], b)
          }
          list.filter { it !in used }.forEach { tracks.add(Track(it, now)) }
        }
      }
    }
    blobs.filter { it !in taken }.forEach { tracks.add(Track(it, now)) }
    finish()
  }

  private fun finish() {
    for (q in recorded) {
      if (q.seen != now) continue
      val fallen = q.upright == false && now - q.uprightAt < CHECK_MS + 300
      if (q.speed > FAST || (q.noPerson > 0 && q.speed > FAST_UNSEEN) || fallen) {
        q.active = now
        begun = true
      }
    }
    tracks = tracks.filterTo(mutableListOf()) { q ->
      if (q.recorded && q.noPerson >= NO_PERSON_CHECKS) drop(q)
      val inElement = q.active?.let { q.seen - it < 500 } ?: false
      now - q.seen <= (if (!q.recorded) 700 else if (inElement) GONE_IN_ELEMENT_MS else GONE_MS)
    }
    if (!recording) return
    val all = recorded
    val end = when {
      all.isEmpty() -> "lost"
      begun && all.all { now - (it.active ?: startedAt) > idleMs } -> "idle"
      else -> return
    }
    stop()
    ended = end
  }

  fun looked(q: Track) {
    q.nextCheck = now + CHECK_MS
  }

  fun forget() {
    if (recording) ended = "lost"
    recording = false
    tracks.clear()
  }
}

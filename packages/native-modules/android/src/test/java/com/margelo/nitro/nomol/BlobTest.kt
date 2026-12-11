package com.margelo.nitro.nomol

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private const val W = 200
private const val H = 120
private const val STEP_MS = 100.0

class BlobTest {
  /** A person: a dark box 20 × 40, its left edge at `x`. */
  private class Person(
    val x: Int,
    val y: Int = 60,
  )

  private fun picture(people: List<Person>): FloatArray {
    val rgb = FloatArray(W * H * 3) { 120f + (it / 3 * 7919 % 23) }
    for (p in people) {
      for (y in p.y until p.y + 40) {
        for (x in maxOf(p.x, 0) until minOf(p.x + 20, W)) {
          val i = (y * W + x) * 3
          rgb[i] = 150f
          rgb[i + 1] = 20f
          rgb[i + 2] = 30f
        }
      }
    }
    return rgb
  }

  private val scene = Background(W, H)
  private val recorder = BlobRecorder(W, H)
  private var t = 0.0

  private fun frame(
    vararg people: Person,
    upright: Boolean = true,
  ): List<Blob> {
    t += STEP_MS
    val rgb = picture(people.toList())
    scene.prepare(rgb)
    scene.learn(rgb, 0.1f, people.map { intArrayOf(it.x - 4, it.y - 4, it.x + 24, it.y + 44) })
    val blobs = scene.blobs(rgb, 0.1f, false, t)
    recorder.step(t, blobs, scene::loosen)
    recorder.due()?.let {
      recorder.looked(it)
      recorder.checked(it.id, if (people.isEmpty()) 0 else 1, upright)
    }
    return blobs
  }

  private fun empty() = repeat(20) { frame() }

  @Test
  fun `finds a person against the learned background`() {
    empty()
    val blobs = frame(Person(50))
    assertEquals(1, blobs.size)
    assertEquals(60f, blobs[0].cx, 4f)
  }

  @Test
  fun `records someone until they have stood for a while`() {
    empty()
    frame(Person(10))
    assertTrue(recorder.start(20f, 80f, 2500.0, false))
    for (i in 1..20) frame(Person(10 + i * 7), upright = false)
    assertTrue(recorder.recording)
    var waited = 0
    while (recorder.recording && waited < 100) {
      frame(Person(150))
      waited++
    }
    assertEquals("idle", recorder.takeEnded())
    assertEquals(28.0, waited.toDouble(), 8.0)
  }

  @Test
  fun `waits for the first element`() {
    empty()
    frame(Person(50))
    recorder.start(60f, 80f, 2500.0, false)
    repeat(80) { frame(Person(50)) }
    assertTrue(recorder.recording)
  }

  @Test
  fun `ends when they leave the picture`() {
    empty()
    frame(Person(50))
    recorder.start(60f, 80f, 6000.0, false)
    repeat(40) { frame() }
    assertFalse(recorder.recording)
    assertEquals("lost", recorder.takeEnded())
  }

  @Test
  fun `passing someone doesn't record them`() {
    empty()
    repeat(10) { frame(Person(10), Person(90)) }
    recorder.start(20f, 80f, 6000.0, false)
    for (i in 1..20) frame(Person(10 + i * 8), Person(90))
    assertEquals(1, recorder.recorded.size)
    assertTrue(recorder.recorded[0].blob.cx > 150)
  }

  @Test
  fun `doesn't start where nobody is`() {
    empty()
    frame(Person(50))
    assertFalse(recorder.start(150f, 20f, 6000.0, false))
  }
}

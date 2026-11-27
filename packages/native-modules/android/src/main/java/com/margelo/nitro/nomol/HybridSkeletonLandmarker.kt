package com.margelo.nitro.nomol

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.os.Build
import androidx.annotation.Keep
import com.facebook.proguard.annotations.DoNotStrip
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.margelo.nitro.core.Promise

/**
 * MediaPipe heavy in IMAGE mode or RTMPose-m on the frames of a clip's video, for the replay
 * skeleton: decodes a frame and cuts a turned square out of it, like the web app's skeleton
 * worker draws it on a canvas. Runs on Nitro's background threads; which views to try is
 * decided in core.
 */
@Keep
@DoNotStrip
class HybridSkeletonLandmarker : HybridSkeletonLandmarkerSpec() {
  /** Calls come one after the other from JS, but on whichever background thread is free. */
  private val lock = Any()
  private var landmarker: Landmarker? = null
  private var rtmPose: RtmPose? = null
  private var retriever: MediaMetadataRetriever? = null
  private var frameCount = 0
  private var rotation = 0
  private var encodedLandscape = true

  /** Frames decoded together (`BATCH`), by index; `frame` is the one read. */
  private val decoded = HashMap<Int, Bitmap>()
  private var frame: Bitmap? = null
  private val view = Bitmap.createBitmap(VIEW_SIZE, VIEW_SIZE, Bitmap.Config.ARGB_8888)
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG)

  override fun load(model: SkeletonModel): Promise<Unit> =
    Promise.async {
      val createdLandmarker = if (model == SkeletonModel.MEDIAPIPE) Landmarker("heavy", RunningMode.IMAGE) else null
      val createdRtmPose = if (model == SkeletonModel.RTMPOSE) RtmPose() else null
      synchronized(lock) {
        closeModels()
        landmarker = createdLandmarker
        rtmPose = createdRtmPose
      }
    }

  override fun openVideo(path: String): Promise<VideoFrames> =
    Promise.async {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) throw Error("Decoding frames needs Android 9")
      val times = frameTimes(path)
      val opened = MediaMetadataRetriever()
      try {
        opened.setDataSource(path)
        val count = opened.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)?.toIntOrNull()
        // Frames are read by index, their times come from the extractor: both must count alike.
        if (count != times.size) throw Error("$path: $count frames but ${times.size} samples")
        val width = opened.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)!!.toInt()
        val height = opened.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)!!.toInt()
        val turn = opened.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
        synchronized(lock) {
          closeVideo()
          retriever = opened
          frameCount = count
          rotation = turn
          encodedLandscape = width > height
        }
        val sideways = turn % 180 != 0
        VideoFrames(
          (if (sideways) height else width).toDouble(),
          (if (sideways) width else height).toDouble(),
          times,
        )
      } catch (error: Throwable) {
        opened.release()
        throw error
      }
    }

  override fun readFrame(index: Double): Promise<Unit> =
    Promise.async {
      synchronized(lock) {
        val i = index.toInt()
        if (i !in decoded) decodeFrom(i)
        frame = decoded[i] ?: throw Error("No frame $i")
      }
    }

  override fun detect(
    centerX: Double,
    centerY: Double,
    size: Double,
    angle: Double,
  ): Promise<DoubleArray> =
    Promise.async {
      synchronized(lock) {
        val frame = frame ?: throw Error("No frame read")
        rtmPose?.let { return@async it.detect(frame, centerX, centerY, size, angle) }
        val landmarker = landmarker ?: throw Error("Model not loaded")
        val scale = (VIEW_SIZE / size).toFloat()
        // Same transform as the web worker's canvas: the frame turned by -angle around the
        // view's centre, scaled so the view fills VIEW_SIZE; black outside the frame.
        val matrix =
          Matrix().apply {
            postTranslate(-centerX.toFloat(), -centerY.toFloat())
            postRotate(Math.toDegrees(-angle).toFloat())
            postScale(scale, scale)
            postTranslate(VIEW_SIZE / 2f, VIEW_SIZE / 2f)
          }
        val canvas = Canvas(view)
        canvas.drawColor(Color.BLACK)
        canvas.drawBitmap(frame, matrix, paint)
        flatten(landmarker.run { it.detect(BitmapImageBuilder(view).build()) }.landmarks())
      }
    }

  override fun dispose() {
    super.dispose()
    synchronized(lock) {
      closeModels()
      closeVideo()
    }
  }

  /**
   * Decodes `BATCH` frames from `start` in one go: the retriever decodes from the keyframe
   * before each request (every 0.5 s), so single frames would decode most of them repeatedly.
   */
  private fun decodeFrom(start: Int) {
    val retriever = retriever ?: throw Error("No video open")
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) throw Error("Decoding frames needs Android 9")
    recycleDecoded()
    retriever.getFramesAtIndex(start, minOf(BATCH, frameCount - start)).forEachIndexed { k, bitmap ->
      decoded[start + k] = upright(bitmap)
    }
  }

  /** The clip's poses are upright; the recorder stores the camera's turn as the MP4's rotation. */
  private fun upright(bitmap: Bitmap): Bitmap {
    val asEncoded = (bitmap.width > bitmap.height) == encodedLandscape
    if (rotation % 180 == 0 || !asEncoded) return bitmap
    val turned =
      Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, Matrix().apply { postRotate(rotation.toFloat()) }, true)
    bitmap.recycle()
    return turned
  }

  /** Presentation times of the video track, in ms from the first frame. */
  private fun frameTimes(path: String): DoubleArray {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(path)
      val track =
        (0 until extractor.trackCount).firstOrNull {
          extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true
        } ?: throw Error("$path has no video")
      extractor.selectTrack(track)
      val times = mutableListOf<Long>()
      while (extractor.sampleTime >= 0) {
        times.add(extractor.sampleTime)
        extractor.advance()
      }
      times.sort()
      val first = times.firstOrNull() ?: 0L
      return DoubleArray(times.size) { (times[it] - first) / 1000.0 }
    } finally {
      extractor.release()
    }
  }

  private fun recycleDecoded() {
    frame = null
    decoded.values.forEach { it.recycle() }
    decoded.clear()
  }

  private fun closeVideo() {
    recycleDecoded()
    retriever?.release()
    retriever = null
  }

  private fun closeModels() {
    landmarker?.close()
    landmarker = null
    rtmPose?.close()
    rtmPose = null
  }

  companion object {
    /** Side of the turned view handed to MediaPipe, as in the web app. */
    private const val VIEW_SIZE = 512

    /** Frames decoded at once; ~6 MB each at 1440×1080. */
    private const val BATCH = 8
  }
}

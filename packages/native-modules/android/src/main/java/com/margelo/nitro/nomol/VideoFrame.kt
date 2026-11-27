package com.margelo.nitro.nomol

import android.graphics.Bitmap
import android.graphics.Matrix

/**
 * A decoded frame of a clip turned upright: the recorder stores the camera's turn as the MP4's
 * rotation. `MediaMetadataRetriever` hands frames back as encoded, so the frame is turned unless
 * its shape shows it already is (`encodedLandscape`: the video's stored width > height).
 */
internal fun uprightFrame(
  bitmap: Bitmap,
  rotation: Int,
  encodedLandscape: Boolean,
): Bitmap {
  val asEncoded = (bitmap.width > bitmap.height) == encodedLandscape
  if (rotation % 180 == 0 || !asEncoded) return bitmap
  val turned =
    Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, Matrix().apply { postRotate(rotation.toFloat()) }, true)
  bitmap.recycle()
  return turned
}

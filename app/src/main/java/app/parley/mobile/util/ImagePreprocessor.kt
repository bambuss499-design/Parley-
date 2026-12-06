package app.parley.mobile.util

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

object ImagePreprocessor {
    private const val MAX_EDGE_PX = 672

    suspend fun normalizeUriToAppFile(
        context: Context,
        uri: Uri
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val imagesDir = File(context.filesDir, "images").apply { mkdirs() }
            val outFile = File(imagesDir, "img_${System.currentTimeMillis()}_${(1000..9999).random()}.jpg")

            val source = ImageDecoder.createSource(context.contentResolver, uri)
            val bitmap = ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val w = info.size.width
                val h = info.size.height
                val maxDim = max(w, h)
                if (maxDim > MAX_EDGE_PX && maxDim > 0) {
                    val scale = MAX_EDGE_PX.toFloat() / maxDim.toFloat()
                    val targetW = (w * scale).roundToInt().coerceAtLeast(1)
                    val targetH = (h * scale).roundToInt().coerceAtLeast(1)
                    decoder.setTargetSize(targetW, targetH)
                }
            }

            FileOutputStream(outFile).use { fos ->
                bitmap.compress(Bitmap.CompressFormat.JPEG, 90, fos)
                fos.flush()
            }
            bitmap.recycle()
            outFile.absolutePath
        }
    }
}

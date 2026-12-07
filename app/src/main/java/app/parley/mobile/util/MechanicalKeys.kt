package app.parley.mobile.util

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import java.io.File
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin
import kotlin.random.Random

/** Small, locally synthesised keycap clicks. No audio files are downloaded and
 * nothing is recorded. The user turns this off in Settings; failures are silent. */
class MechanicalKeys(context: Context) {
    private val pool = SoundPool.Builder()
        .setMaxStreams(4)
        .setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        )
        .build()
    private val ids = IntArray(4) { 0 }
    @Volatile var enabled: Boolean = false
    private var lastPlayed = 0L

    init {
        try {
            val directory = File(context.cacheDir, "parley-key-sounds").apply { mkdirs() }
            repeat(4) { variant ->
                val file = File(directory, "key-$variant.wav")
                if (!file.exists() || file.length() < 200) file.writeBytes(synthesise(variant))
                ids[variant] = pool.load(file.absolutePath, 1)
            }
        } catch (_: Exception) { /* Sound is optional. */ }
    }

    /** At most one click every 28 ms so a long generation sounds brisk, not noisy. */
    fun click(ai: Boolean = false) {
        if (!enabled) return
        val now = System.currentTimeMillis()
        if (now - lastPlayed < if (ai) 55 else 26) return
        lastPlayed = now
        try {
            val variant = Random.nextInt(ids.size)
            val id = ids[variant]
            if (id == 0) return
            pool.play(id, if (ai) 0.30f else 0.5f, if (ai) 0.30f else 0.5f, 1, 0, 0.94f + Random.nextFloat() * 0.12f)
        } catch (_: Exception) { /* Never interrupt typing. */ }
    }

    fun release() { try { pool.release() } catch (_: Exception) { } }

    private fun synthesise(variant: Int): ByteArray {
        val rate = 22_050
        val samples = (rate * 0.055).toInt()
        val pcm = ByteArray(samples * 2)
        val tone = 2100.0 + variant * 260.0
        var seed = 17 + variant * 31
        for (i in 0 until samples) {
            seed = seed * 1_103_515_245 + 12_345
            val noise = ((seed ushr 16) and 0x7fff) / 16384.0 - 1.0
            val t = i.toDouble() / rate
            val envelope = exp(-t * 85.0)
            val body = sin(2 * PI * tone * t) * 0.45 + sin(2 * PI * (tone * 1.62) * t) * 0.2 + noise * 0.55
            val value = (body * envelope * 0.7 * Short.MAX_VALUE).toInt()
                .coerceIn(-32768, 32767)
            pcm[i * 2] = (value and 0xff).toByte()
            pcm[i * 2 + 1] = ((value shr 8) and 0xff).toByte()
        }
        val header = ByteArray(44)
        fun putInt(offset: Int, value: Int) {
            header[offset] = (value and 0xff).toByte()
            header[offset + 1] = ((value shr 8) and 0xff).toByte()
            header[offset + 2] = ((value shr 16) and 0xff).toByte()
            header[offset + 3] = ((value shr 24) and 0xff).toByte()
        }
        fun putShort(offset: Int, value: Int) {
            header[offset] = (value and 0xff).toByte()
            header[offset + 1] = ((value shr 8) and 0xff).toByte()
        }
        "RIFF".toByteArray().copyInto(header, 0)
        putInt(4, 36 + pcm.size)
        "WAVE".toByteArray().copyInto(header, 8)
        "fmt ".toByteArray().copyInto(header, 12)
        putInt(16, 16)
        putShort(20, 1)
        putShort(22, 1)
        putInt(24, rate)
        putInt(28, rate * 2)
        putShort(32, 2)
        putShort(34, 16)
        "data".toByteArray().copyInto(header, 36)
        putInt(40, pcm.size)
        val output = ByteArray(header.size + pcm.size)
        header.copyInto(output, 0)
        pcm.copyInto(output, header.size)
        return output
    }
}

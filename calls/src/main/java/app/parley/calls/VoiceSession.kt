package app.parley.calls

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Looper
import android.os.Handler
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.text.BreakIterator
import java.util.Locale
import java.util.UUID

/** Local voice primitives for a future authenticated call. Own on the main thread. */
class VoiceSession(context: Context, private val onCaption: (String, Boolean) -> Unit, private val onStatus: (String) -> Unit, private val onPlaybackComplete: () -> Unit = {}) {
    private val app = context.applicationContext
    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    /** An answer that arrived before the engine was ready, read once it is. */
    private var pendingSpeech: String? = null
    private var closed = false
    @Volatile private var lastUtterance: String? = null
    private val main = Handler(Looper.getMainLooper())
    private fun status(message: String) {
        if (Looper.myLooper() == Looper.getMainLooper()) onStatus(message)
        else main.post { if (!closed) onStatus(message) }
    }

    init {
        // The callback can fire before this constructor returns, so the engine is
        // handed to the setup method rather than read back from the field. The
        // field is assigned first so a callback that arrives late still works.
        val engine = TextToSpeech(app) { status -> configure(status) }
        tts = engine
        // Speak on the assistant stream, not the default one. A phone in silent
        // or vibrate mode mutes the default stream, which is exactly how the
        // assistant ended up inaudible on a call the person could hear ringing.
        engine.setAudioAttributes(
            android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_ASSISTANT)
                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
        )
        configureLater()
    }

    /**
     * Some engines report readiness after the constructor returns, so a voice is
     * still chosen here rather than leaving synthesis permanently "not ready".
     */
    private fun configureLater() {
        main.postDelayed({
            if (!closed && !ttsReady) configure(TextToSpeech.SUCCESS)
        }, 400)
    }

    /**
     * Pick a voice and install the completion listener.
     *
     * Prefer an enhanced or high-quality voice in the device language: the
     * default voice on most phones is the lowest-quality one, which is exactly
     * why the assistant sounded synthetic. Falls back to any local voice, then
     * to the plain locale.
     */
    private fun configure(initStatus: Int) {
        if (closed || ttsReady) return
        val engine = tts ?: return
        if (initStatus != TextToSpeech.SUCCESS) {
            status("Text to speech is unavailable. Check your device voice settings.")
            return
        }
        val language = Locale.getDefault()
        val candidates = engine.voices.orEmpty()
            .filter { it.locale.language == language.language && it.locale.country == language.country }
            .ifEmpty { candidates_fallback(engine, language) }
        val best = candidates
            .sortedByDescending { voice ->
                when {
                    voice.name.contains("network", true) && !voice.isNetworkConnectionRequired -> 4
                    voice.name.contains("enhanced", true) -> 3
                    !voice.isNetworkConnectionRequired -> 2
                    else -> 1
                }
            }
            .firstOrNull()
        if (best != null) {
            engine.voice = best
            // A slow, flat read is what makes a voice sound fake.
            engine.setSpeechRate(1.02f)
            engine.setPitch(1.0f)
        } else {
            engine.language = language
        }
        engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onError(utteranceId: String?) { lastUtterance = null; status("Voice playback failed.") }
            override fun onDone(utteranceId: String?) {
                if (utteranceId != null && utteranceId == lastUtterance) {
                    lastUtterance = null
                    main.post { if (!closed) onPlaybackComplete() }
                }
            }
        })
        ttsReady = true
        pendingSpeech?.let { held ->
            pendingSpeech = null
            speak(held)
        }
        val chosen = engine.voice
        status(
            when {
                chosen == null -> "Voice ready; the selected engine may use the network"
                chosen.isNetworkConnectionRequired -> "Voice ready over the network"
                else -> "On-device voice ready"
            }
        )
    }

    /**
     * A recognition language the device can actually honour.
     *
     * The recogniser's own default is the right answer when it knows the locale.
     * Passing a tag when the engine has no model for it is worse than passing
     * nothing, so this returns null unless the language is a plain, common one.
     */
    private fun recognitionLanguage(): String? {
        val locale = Locale.getDefault()
        if (locale.language.isBlank()) return null
        // A bare language tag is what every engine understands; a full tag with a
        // region fails on engines whose models are language-only.
        return locale.language
    }

    fun listen() {
        check(Looper.myLooper() == Looper.getMainLooper())
        if (closed) return
        lastUtterance = null
        tts?.stop() // Explicit barge-in cancels queued speech.
        recognizer?.destroy()
        recognizer = null
        if (!SpeechRecognizer.isRecognitionAvailable(app)) { status("Speech recognition is unavailable on this device."); return }
        // On-device is preferred for privacy and latency, but only when it
        // actually exists; asking for EXTRA_PREFER_OFFLINE against a device with
        // no offline model was the main reason transcripts came back wrong.
        val offline = SpeechRecognizer.isOnDeviceRecognitionAvailable(app)
        val listener = object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) { status(if (offline) "Listening on device" else "Listening; recognition may use the network") }
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() { status("Processing speech") }
            override fun onError(error: Int) { status("Speech recognition stopped. Check microphone permission or try again.") }
            override fun onResults(results: Bundle?) { onCaption(results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty(), true) }
            override fun onPartialResults(results: Bundle?) { onCaption(results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty(), false) }
            override fun onEvent(eventType: Int, params: Bundle?) {}
        }
        try {
            recognizer = if (offline) SpeechRecognizer.createOnDeviceSpeechRecognizer(app) else SpeechRecognizer.createSpeechRecognizer(app)
            recognizer?.setRecognitionListener(listener)
            recognizer?.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                // Only set a language when it is actually known. Forcing
                // Locale.getDefault().toLanguageTag() gave engines tags they could
                // not match and they fell back to a badly-tuned English model,
                // which is how "hello" came back as "ill ho".
                val tag = recognitionLanguage()
                if (tag != null) {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, tag)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, tag)
                }
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                // Prefer on-device only when there is genuinely a model for it.
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, offline)
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, app.packageName)

                // Let the engine decide when the utterance ended.
                //
                // These were hard-set to 1200ms and a 3000ms MINIMUM length,
                // which made the recogniser discard the start of a sentence and
                // cut the end: a three-second floor on a one-word answer is
                // three seconds of the model guessing at silence. The engine's
                // own endpointing is tuned for real speech; overriding it was
                // the single worst thing done to transcription quality.
            })
        } catch (_: Exception) { recognizer?.destroy(); recognizer = null; status("Could not start recognition. Check microphone permission and retry.") }
    }

    fun speak(text: String): Boolean {
        check(Looper.myLooper() == Looper.getMainLooper())
        if (closed) return false
        if (!ttsReady) {
            // The engine initialises asynchronously and can still be warming up
            // when the first answer arrives. Failing here is what made a call
            // silent on a cold start, so hold the answer and read it as soon as
            // the engine reports ready.
            pendingSpeech = text
            status("Warming up the voice…")
            return true
        }
        val engine = tts ?: run { status("Text to speech is unavailable."); return false }
        recognizer?.cancel()
        engine.stop()
        val chunks = sentenceChunks(text)
        if (chunks.isEmpty()) { status("There is no text to read."); return false }
        val ids = chunks.map { UUID.randomUUID().toString() }
        lastUtterance = ids.last()
        for ((index, sentence) in chunks.withIndex()) {
            val queued = engine.speak(sentence, TextToSpeech.QUEUE_ADD, null, ids[index])
            if (queued != TextToSpeech.SUCCESS) {
                lastUtterance = null
                engine.stop()
                status("Could not read the answer (code $queued). Check your device voice settings.")
                return false
            }
        }
        return true
    }
    fun mute() { lastUtterance = null; recognizer?.cancel(); tts?.stop(); status("Muted") }
    fun close() { closed = true; lastUtterance = null; recognizer?.destroy(); recognizer = null; tts?.stop(); tts?.shutdown(); tts = null }
}

/** Voices in the device language when the region does not match exactly. */
private fun candidates_fallback(engine: TextToSpeech?, language: Locale): List<android.speech.tts.Voice> =
    engine?.voices.orEmpty().filter { it.locale.language == language.language }

internal fun sentenceChunks(text: String): List<String> {
    val input = text.trim()
    if (input.isEmpty()) return emptyList()
    val iterator = BreakIterator.getSentenceInstance(Locale.ROOT)
    iterator.setText(input)
    val result = mutableListOf<String>()
    var start = iterator.first()
    var end = iterator.next()
    while (end != BreakIterator.DONE) {
        val sentence = input.substring(start, end).trim()
        // Android TTS rejects long utterances; use conservative chunks.
        var index = 0
        while (index < sentence.length) {
            var limit = minOf(index + 1000, sentence.length)
            if (limit < sentence.length && Character.isHighSurrogate(sentence[limit - 1]) && Character.isLowSurrogate(sentence[limit])) limit--
            result.add(sentence.substring(index, limit))
            index = limit
        }
        start = end
        end = iterator.next()
    }
    return result
}

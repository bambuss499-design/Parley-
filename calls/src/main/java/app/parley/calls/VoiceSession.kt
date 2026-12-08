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
    private var closed = false
    @Volatile private var lastUtterance: String? = null
    private val main = Handler(Looper.getMainLooper())
    private fun status(message: String) {
        if (Looper.myLooper() == Looper.getMainLooper()) onStatus(message)
        else main.post { if (!closed) onStatus(message) }
    }

    init {
        tts = TextToSpeech(app) { status ->
            if (!closed && status == TextToSpeech.SUCCESS) {
                val engine = tts
                // Prefer an enhanced/network-quality voice in the device
                // language: the default voice on most phones is the low-quality
                // one, which is why the assistant sounded robotic. Falls back to
                // any local voice, then to the plain locale.
                val language = Locale.getDefault()
                val candidates = engine?.voices.orEmpty()
                    .filter { it.locale.language == language.language && it.locale.country == language.country }
                    .ifEmpty { candidates_fallback(engine, language) }
                val best = candidates
                    .sortedByDescending { voice ->
                        // Higher quality names score higher; a network voice is
                        // only chosen when the device asks for it explicitly.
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
                } else engine.language = language
                engine?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {}
                    override fun onError(utteranceId: String?) { lastUtterance = null; status("Voice playback failed.") }
                    override fun onDone(utteranceId: String?) {
                        if (utteranceId != null && utteranceId == lastUtterance) {
                            lastUtterance = null
                            main.post { if (!closed) onPlaybackComplete() }
                        }
                    }
                })
                ttsReady = engine != null
                status(if (local != null) "On-device voice ready" else "Voice ready; the selected engine may use the network")
            } else if (!closed) status("Text to speech is unavailable. Check your device voice settings.")
        }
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
                // An explicit language is what stops short answers being
                // transcribed into the wrong language. The recogniser defaults
                // to the device locale only when this is absent, and several
                // engines then fall back to English regardless.
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, Locale.getDefault().toLanguageTag())
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                // More candidates means a better pick for short utterances, which
                // is most of what a spoken call is made of.
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, offline)
                // Free-form dictation: punctuation and no time limit.
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, app.packageName)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 3000L)
            })
        } catch (_: Exception) { recognizer?.destroy(); recognizer = null; status("Could not start recognition. Check microphone permission and retry.") }
    }

    fun speak(text: String): Boolean {
        check(Looper.myLooper() == Looper.getMainLooper())
        if (!ttsReady || closed) { status("Text to speech is not ready."); return false }
        recognizer?.cancel()
        tts?.stop()
        val chunks = sentenceChunks(text)
        if (chunks.isEmpty()) { status("There is no text to read."); return false }
        val ids = chunks.map { UUID.randomUUID().toString() }
        lastUtterance = ids.last()
        for ((index, sentence) in chunks.withIndex()) {
            if (tts?.speak(sentence, TextToSpeech.QUEUE_ADD, null, ids[index]) != TextToSpeech.SUCCESS) {
                lastUtterance = null; tts?.stop(); status("Could not read the answer. Check your device voice settings."); return false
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

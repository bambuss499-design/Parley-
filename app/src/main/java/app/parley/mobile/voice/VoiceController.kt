package app.parley.mobile.voice

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.util.Locale
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger

enum class VoiceOrbState {
    IDLE,
    LISTENING,
    THINKING,
    SPEAKING,
    ERROR
}

data class VoiceUiState(
    val orbState: VoiceOrbState = VoiceOrbState.IDLE,
    val partialTranscript: String = "",
    val rmsLevel: Float = 0f,
    val statusNote: String = "Tap orb to speak",
    val isOfflineRecognizer: Boolean = false,
    val ttsReady: Boolean = false
)

class VoiceController(
    private val context: Context,
    private val onFinalTranscript: (String) -> Unit,
    private val onAllSpeechFinished: () -> Unit
) {
    private val mainScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private val _state = MutableStateFlow(VoiceUiState())
    val state: StateFlow<VoiceUiState> = _state.asStateFlow()

    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    private val pendingUtterances = AtomicInteger(0)
    private var spokenCharsCount = 0
    private var currentPitch = 1.0f
    private var currentRate = 1.04f

    init {
        initTts()
    }

    private fun initTts() {
        tts = TextToSpeech(context.applicationContext) { status ->
            mainScope.launch {
                if (status == TextToSpeech.SUCCESS) {
                    val res = tts?.setLanguage(Locale.getDefault())
                    ttsReady = res != TextToSpeech.LANG_MISSING_DATA &&
                        res != TextToSpeech.LANG_NOT_SUPPORTED
                    if (!ttsReady) {
                        tts?.setLanguage(Locale.US)
                        ttsReady = true
                    }
                    tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {
                            mainScope.launch {
                                _state.value = _state.value.copy(
                                    orbState = VoiceOrbState.SPEAKING,
                                    statusNote = "Speaking locally..."
                                )
                            }
                        }

                        override fun onDone(utteranceId: String?) {
                            val remaining = pendingUtterances.decrementAndGet().coerceAtLeast(0)
                            if (remaining == 0) {
                                mainScope.launch {
                                    if (_state.value.orbState == VoiceOrbState.SPEAKING) {
                                        _state.value = _state.value.copy(
                                            orbState = VoiceOrbState.IDLE,
                                            statusNote = "Tap orb to speak"
                                        )
                                    }
                                    onAllSpeechFinished()
                                }
                            }
                        }

                        override fun onError(utteranceId: String?, errorCode: Int) {
                            pendingUtterances.set(0)
                            mainScope.launch {
                                _state.value = _state.value.copy(
                                    orbState = VoiceOrbState.IDLE,
                                    statusNote = "Tap orb to speak"
                                )
                            }
                        }

                        @Deprecated("Deprecated in Java")
                        override fun onError(utteranceId: String?) {
                            onError(utteranceId, -1)
                        }
                    })
                }
                _state.value = _state.value.copy(ttsReady = ttsReady)
            }
        }
    }

    fun setVoiceProfile(pitch: Float, rate: Float) {
        currentPitch = pitch.coerceIn(0.65f, 1.45f)
        currentRate = rate.coerceIn(0.70f, 1.50f)
        tts?.setPitch(currentPitch)
        tts?.setSpeechRate(currentRate)
    }

    fun startListening() {
        mainScope.launch {
            stopSpeakingOnly()
            destroyRecognizer()

            if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                _state.value = _state.value.copy(
                    orbState = VoiceOrbState.ERROR,
                    statusNote = "No speech recognition service found on device"
                )
                return@launch
            }

            val useOnDevice = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

            recognizer = if (useOnDevice) {
                SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            } else {
                SpeechRecognizer.createSpeechRecognizer(context)
            }

            recognizer?.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    _state.value = _state.value.copy(
                        orbState = VoiceOrbState.LISTENING,
                        partialTranscript = "",
                        isOfflineRecognizer = useOnDevice,
                        statusNote = if (useOnDevice) "Listening (On-Device)..." else "Listening..."
                    )
                }

                override fun onBeginningOfSpeech() = Unit

                override fun onRmsChanged(rmsdB: Float) {
                    val normalized = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f)
                    _state.value = _state.value.copy(rmsLevel = normalized)
                }

                override fun onBufferReceived(buffer: ByteArray?) = Unit

                override fun onEndOfSpeech() {
                    _state.value = _state.value.copy(
                        rmsLevel = 0f,
                        statusNote = "Processing voice..."
                    )
                }

                override fun onError(error: Int) {
                    val message = when (error) {
                        SpeechRecognizer.ERROR_NO_MATCH -> "Didn't catch that — tap to retry"
                        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech detected"
                        SpeechRecognizer.ERROR_AUDIO -> "Microphone error"
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission needed"
                        SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE,
                        SpeechRecognizer.ERROR_NETWORK -> "Download device offline speech pack or retry"
                        else -> "Voice input paused ($error)"
                    }
                    _state.value = _state.value.copy(
                        orbState = VoiceOrbState.IDLE,
                        rmsLevel = 0f,
                        statusNote = message
                    )
                }

                override fun onResults(results: Bundle?) {
                    val text = results
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        ?.trim()
                        .orEmpty()
                    _state.value = _state.value.copy(
                        partialTranscript = text,
                        rmsLevel = 0f
                    )
                    if (text.isNotEmpty()) {
                        _state.value = _state.value.copy(
                            orbState = VoiceOrbState.THINKING,
                            statusNote = "Thinking locally..."
                        )
                        onFinalTranscript(text)
                    } else {
                        _state.value = _state.value.copy(
                            orbState = VoiceOrbState.IDLE,
                            statusNote = "Tap orb to speak"
                        )
                    }
                }

                override fun onPartialResults(partialResults: Bundle?) {
                    val partial = partialResults
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        .orEmpty()
                    if (partial.isNotBlank()) {
                        _state.value = _state.value.copy(partialTranscript = partial)
                    }
                }

                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                )
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
            }
            recognizer?.startListening(intent)
        }
    }

    fun stopListening() {
        mainScope.launch {
            recognizer?.stopListening()
            _state.value = _state.value.copy(
                orbState = VoiceOrbState.IDLE,
                rmsLevel = 0f,
                statusNote = "Tap orb to speak"
            )
        }
    }

    fun markThinking() {
        _state.value = _state.value.copy(
            orbState = VoiceOrbState.THINKING,
            statusNote = "Generating locally..."
        )
    }

    fun resetSpeechBuffer() {
        spokenCharsCount = 0
        pendingUtterances.set(0)
        tts?.stop()
    }

    fun feedStreamingSpeech(sanitizedVisibleText: String, isFinal: Boolean) {
        if (!ttsReady) return
        if (sanitizedVisibleText.length <= spokenCharsCount) {
            if (isFinal && pendingUtterances.get() == 0) {
                mainScope.launch {
                    _state.value = _state.value.copy(
                        orbState = VoiceOrbState.IDLE,
                        statusNote = "Tap orb to speak"
                    )
                    onAllSpeechFinished()
                }
            }
            return
        }

        val unspoken = sanitizedVisibleText.substring(spokenCharsCount)
        if (!isFinal) {
            val boundary = findSentenceBoundary(unspoken)
            if (boundary > 0) {
                val chunk = unspoken.substring(0, boundary).trim()
                spokenCharsCount += boundary
                enqueueTtsChunk(chunk)
            }
        } else {
            val remaining = unspoken.trim()
            spokenCharsCount = sanitizedVisibleText.length
            if (remaining.isNotEmpty()) {
                enqueueTtsChunk(remaining)
            } else if (pendingUtterances.get() == 0) {
                mainScope.launch {
                    _state.value = _state.value.copy(
                        orbState = VoiceOrbState.IDLE,
                        statusNote = "Tap orb to speak"
                    )
                    onAllSpeechFinished()
                }
            }
        }
    }

    private fun findSentenceBoundary(text: String): Int {
        for (i in text.indices) {
            val ch = text[i]
            if ((ch == '.' || ch == '!' || ch == '?' || ch == '\n') && i >= 18) {
                return i + 1
            }
        }
        return -1
    }

    private fun enqueueTtsChunk(chunk: String) {
        if (chunk.isBlank()) return
        tts?.setPitch(currentPitch)
        tts?.setSpeechRate(currentRate)
        pendingUtterances.incrementAndGet()
        tts?.speak(chunk, TextToSpeech.QUEUE_ADD, null, UUID.randomUUID().toString())
    }

    fun stopSpeakingOnly() {
        pendingUtterances.set(0)
        spokenCharsCount = 0
        tts?.stop()
        if (_state.value.orbState == VoiceOrbState.SPEAKING) {
            _state.value = _state.value.copy(
                orbState = VoiceOrbState.IDLE,
                statusNote = "Tap orb to speak"
            )
        }
    }

    fun stopAll() {
        stopSpeakingOnly()
        mainScope.launch {
            destroyRecognizer()
            _state.value = _state.value.copy(
                orbState = VoiceOrbState.IDLE,
                partialTranscript = "",
                rmsLevel = 0f,
                statusNote = "Tap orb to speak"
            )
        }
    }

    private fun destroyRecognizer() {
        runCatching {
            recognizer?.cancel()
            recognizer?.destroy()
        }
        recognizer = null
    }

    fun release() {
        stopAll()
        runCatching {
            tts?.stop()
            tts?.shutdown()
        }
        tts = null
        mainScope.cancel()
    }
}

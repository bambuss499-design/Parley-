package app.parley.mobile.engine

import android.app.ActivityManager
import android.content.Context
import app.parley.mobile.model.ChatMessage
import app.parley.mobile.model.EnginePhase
import app.parley.mobile.model.EngineStatus
import app.parley.mobile.model.LocalModelSpec
import app.parley.mobile.model.PersonalityPreset
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.Executors
import kotlinx.coroutines.asCoroutineDispatcher

class LocalAiEngine(private val appContext: Context) {
    private val inferenceDispatcher: CoroutineDispatcher =
        Executors.newSingleThreadExecutor { runnable ->
            Thread(runnable, "Parley-LlamaEngine").apply {
                priority = Thread.NORM_PRIORITY + 1
            }
        }.asCoroutineDispatcher()

    private val _status = MutableStateFlow(EngineStatus())
    val status: StateFlow<EngineStatus> = _status.asStateFlow()

    @Volatile
    private var backendInitialized = false

    private var activeConversationId: Long = -1L
    private var activePersonalityId: String = ""
    private var activeThinkingFlag: Boolean = false
    private var loadedModelSpec: LocalModelSpec? = null

    fun recommendedThreadCount(): Int {
        val cores = Runtime.getRuntime().availableProcessors().coerceAtLeast(2)
        // Galaxy A56 Exynos 1580 has 8 cores (1x A720 + 3x A720 + 4x A520); 4-6 threads avoids efficiency-core contention
        return when {
            cores >= 8 -> 4
            cores >= 6 -> 4
            else -> (cores - 1).coerceAtLeast(2)
        }
    }

    fun deviceRamGb(): Float {
        val am = appContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val info = ActivityManager.MemoryInfo()
        am.getMemoryInfo(info)
        return info.totalMem / (1024f * 1024f * 1024f)
    }

    fun recommendedContextSize(): Int {
        val ramGb = deviceRamGb()
        return when {
            ramGb >= 10f -> 6144
            ramGb >= 7f -> 4096
            else -> 2048
        }
    }

    private fun ensureBackendInit() {
        if (!backendInitialized) {
            LlamaNative.nativeInit(appContext.applicationInfo.nativeLibraryDir)
            backendInitialized = true
        }
    }

    suspend fun loadModel(
        spec: LocalModelSpec,
        modelFile: File,
        mmprojFile: File?,
        nCtx: Int,
        nThreads: Int,
        personality: PersonalityPreset,
        history: List<ChatMessage>,
        conversationId: Long,
        enableThinking: Boolean
    ): Result<Unit> = withContext(inferenceDispatcher) {
        runCatching {
            _status.value = EngineStatus(
                phase = EnginePhase.LOADING,
                loadedModelId = spec.id,
                loadedModelName = spec.name,
                message = "Loading ${spec.name} onto device RAM..."
            )

            ensureBackendInit()

            if (!modelFile.exists() || modelFile.length() < 1024L) {
                error("Model file is missing or incomplete: ${modelFile.name}")
            }

            val validMmprojPath = mmprojFile
                ?.takeIf { it.exists() && it.length() > 1024L }
                ?.absolutePath

            val rc = LlamaNative.nativeLoadModel(
                modelPath = modelFile.absolutePath,
                mmprojPath = validMmprojPath,
                nCtx = nCtx,
                nThreads = nThreads
            )
            if (rc != 0) {
                val err = LlamaNative.nativeGetLastError().ifBlank { "Native load error $rc" }
                error(err)
            }

            LlamaNative.nativeConfigureSampler(
                temp = personality.temperature,
                topP = personality.topP,
                topK = personality.topK,
                repeatPenalty = personality.repeatPenalty
            )

            val roles = history.map { it.role.wire }.toTypedArray()
            val contents = history.map { it.content }.toTypedArray()
            val resetRc = LlamaNative.nativeResetConversation(
                systemPrompt = personality.systemPrompt,
                roles = roles,
                contents = contents,
                enableThinking = enableThinking && spec.supportsThinking
            )
            if (resetRc != 0 && resetRc != -10) {
                error(LlamaNative.nativeGetLastError().ifBlank { "Conversation init failed ($resetRc)" })
            }

            val visionActive = LlamaNative.nativeHasVision()
            loadedModelSpec = spec
            activeConversationId = conversationId
            activePersonalityId = personality.id
            activeThinkingFlag = enableThinking

            _status.value = EngineStatus(
                phase = EnginePhase.READY,
                loadedModelId = spec.id,
                loadedModelName = spec.name,
                hasVision = visionActive,
                message = if (visionActive) "Vision + Chat ready locally" else "Text engine ready locally"
            )
        }.onFailure { err ->
            loadedModelSpec = null
            _status.value = EngineStatus(
                phase = EnginePhase.ERROR,
                message = err.message ?: "Failed to load local model"
            )
        }
    }

    suspend fun syncConversation(
        conversationId: Long,
        personality: PersonalityPreset,
        history: List<ChatMessage>,
        enableThinking: Boolean
    ): Result<Unit> = withContext(inferenceDispatcher) {
        runCatching {
            val spec = loadedModelSpec ?: return@runCatching
            LlamaNative.nativeConfigureSampler(
                temp = personality.temperature,
                topP = personality.topP,
                topK = personality.topK,
                repeatPenalty = personality.repeatPenalty
            )

            val needsReset = activeConversationId != conversationId ||
                activePersonalityId != personality.id ||
                activeThinkingFlag != enableThinking ||
                history.isEmpty()

            if (needsReset) {
                _status.value = _status.value.copy(
                    phase = EnginePhase.LOADING,
                    message = "Syncing context window..."
                )
                val roles = history.map { it.role.wire }.toTypedArray()
                val contents = history.map { it.content }.toTypedArray()
                val rc = LlamaNative.nativeResetConversation(
                    systemPrompt = personality.systemPrompt,
                    roles = roles,
                    contents = contents,
                    enableThinking = enableThinking && spec.supportsThinking
                )
                if (rc != 0 && rc != -10) {
                    error(LlamaNative.nativeGetLastError().ifBlank { "Context sync error ($rc)" })
                }
                activeConversationId = conversationId
                activePersonalityId = personality.id
                activeThinkingFlag = enableThinking
            }

            _status.value = _status.value.copy(
                phase = EnginePhase.READY,
                message = if (_status.value.hasVision) "Vision + Chat ready locally" else "Text engine ready locally"
            )
        }
    }

    suspend fun applySampler(personality: PersonalityPreset) = withContext(inferenceDispatcher) {
        if (loadedModelSpec != null) {
            LlamaNative.nativeConfigureSampler(
                temp = personality.temperature,
                topP = personality.topP,
                topK = personality.topK,
                repeatPenalty = personality.repeatPenalty
            )
        }
    }

    suspend fun generate(
        conversationId: Long,
        personality: PersonalityPreset,
        historyBeforeTurn: List<ChatMessage>,
        userText: String,
        imagePaths: List<String>,
        maxTokens: Int,
        enableThinking: Boolean,
        onPartialUpdate: (ParsedAssistantOutput) -> Unit
    ): Result<ParsedAssistantOutput> = withContext(inferenceDispatcher) {
        runCatching {
            val spec = loadedModelSpec ?: error("No local model is loaded yet")

            LlamaNative.nativeConfigureSampler(
                temp = personality.temperature,
                topP = personality.topP,
                topK = personality.topK,
                repeatPenalty = personality.repeatPenalty
            )

            val needsReplay = activeConversationId != conversationId ||
                activePersonalityId != personality.id ||
                activeThinkingFlag != enableThinking

            if (needsReplay) {
                val roles = historyBeforeTurn.map { it.role.wire }.toTypedArray()
                val contents = historyBeforeTurn.map { it.content }.toTypedArray()
                val resetRc = LlamaNative.nativeResetConversation(
                    systemPrompt = personality.systemPrompt,
                    roles = roles,
                    contents = contents,
                    enableThinking = enableThinking && spec.supportsThinking
                )
                if (resetRc != 0 && resetRc != -10) {
                    error(LlamaNative.nativeGetLastError().ifBlank { "Context setup failed ($resetRc)" })
                }
                activeConversationId = conversationId
                activePersonalityId = personality.id
                activeThinkingFlag = enableThinking
            }

            _status.value = _status.value.copy(
                phase = if (imagePaths.isNotEmpty()) EnginePhase.THINKING else EnginePhase.GENERATING,
                message = if (imagePaths.isNotEmpty()) "Analyzing photo locally..." else "Generating locally..."
            )

            val rawBuilder = StringBuilder()
            var lastUiEmitMs = 0L

            val rc = LlamaNative.nativeGenerateResponse(
                userText = userText,
                imagePaths = imagePaths.toTypedArray(),
                maxTokens = maxTokens,
                enableThinking = enableThinking && spec.supportsThinking,
                callback = TokenCallback { token ->
                    rawBuilder.append(token)
                    val parsed = ThinkingParser.parse(rawBuilder.toString())
                    val now = System.currentTimeMillis()
                    if (now - lastUiEmitMs >= 32L) {
                        lastUiEmitMs = now
                        val phase = if (parsed.isCurrentlyThinking) EnginePhase.THINKING else EnginePhase.GENERATING
                        _status.value = _status.value.copy(
                            phase = phase,
                            message = if (phase == EnginePhase.THINKING) "Reasoning locally..." else "Streaming locally..."
                        )
                        onPartialUpdate(parsed)
                    }
                }
            )

            val finalParsed = ThinkingParser.parse(rawBuilder.toString())
            onPartialUpdate(finalParsed)

            if (rc < 0) {
                val err = LlamaNative.nativeGetLastError().ifBlank { "Generation failed ($rc)" }
                error(err)
            }

            _status.value = _status.value.copy(
                phase = EnginePhase.READY,
                message = if (_status.value.hasVision) "Vision + Chat ready locally" else "Text engine ready locally"
            )
            finalParsed
        }.onFailure { err ->
            _status.value = _status.value.copy(
                phase = EnginePhase.ERROR,
                message = err.message ?: "Generation error"
            )
        }
    }

    fun cancelGeneration() {
        LlamaNative.nativeCancelGeneration()
    }

    suspend fun unloadModel() = withContext(inferenceDispatcher) {
        LlamaNative.nativeCancelGeneration()
        if (backendInitialized) {
            LlamaNative.nativeUnloadModel()
        }
        loadedModelSpec = null
        activeConversationId = -1L
        _status.value = EngineStatus(
            phase = EnginePhase.UNLOADED,
            message = "Model unloaded from memory"
        )
    }

    fun shutdown() {
        LlamaNative.nativeCancelGeneration()
        if (backendInitialized) {
            LlamaNative.nativeShutdown()
            backendInitialized = false
        }
    }
}

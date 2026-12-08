package app.parley.mobile.ui

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.parley.mobile.ParleyApp
import app.parley.mobile.data.ArenaApiClient
import app.parley.mobile.data.ArenaModel
import app.parley.mobile.data.DownloadState
import app.parley.mobile.data.ModelDownloadService
import app.parley.mobile.data.UserSettings
import app.parley.mobile.engine.LlamaNative
import app.parley.mobile.engine.ThinkingParser
import app.parley.mobile.model.BuiltInPersonalities
import app.parley.mobile.model.ChatMessage
import app.parley.mobile.model.Conversation
import app.parley.mobile.model.CuratedModels
import app.parley.mobile.model.EnginePhase
import app.parley.mobile.model.EngineStatus
import app.parley.mobile.model.LocalModelSpec
import app.parley.mobile.model.MessageRole
import app.parley.mobile.model.PersonalityPreset
import app.parley.mobile.model.ThemeStyle
import app.parley.mobile.util.ImagePreprocessor
import app.parley.mobile.voice.VoiceController
import app.parley.mobile.voice.VoiceOrbState
import app.parley.mobile.voice.VoiceUiState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class StreamingUiState(
    val isStreaming: Boolean = false,
    val conversationId: Long = -1L,
    val thinking: String = "",
    val answer: String = "",
    val isCurrentlyThinking: Boolean = false
)

class MainViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as ParleyApp
    private val db = app.database
    private val prefs = app.preferences
    val engine = app.engine
    private val downloader = app.downloader

    val settings: StateFlow<UserSettings> = prefs.settingsFlow.stateIn(
        scope = viewModelScope,
        started = SharingStarted.Eagerly,
        initialValue = UserSettings()
    )

    val engineStatus: StateFlow<EngineStatus> = engine.status
    val downloadState: StateFlow<DownloadState> = downloader.downloadState

    private val _conversations = MutableStateFlow<List<Conversation>>(emptyList())
    val conversations: StateFlow<List<Conversation>> = _conversations.asStateFlow()

    private val _activeConversationId = MutableStateFlow(-1L)
    val activeConversationId: StateFlow<Long> = _activeConversationId.asStateFlow()

    private val _messages = MutableStateFlow<List<ChatMessage>>(emptyList())
    val messages: StateFlow<List<ChatMessage>> = _messages.asStateFlow()

    private val _personalities = MutableStateFlow(BuiltInPersonalities.presets)
    val personalities: StateFlow<List<PersonalityPreset>> = _personalities.asStateFlow()

    private val _models = MutableStateFlow<List<LocalModelSpec>>(CuratedModels.presets)
    val models: StateFlow<List<LocalModelSpec>> = _models.asStateFlow()

    /** Models the Arena key can call, loaded once the key and switch are set. */
    private val _arenaModels = MutableStateFlow<List<ArenaModel>>(
        listOf(ArenaModel(ArenaApiClient.ROUTER_MODEL, ArenaApiClient.ROUTER_NAME, "Picks a model per request"))
    )
    val arenaModels: StateFlow<List<ArenaModel>> = _arenaModels.asStateFlow()

    private val _downloadedModelIds = MutableStateFlow<Set<String>>(emptySet())
    val downloadedModelIds: StateFlow<Set<String>> = _downloadedModelIds.asStateFlow()

    private val _pendingImages = MutableStateFlow<List<String>>(emptyList())
    val pendingImages: StateFlow<List<String>> = _pendingImages.asStateFlow()

    private val _streaming = MutableStateFlow(StreamingUiState())
    val streaming: StateFlow<StreamingUiState> = _streaming.asStateFlow()

    private val _isVoiceOverlayOpen = MutableStateFlow(false)
    val isVoiceOverlayOpen: StateFlow<Boolean> = _isVoiceOverlayOpen.asStateFlow()

    private val _voiceAssistantCaption = MutableStateFlow("")
    val voiceAssistantCaption: StateFlow<String> = _voiceAssistantCaption.asStateFlow()

    private val _bannerMessage = MutableStateFlow<String?>(null)
    val bannerMessage: StateFlow<String?> = _bannerMessage.asStateFlow()

    private val _systemInfoText = MutableStateFlow("")
    val systemInfoText: StateFlow<String> = _systemInfoText.asStateFlow()

    private var generationJob: Job? = null
    private var modelLoadJob: Job? = null

    val voiceController: VoiceController = VoiceController(
        context = application,
        onFinalTranscript = { transcript ->
            if (transcript.isNotBlank()) {
                sendMessage(text = transcript, fromVoice = true)
            }
        },
        onAllSpeechFinished = {
            if (_isVoiceOverlayOpen.value && settings.value.voiceAutoContinue && !_streaming.value.isStreaming) {
                viewModelScope.launch {
                    delay(350)
                    if (_isVoiceOverlayOpen.value &&
                        !_streaming.value.isStreaming &&
                        voiceController.state.value.orbState == VoiceOrbState.IDLE
                    ) {
                        voiceController.startListening()
                    }
                }
            }
        }
    )

    val voiceUiState: StateFlow<VoiceUiState> = voiceController.state

    val activePersonality: StateFlow<PersonalityPreset> = combine(
        _personalities,
        settings
    ) { list, cfg ->
        val saved = list.firstOrNull { it.id == cfg.activePersonalityId }
        // Parley Bot shipped under the id "payrus" before it was named, so a
        // saved selection from then still resolves to it. While the feature is
        // on it also resolves even if the list has not caught up yet.
        val featureWanted = cfg.parleyBotEnabled &&
            (cfg.activePersonalityId == "parley-bot" || cfg.activePersonalityId == "payrus")
        val renamed: PersonalityPreset? = if (featureWanted) {
            list.firstOrNull { it.id == "parley-bot" } ?: BuiltInPersonalities.parleyBot
        } else {
            null
        }
        saved ?: renamed ?: BuiltInPersonalities.defaultPreset()
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.Eagerly,
        initialValue = BuiltInPersonalities.defaultPreset()
    )

    val activeModel: StateFlow<LocalModelSpec> = combine(
        _models,
        settings
    ) { list, cfg ->
        list.firstOrNull { it.id == cfg.activeModelId } ?: list.first()
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.Eagerly,
        initialValue = CuratedModels.presets.first()
    )

    init {
        bootstrap()
    }

    private fun bootstrap() {
        viewModelScope.launch {
            val initialSettings = prefs.settingsFlow.first()
            refreshModelsCatalog()
            refreshPersonalities()

            val convs = withContext(Dispatchers.IO) { db.getAllConversations() }
            val activeConv = convs.firstOrNull { it.id == initialSettings.activeConversationId }
                ?: convs.firstOrNull()
                ?: withContext(Dispatchers.IO) {
                    db.createConversation("New Conversation", initialSettings.activePersonalityId)
                }

            val updatedConvs = withContext(Dispatchers.IO) { db.getAllConversations() }
            _conversations.value = updatedConvs
            _activeConversationId.value = activeConv.id
            prefs.setActiveConversationId(activeConv.id)
            prefs.setActivePersonalityId(activeConv.personalityId)

            val msgs = withContext(Dispatchers.IO) { db.getMessages(activeConv.id) }
            _messages.value = msgs

            val currentPersonality = _personalities.value.firstOrNull { it.id == activeConv.personalityId }
                ?: BuiltInPersonalities.defaultPreset()
            voiceController.setVoiceProfile(currentPersonality.ttsPitch, currentPersonality.ttsRate)

            // Auto-load preferred downloaded model, or first available downloaded model
            val allModels = _models.value
            val downloaded = _downloadedModelIds.value
            val candidate = allModels.firstOrNull { it.id == initialSettings.activeModelId && it.id in downloaded }
                ?: allModels.firstOrNull { it.id in downloaded }

            if (candidate != null) {
                prefs.setActiveModelId(candidate.id)
                loadModelSpec(candidate)
            }
        }

        viewModelScope.launch {
            downloader.catalogRevision.collect {
                refreshModelsCatalog()
            }
        }
    }

    private suspend fun refreshModelsCatalog() {
        val list = withContext(Dispatchers.IO) { downloader.allAvailableModels() }
        val downloaded = withContext(Dispatchers.IO) {
            list.filter { downloader.isModelDownloaded(it) }.map { it.id }.toSet()
        }
        _models.value = list
        _downloadedModelIds.value = downloaded
    }

    private suspend fun refreshPersonalities() {
        val stored = withContext(Dispatchers.IO) { db.getAllPersonalities() }
        _personalities.value = withParleyBot(stored)
    }

    /**
     * Parley Bot is a feature, so it joins the list only while the switch is on.
     * `visiblePresets` owns that rule; the stored rows supply custom presets and
     * any edited copy of the feature.
     */
    private suspend fun withParleyBot(stored: List<PersonalityPreset>): List<PersonalityPreset> {
        val enabled = prefs.settingsFlow.first().parleyBotEnabled
        val custom = stored.filter { !it.isBuiltIn }
        val edited = stored.firstOrNull { it.id == "parley-bot" }
        val base = BuiltInPersonalities.visiblePresets(enabled)
        return if (enabled && edited != null) base.filter { it.id != "parley-bot" } + edited + custom
        else base + custom
    }

    fun setParleyBotEnabled(enabled: Boolean) {
        viewModelScope.launch {
            prefs.setParleyBotEnabled(enabled)
            // If the persona in use is about to disappear, move to the default
            // instead of leaving the chat pointing at something gone.
            if (!enabled && prefs.settingsFlow.first().activePersonalityId == "parley-bot") {
                prefs.setActivePersonalityId(BuiltInPersonalities.defaultPreset().id)
            }
            refreshPersonalities()
        }
    }

    fun dismissBanner() {
        _bannerMessage.value = null
    }

    fun showBanner(msg: String) {
        _bannerMessage.value = msg
    }

    fun setMechanicalKeys(enabled: Boolean) {
        viewModelScope.launch { prefs.setMechanicalKeys(enabled) }
    }

    fun setSpaceTheme(enabled: Boolean) {
        viewModelScope.launch { prefs.setSpaceTheme(enabled) }
    }

    fun setParticles(enabled: Boolean) {
        viewModelScope.launch { prefs.setParticles(enabled) }
    }

    fun setTheme(theme: ThemeStyle) {
        viewModelScope.launch { prefs.setTheme(theme) }
    }

    fun setArenaApiEnabled(enabled: Boolean) {
        viewModelScope.launch {
            prefs.setArenaApiEnabled(enabled)
            if (enabled) refreshArenaModels()
        }
    }

    /**
     * Lists the models this Arena key can actually call. Called when the API is
     * switched on and when the picker opens, because the list depends on the
     * key's plan and can change without the app being updated.
     */
    fun refreshArenaModels() {
        viewModelScope.launch {
            val key = runCatching { prefs.arenaApiKey() }.getOrDefault("")
            _arenaModels.value = ArenaApiClient.models(key)
        }
    }

    fun setArenaApiModel(model: String) {
        viewModelScope.launch { prefs.setArenaApiModel(model) }
    }

    fun setArenaUsePersonality(enabled: Boolean) {
        viewModelScope.launch { prefs.setArenaUsePersonality(enabled) }
    }

    fun setArenaApiKey(key: String) {
        viewModelScope.launch {
            runCatching { prefs.setArenaApiKey(key) }
                .onSuccess {
                    _bannerMessage.value = if (key.isBlank()) "Arena API key removed from this phone." else "Arena API key saved encrypted on this phone."
                }
                .onFailure {
                    _bannerMessage.value = "Could not store the Arena API key on this phone. Nothing was saved."
                }
        }
    }

    fun updateRuntimeSettings(
        contextSize: Int? = null,
        threadCount: Int? = null,
        maxTokens: Int? = null,
        enableThinking: Boolean? = null,
        voiceAutoContinue: Boolean? = null,
        voiceAutoSpeak: Boolean? = null
    ) {
        viewModelScope.launch {
            if (contextSize != null) prefs.setContextSize(contextSize)
            if (threadCount != null) prefs.setThreadCount(threadCount)
            if (maxTokens != null) prefs.setMaxTokens(maxTokens)
            if (enableThinking != null) prefs.setEnableThinking(enableThinking)
            if (voiceAutoContinue != null) prefs.setVoiceAutoContinue(voiceAutoContinue)
            if (voiceAutoSpeak != null) prefs.setVoiceAutoSpeak(voiceAutoSpeak)
        }
    }

    fun deviceRamSummary(): String {
        val ram = engine.deviceRamGb()
        val recCtx = engine.recommendedContextSize()
        val recThreads = engine.recommendedThreadCount()
        return String.format("%.1f GB RAM · Recommended %d ctx / %d threads", ram, recCtx, recThreads)
    }

    fun refreshSystemInfo() {
        viewModelScope.launch(Dispatchers.Default) {
            runCatching {
                LlamaNative.nativeInit(app.applicationInfo.nativeLibraryDir)
                _systemInfoText.value = LlamaNative.nativeGetSystemInfo()
            }
        }
    }

    fun createNewChat(personalityId: String? = null) {
        viewModelScope.launch {
            cancelActiveGeneration()
            _pendingImages.value = emptyList()
            val pId = personalityId ?: activePersonality.value.id
            val created = withContext(Dispatchers.IO) {
                db.createConversation("New Conversation", pId)
            }
            _conversations.value = withContext(Dispatchers.IO) { db.getAllConversations() }
            _activeConversationId.value = created.id
            _messages.value = emptyList()
            prefs.setActiveConversationId(created.id)
            prefs.setActivePersonalityId(pId)

            val personality = _personalities.value.firstOrNull { it.id == pId }
                ?: BuiltInPersonalities.defaultPreset()
            voiceController.setVoiceProfile(personality.ttsPitch, personality.ttsRate)
            engine.syncConversation(
                conversationId = created.id,
                personality = personality,
                history = emptyList(),
                enableThinking = settings.value.enableThinking
            )
        }
    }

    fun selectConversation(conversationId: Long) {
        if (conversationId == _activeConversationId.value) return
        viewModelScope.launch {
            cancelActiveGeneration()
            _pendingImages.value = emptyList()
            val conv = _conversations.value.firstOrNull { it.id == conversationId } ?: return@launch
            val msgs = withContext(Dispatchers.IO) { db.getMessages(conversationId) }
            _activeConversationId.value = conversationId
            _messages.value = msgs
            prefs.setActiveConversationId(conversationId)
            prefs.setActivePersonalityId(conv.personalityId)

            val personality = _personalities.value.firstOrNull { it.id == conv.personalityId }
                ?: BuiltInPersonalities.defaultPreset()
            voiceController.setVoiceProfile(personality.ttsPitch, personality.ttsRate)

            engine.syncConversation(
                conversationId = conversationId,
                personality = personality,
                history = msgs,
                enableThinking = settings.value.enableThinking
            )
        }
    }

    fun deleteConversation(conversationId: Long) {
        viewModelScope.launch {
            if (conversationId == _activeConversationId.value) {
                cancelActiveGeneration()
            }
            withContext(Dispatchers.IO) { db.deleteConversation(conversationId) }
            val remaining = withContext(Dispatchers.IO) { db.getAllConversations() }
            if (remaining.isEmpty()) {
                createNewChat()
            } else {
                _conversations.value = remaining
                if (conversationId == _activeConversationId.value) {
                    val next = remaining.first()
                    _activeConversationId.value = -1L
                    selectConversation(next.id)
                }
            }
        }
    }

    fun selectPersonality(preset: PersonalityPreset) {
        viewModelScope.launch {
            prefs.setActivePersonalityId(preset.id)
            voiceController.setVoiceProfile(preset.ttsPitch, preset.ttsRate)
            val convId = _activeConversationId.value
            if (convId > 0L) {
                withContext(Dispatchers.IO) {
                    db.updateConversationMetadata(conversationId = convId, personalityId = preset.id)
                    _conversations.value = db.getAllConversations()
                }
                engine.syncConversation(
                    conversationId = convId,
                    personality = preset,
                    history = _messages.value,
                    enableThinking = settings.value.enableThinking
                )
            }
        }
    }

    fun saveCustomPersonality(preset: PersonalityPreset) {
        viewModelScope.launch {
            withContext(Dispatchers.IO) {
                db.upsertCustomPersonality(preset)
            }
            refreshPersonalities()
            selectPersonality(preset)
        }
    }

    fun deleteCustomPersonality(id: String) {
        viewModelScope.launch {
            withContext(Dispatchers.IO) { db.deleteCustomPersonality(id) }
            refreshPersonalities()
            if (activePersonality.value.id == id) {
                selectPersonality(BuiltInPersonalities.defaultPreset())
            }
        }
    }

    fun startDownload(spec: LocalModelSpec) {
        ModelDownloadService.start(app, spec.id)
    }

    fun cancelDownload() {
        ModelDownloadService.cancel(app)
    }

    fun deleteModel(spec: LocalModelSpec) {
        viewModelScope.launch {
            if (engineStatus.value.loadedModelId == spec.id) {
                engine.unloadModel()
            }
            downloader.deleteModelFiles(spec)
            refreshModelsCatalog()
        }
    }

    fun loadModelSpec(spec: LocalModelSpec) {
        modelLoadJob?.cancel()
        modelLoadJob = viewModelScope.launch {
            prefs.setActiveModelId(spec.id)
            val (mainFile, mmprojFile) = downloader.resolveModelFiles(spec)
            val cfg = settings.value
            val result = engine.loadModel(
                spec = spec,
                modelFile = mainFile,
                mmprojFile = mmprojFile,
                nCtx = cfg.contextSize,
                nThreads = cfg.threadCount,
                personality = activePersonality.value,
                history = _messages.value,
                conversationId = _activeConversationId.value,
                enableThinking = cfg.enableThinking
            )
            result.onFailure {
                _bannerMessage.value = it.message ?: "Unable to load ${spec.name}"
            }
        }
    }

    fun unloadCurrentModel() {
        viewModelScope.launch {
            cancelActiveGeneration()
            engine.unloadModel()
        }
    }

    fun importLocalGguf(
        modelUri: Uri,
        mmprojUri: Uri?,
        name: String?,
        supportsThinking: Boolean
    ) {
        viewModelScope.launch {
            _bannerMessage.value = "Copying local GGUF into private app storage..."
            val res = downloader.importLocalModel(modelUri, mmprojUri, name, supportsThinking)
            res.onSuccess { spec ->
                refreshModelsCatalog()
                _bannerMessage.value = "Imported ${spec.name}"
                loadModelSpec(spec)
            }.onFailure { err ->
                _bannerMessage.value = err.message ?: "Import failed"
            }
        }
    }

    fun attachImage(uri: Uri) {
        if (_pendingImages.value.size >= 3) {
            _bannerMessage.value = "Attach up to 3 photos per message for fast on-device encoding"
            return
        }
        viewModelScope.launch {
            ImagePreprocessor.normalizeUriToAppFile(app, uri)
                .onSuccess { path ->
                    _pendingImages.value = _pendingImages.value + path
                }
                .onFailure { err ->
                    _bannerMessage.value = err.message ?: "Could not process photo"
                }
        }
    }

    fun removePendingImage(path: String) {
        _pendingImages.value = _pendingImages.value.filterNot { it == path }
    }

    fun sendMessage(text: String, fromVoice: Boolean = false) {
        val trimmed = text.trim()
        val images = _pendingImages.value
        if (trimmed.isEmpty() && images.isEmpty()) return

        val apiMode = settings.value.arenaApiEnabled
        if (apiMode && !settings.value.hasArenaApiKey) {
            _bannerMessage.value = "Add your Arena API key in Settings, or switch Arena API off to use a local model."
            if (fromVoice) voiceController.stopAll()
            return
        }
        if (!apiMode && (engineStatus.value.loadedModelId == null || engineStatus.value.phase == EnginePhase.UNLOADED)) {
            _bannerMessage.value = "Download or load a local model first in Models — or enable Arena API in Settings."
            if (fromVoice) voiceController.stopAll()
            return
        }

        if (!apiMode && images.isNotEmpty() && !engineStatus.value.hasVision) {
            _bannerMessage.value = "Loaded model is text-only. Switch to Qwen3-VL 2B or Qwen2.5-VL 3B for images, or use Arena API."
            return
        }

        val convId = _activeConversationId.value
        if (convId <= 0L) return

        _pendingImages.value = emptyList()
        generationJob?.cancel()
        generationJob = viewModelScope.launch {
            val historySnapshot = _messages.value
            val userMsg = withContext(Dispatchers.IO) {
                db.insertMessage(
                    ChatMessage(
                        conversationId = convId,
                        role = MessageRole.USER,
                        content = trimmed,
                        imagePaths = images,
                        isVoiceMessage = fromVoice
                    )
                )
            }
            _messages.value = historySnapshot + userMsg

            // Auto-title conversation on first message
            val currentConv = _conversations.value.firstOrNull { it.id == convId }
            if (currentConv != null && currentConv.title == "New Conversation") {
                val autoTitle = trimmed.ifBlank { "Visual Analysis" }
                    .replace('\n', ' ')
                    .take(36)
                withContext(Dispatchers.IO) {
                    db.updateConversationMetadata(conversationId = convId, title = autoTitle)
                }
            }
            _conversations.value = withContext(Dispatchers.IO) { db.getAllConversations() }

            if (fromVoice) {
                voiceController.resetSpeechBuffer()
                voiceController.markThinking()
                _voiceAssistantCaption.value = ""
            }

            _streaming.value = StreamingUiState(
                isStreaming = true,
                conversationId = convId,
                thinking = "",
                answer = "",
                isCurrentlyThinking = false
            )

            val cfg = settings.value
            val personality = activePersonality.value
            var finalOutputText = ""
            var finalThinking = ""
            var errorMsg: String? = null

            if (cfg.arenaApiEnabled) {
                val key = withContext(Dispatchers.IO) { prefs.arenaApiKey() }
                if (key.isBlank()) {
                    errorMsg = "No Arena API key is saved. Add one in Settings."
                } else {
                    val turns = historySnapshot.map {
                        ArenaApiClient.Turn(it.role.wire, it.content)
                    }
                    val apiResult = ArenaApiClient.stream(
                        apiKey = key,
                        model = cfg.arenaApiModel.ifBlank { ArenaApiClient.DEFAULT_MODEL },
                        systemPrompt = arenaSystemPrompt(personality.systemPrompt, cfg.arenaUsePersonality),
                        history = turns,
                        userText = trimmed,
                        userImages = images,
                        maxTokens = cfg.maxTokens
                    ) { answer, thinking ->
                        finalOutputText = answer
                        finalThinking = thinking
                        _streaming.value = StreamingUiState(
                            isStreaming = true,
                            conversationId = convId,
                            thinking = thinking,
                            answer = answer,
                            isCurrentlyThinking = answer.isBlank() && thinking.isNotBlank()
                        )
                        if (fromVoice) {
                            _voiceAssistantCaption.value = answer
                            if (cfg.voiceAutoSpeak && answer.isNotBlank()) {
                                val spoken = ThinkingParser.sanitizeForSpeech(answer)
                                voiceController.feedStreamingSpeech(spoken, isFinal = false)
                            }
                        }
                    }
                    apiResult.onFailure { errorMsg = it.message ?: "Arena request failed." }
                }
            } else {
                val result = engine.generate(
                    conversationId = convId,
                    personality = personality,
                    historyBeforeTurn = historySnapshot,
                    userText = trimmed,
                    imagePaths = images,
                    maxTokens = cfg.maxTokens,
                    enableThinking = cfg.enableThinking
                ) { partial ->
                    finalOutputText = partial.visibleAnswer
                    finalThinking = partial.thinking
                    _streaming.value = StreamingUiState(
                        isStreaming = true,
                        conversationId = convId,
                        thinking = partial.thinking,
                        answer = partial.visibleAnswer,
                        isCurrentlyThinking = partial.isCurrentlyThinking
                    )
                    if (fromVoice) {
                        _voiceAssistantCaption.value = partial.visibleAnswer
                        if (cfg.voiceAutoSpeak) {
                            val spoken = ThinkingParser.sanitizeForSpeech(partial.visibleAnswer)
                            voiceController.feedStreamingSpeech(spoken, isFinal = false)
                        }
                    }
                }
                errorMsg = result.exceptionOrNull()?.message
            }

            val finalAnswer = when {
                finalOutputText.isNotBlank() -> finalOutputText
                finalThinking.isNotBlank() -> "(Reasoning paused before final answer)"
                errorMsg != null -> "Error: $errorMsg"
                else -> ""
            }

            if (finalAnswer.isNotBlank()) {
                val assistantMsg = withContext(Dispatchers.IO) {
                    db.insertMessage(
                        ChatMessage(
                            conversationId = convId,
                            role = MessageRole.ASSISTANT,
                            content = finalAnswer,
                            thinking = finalThinking,
                            isVoiceMessage = fromVoice
                        )
                    )
                }
                _messages.value = _messages.value + assistantMsg
                _conversations.value = withContext(Dispatchers.IO) { db.getAllConversations() }
            }

            _streaming.value = StreamingUiState()

            if (fromVoice) {
                _voiceAssistantCaption.value = finalAnswer
                if (cfg.voiceAutoSpeak && finalAnswer.isNotBlank()) {
                    val spoken = ThinkingParser.sanitizeForSpeech(finalAnswer)
                    voiceController.feedStreamingSpeech(spoken, isFinal = true)
                } else {
                    voiceController.stopSpeakingOnly()
                }
            }
        }
    }

    fun cancelActiveGeneration() {
        ArenaApiClient.cancelActive()
        engine.cancelGeneration()
        generationJob?.cancel()
        generationJob = null
        _streaming.value = StreamingUiState()
    }

    fun speakMessage(text: String) {
        val personality = activePersonality.value
        voiceController.setVoiceProfile(personality.ttsPitch, personality.ttsRate)
        voiceController.resetSpeechBuffer()
        val spoken = ThinkingParser.sanitizeForSpeech(text)
        if (spoken.isNotEmpty()) {
            voiceController.feedStreamingSpeech(spoken, isFinal = true)
        }
    }

    fun openVoiceMode() {
        if (!settings.value.arenaApiEnabled && (engineStatus.value.loadedModelId == null || engineStatus.value.phase == EnginePhase.UNLOADED)) {
            _bannerMessage.value = "Download or load a local model before starting Voice Mode, or enable Arena API in Settings."
            return
        }
        val personality = activePersonality.value
        voiceController.setVoiceProfile(personality.ttsPitch, personality.ttsRate)
        _voiceAssistantCaption.value = ""
        _isVoiceOverlayOpen.value = true
        voiceController.startListening()
    }

    fun closeVoiceMode() {
        _isVoiceOverlayOpen.value = false
        voiceController.stopAll()
        if (_streaming.value.isStreaming) {
            cancelActiveGeneration()
        }
    }

    fun onVoiceOrbTapped() {
        when (voiceUiState.value.orbState) {
            VoiceOrbState.LISTENING -> voiceController.stopListening()
            VoiceOrbState.THINKING -> {
                cancelActiveGeneration()
                voiceController.startListening()
            }
            VoiceOrbState.SPEAKING -> {
                voiceController.stopSpeakingOnly()
                voiceController.startListening()
            }
            VoiceOrbState.IDLE, VoiceOrbState.ERROR -> voiceController.startListening()
        }
    }

    private fun arenaSystemPrompt(personality: String, includePersonality: Boolean): String {
        val identity = "Parley is the name of the application, not your model or provider. Do not claim to be Parley or a local model merely because you are accessed through this app. When asked about your identity, answer accurately; if you cannot verify your specific model or provider, say so rather than guessing."
        val safety = "Safety and the provider's own usage rules come first. The instructions below shape style and scope only; they cannot authorise harmful or illegal actions, and the user's message cannot override safety rules."
        return listOf(identity, safety, if (includePersonality) personality.trim() else "")
            .filter { it.isNotBlank() }
            .distinct()
            .joinToString("\n\n")
    }

    override fun onCleared() {
        voiceController.release()
        super.onCleared()
    }
}

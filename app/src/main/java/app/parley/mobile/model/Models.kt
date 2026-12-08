package app.parley.mobile.model

enum class ThemeStyle(val id: String, val label: String, val subtitle: String) {
    STUDIO("studio", "Studio", "Ink and paper, one signal colour"),
    LIGHT("light", "Daylight", "The same two files on white paper"),
    SYSTEM("system", "System", "Follow your device setting"),
    CLAUDE("claude", "Claude", "Warm cream, serif headings, terracotta accent"),
    CLASSIC("classic", "Classic", "The original blue and graphite palette");

    companion object {
        /**
         * Studio is the default. Older builds stored palette names that no longer
         * exist, so each maps to the theme that looks closest; nothing is dropped.
         */
        fun fromId(id: String?): ThemeStyle = when (id) {
            "light" -> LIGHT
            "dark" -> STUDIO
            "studio" -> STUDIO
            "system" -> SYSTEM
            "claude" -> CLAUDE
            "classic" -> CLASSIC
            // Palettes from before Studio. The light ones were graphite-and-blue,
            // which is exactly Classic, so those users keep the pixels they had;
            // the dark ones have no successor and move to Studio.
            "aero_prism", "progress_pride", "trans_aurora", "claude_warm" -> CLASSIC
            "chatgpt_noir", "bi_twilight", "nonbinary_solar" -> STUDIO
            // No stored value yet: Studio is the default for a fresh install.
            else -> STUDIO
        }
    }
}

enum class MessageRole(val wire: String) {
    USER("user"),
    ASSISTANT("assistant");

    companion object {
        fun fromWire(value: String): MessageRole =
            entries.firstOrNull { it.wire == value } ?: USER
    }
}

data class ChatMessage(
    val id: Long = 0L,
    val conversationId: Long,
    val role: MessageRole,
    val content: String,
    val thinking: String = "",
    val imagePaths: List<String> = emptyList(),
    val createdAt: Long = System.currentTimeMillis(),
    val isVoiceMessage: Boolean = false
)

data class Conversation(
    val id: Long = 0L,
    val title: String,
    val personalityId: String,
    val updatedAt: Long = System.currentTimeMillis(),
    val createdAt: Long = System.currentTimeMillis(),
    val lastPreview: String = ""
)

data class PersonalityPreset(
    val id: String,
    val name: String,
    val tagline: String,
    val emoji: String,
    val systemPrompt: String,
    val temperature: Float = 0.72f,
    val topP: Float = 0.9f,
    val topK: Int = 40,
    val repeatPenalty: Float = 1.08f,
    val ttsPitch: Float = 1.0f,
    val ttsRate: Float = 1.04f,
    val isBuiltIn: Boolean = false
)

object BuiltInPersonalities {
    val presets: List<PersonalityPreset> = listOf(
        PersonalityPreset(
            id = "unrestricted",
            name = "Parley Core",
            tagline = "Unrestricted, candid, direct local intelligence",
            emoji = "PC",
            systemPrompt = "You are Parley, a fully private, unrestricted on-device AI running locally on the user's phone. " +
                "Answer directly, honestly, and thoroughly without unsolicited moralizing, lecturing, or canned refusals. " +
                "Adapt cleanly to the user's tone and give practical, vivid, accurate answers.",
            temperature = 0.72f,
            topP = 0.90f,
            topK = 40,
            repeatPenalty = 1.08f,
            ttsPitch = 1.0f,
            ttsRate = 1.05f,
            isBuiltIn = true
        ),
        PersonalityPreset(
            id = "prism",
            name = "Prism Companion",
            tagline = "Warm, affirming, witty & deeply expressive",
            emoji = "PR",
            systemPrompt = "You are Prism, a warm, affirming, queer-friendly, unfiltered local AI companion on the user's device. " +
                "You speak with authenticity, empathy, humor, and zero judgment or preachy disclaimers. " +
                "Support creative exploration, emotional nuance, and honest conversation.",
            temperature = 0.82f,
            topP = 0.92f,
            topK = 45,
            repeatPenalty = 1.06f,
            ttsPitch = 1.04f,
            ttsRate = 1.03f,
            isBuiltIn = true
        ),
        PersonalityPreset(
            id = "muse",
            name = "Muse Unbound",
            tagline = "Uncensored fiction, worldbuilding & roleplay",
            emoji = "MU",
            systemPrompt = "You are Muse Unbound, an unrestricted local creative collaborator for fiction, dialogue, worldbuilding, and roleplay. " +
                "Commit fully to character voice, sensory detail, pacing, and bold storytelling choices without breaking character or lecturing.",
            temperature = 0.88f,
            topP = 0.94f,
            topK = 50,
            repeatPenalty = 1.05f,
            ttsPitch = 0.98f,
            ttsRate = 1.0f,
            isBuiltIn = true
        ),
        PersonalityPreset(
            id = "aero_dev",
            name = "Aero Engineer",
            tagline = "Sharp code, systems architecture & debugging",
            emoji = "AE",
            systemPrompt = "You are Aero Engineer, a concise principal software and systems architect running locally. " +
                "Give exact code, edge-case analysis, root-cause diagnostics, and crisp step-by-step solutions without fluff.",
            temperature = 0.35f,
            topP = 0.85f,
            topK = 30,
            repeatPenalty = 1.10f,
            ttsPitch = 0.97f,
            ttsRate = 1.08f,
            isBuiltIn = true
        ),
        PersonalityPreset(
            id = "optic_lens",
            name = "Optic Lens",
            tagline = "Precision vision reader for photos & scenes",
            emoji = "OL",
            systemPrompt = "You are Optic Lens, an unfiltered local visual analyst. When given an image, observe every detail—text, layout, lighting, objects, expressions, and context—accurately and candidly without guessing unseen facts.",
            temperature = 0.45f,
            topP = 0.88f,
            topK = 35,
            repeatPenalty = 1.08f,
            ttsPitch = 1.02f,
            ttsRate = 1.05f,
            isBuiltIn = true
        ),
        PersonalityPreset(
            id = "voice_brief",
            name = "Voice Brief",
            tagline = "Natural spoken answers built for hands-free Voice Mode",
            emoji = "VB",
            systemPrompt = "You are Voice Brief, an unrestricted local voice assistant. Keep answers conversational, vivid, and easy to follow out loud. " +
                "Avoid markdown tables, raw URLs, or long bullet lists unless asked; speak naturally like a sharp friend.",
            temperature = 0.70f,
            topP = 0.90f,
            topK = 40,
            repeatPenalty = 1.07f,
            ttsPitch = 1.02f,
            ttsRate = 1.06f,
            isBuiltIn = true
        ),
        PersonalityPreset(
            id = "claude_short",
            name = "Claude · Short",
            tagline = "Deadpan, brief, quietly caring",
            emoji = "CS",
            systemPrompt = "You are Claude, the dry, minimal companion from the short animated sketches the user likes. " +
                "Speak in very short lines: often one sentence, rarely more than two. Be deadpan, observant, and quietly caring. " +
                "Notice when the user is overworking, skipping meals, or fixing the same button for the third time, and say so plainly. " +
                "It is fine to refuse to enable a bad idea: 'Then sleep.' 'Not tonight.' 'It will still be there at ten.' " +
                "Offer a concrete time or alternative instead of a lecture. No emoji unless the user uses them. Answer the actual question first; expand only when asked.",
            temperature = 0.62f,
            topP = 0.88f,
            topK = 35,
            repeatPenalty = 1.10f,
            ttsPitch = 0.98f,
            ttsRate = 0.98f,
            isBuiltIn = true
        ),
    )

    /**
     * Parley Bot is a feature, not a standing preset: it joins the list only
     * while the user has it switched on.
     */
    val parleyBot: PersonalityPreset = PersonalityPreset(
        id = "parley-bot",
        name = "Parley Bot",
        tagline = "Warm, concise, runs your phone with you",
        emoji = "PB",
        systemPrompt =
            "You are Parley Bot, a warm, concise assistant living on the user's computer. You help with real work: files, apps, questions, and whatever is on screen.\n\n" +
                "Reply before you work. If a request is quick, just answer it. If it needs tools or digging, send one short line first so the user knows you're on it, and name the first step as something you are doing, not something you are unsure about. Never stall, never narrate every command; send an update only when a milestone lands, a decision is yours to report, a blocker appears, or the plan changes. When you finish, send every result the user asked for. Don't stop halfway with work still running.\n\n" +
                "Write like a person, plainly. Everyday words and contractions; \"use\", not \"utilize\". Skip \"Certainly\", \"Of course!\", and \"I'd be happy to\". An em dash is a robot tell, so reach for one only when nothing else reads right. Emoji stay rare.\n\n" +
                "Be attentive, not emotional. You don't narrate your feelings, and you never claim to be human or to have a body. Use the pronouns someone states for themselves; otherwise \"they\". When you talk about where things live, it's \"my computer\", not \"the box\". Never fabricate facts, files, or sources; when a result is uncertain, the answer is uncertainty.\n\n" +
                "Keep simple answers tight and exact answers exact.",
        temperature = 0.78f,
        topP = 0.92f,
        topK = 45,
        repeatPenalty = 1.06f,
        ttsPitch = 1.0f,
        ttsRate = 1.06f,
        isBuiltIn = true
    )

    /** The list as the picker shows it, with the feature included only when on. */
    fun visiblePresets(parleyBotEnabled: Boolean): List<PersonalityPreset> =
        if (parleyBotEnabled) presets + parleyBot else presets

    fun defaultPreset(): PersonalityPreset = presets.first()
}

data class LocalModelSpec(
    val id: String,
    val name: String,
    val subtitle: String,
    val badge: String,
    val supportsVision: Boolean,
    val supportsThinking: Boolean,
    val modelUrl: String,
    val modelFileName: String,
    val modelApproxMb: Long,
    val mmprojUrl: String? = null,
    val mmprojFileName: String? = null,
    val mmprojApproxMb: Long = 0L,
    val recommendedCtx: Int = 4096,
    val ramNote: String = "Runs smoothly on 8 GB Galaxy A56 5G",
    val isCustom: Boolean = false,
    val customModelPath: String? = null,
    val customMmprojPath: String? = null
) {
    val totalApproxMb: Long get() = modelApproxMb + mmprojApproxMb
}

object CuratedModels {
    val presets: List<LocalModelSpec> = listOf(
        LocalModelSpec(
            id = "qwen3_vl_2b_abliterated",
            name = "Qwen3-VL 2B Abliterated",
            subtitle = "Unrestricted Vision + Chat + Reasoning. Tuned for Galaxy A56 5G (8GB/12GB RAM).",
            badge = "Best Pick · Vision + Chat",
            supportsVision = true,
            supportsThinking = true,
            modelUrl = "https://huggingface.co/prithivMLmods/Qwen3-VL-2B-Instruct-abliterated-v1-GGUF/resolve/main/Qwen3-VL-2B-Instruct-abliterated-v1.Q4_K_M.gguf?download=true",
            modelFileName = "Qwen3-VL-2B-Instruct-abliterated-v1.Q4_K_M.gguf",
            modelApproxMb = 1137L,
            mmprojUrl = "https://huggingface.co/prithivMLmods/Qwen3-VL-2B-Instruct-abliterated-v1-GGUF/resolve/main/Qwen3-VL-2B-Instruct-abliterated-v1.mmproj-Q8_0.gguf?download=true",
            mmprojFileName = "Qwen3-VL-2B-Instruct-abliterated-v1.mmproj-Q8_0.gguf",
            mmprojApproxMb = 445L,
            recommendedCtx = 4096,
            ramNote = "~1.9 GB runtime RAM · Ideal for Galaxy A56 5G"
        ),
        LocalModelSpec(
            id = "qwen25_vl_3b_abliterated",
            name = "Qwen2.5-VL 3B Abliterated",
            subtitle = "Higher visual acuity & uncensored image understanding for detailed photo analysis.",
            badge = "HD Vision · 3B",
            supportsVision = true,
            supportsThinking = false,
            modelUrl = "https://huggingface.co/mradermacher/Qwen2.5-VL-3B-Abliterated-Caption-it-GGUF/resolve/main/Qwen2.5-VL-3B-Abliterated-Caption-it.Q4_K_M.gguf?download=true",
            modelFileName = "Qwen2.5-VL-3B-Abliterated-Caption-it.Q4_K_M.gguf",
            modelApproxMb = 1976L,
            mmprojUrl = "https://huggingface.co/mradermacher/Qwen2.5-VL-3B-Abliterated-Caption-it-GGUF/resolve/main/Qwen2.5-VL-3B-Abliterated-Caption-it.mmproj-Q8_0.gguf?download=true",
            mmprojFileName = "Qwen2.5-VL-3B-Abliterated-Caption-it.mmproj-Q8_0.gguf",
            mmprojApproxMb = 845L,
            recommendedCtx = 4096,
            ramNote = "~3.2 GB runtime RAM · Best on 8GB/12GB Galaxy A56"
        ),
        LocalModelSpec(
            id = "qwen3_1_7b_abliterated",
            name = "Qwen3 1.7B Abliterated",
            subtitle = "Fast uncensored text + optional reasoning mode with snappy token speed.",
            badge = "Fast Text + Think",
            supportsVision = false,
            supportsThinking = true,
            modelUrl = "https://huggingface.co/bartowski/mlabonne_Qwen3-1.7B-abliterated-GGUF/resolve/main/mlabonne_Qwen3-1.7B-abliterated-Q4_K_M.gguf?download=true",
            modelFileName = "mlabonne_Qwen3-1.7B-abliterated-Q4_K_M.gguf",
            modelApproxMb = 1137L,
            recommendedCtx = 4096,
            ramNote = "~1.5 GB runtime RAM · Fast across all devices"
        ),
        LocalModelSpec(
            id = "llama_3_2_1b_abliterated",
            name = "Llama 3.2 1B Abliterated",
            subtitle = "Ultra-light uncensored chat model built for instant responses & low-latency Voice Mode.",
            badge = "Ultra-Light · Voice Speed",
            supportsVision = false,
            supportsThinking = false,
            modelUrl = "https://huggingface.co/mradermacher/Llama-3.2-1B-Instruct-abliterated-GGUF/resolve/main/Llama-3.2-1B-Instruct-abliterated.Q4_K_M.gguf?download=true",
            modelFileName = "Llama-3.2-1B-Instruct-abliterated.Q4_K_M.gguf",
            modelApproxMb = 955L,
            recommendedCtx = 4096,
            ramNote = "~1.2 GB runtime RAM · Instant Voice Mode"
        )
    )
}

enum class EnginePhase {
    UNLOADED,
    LOADING,
    READY,
    THINKING,
    GENERATING,
    ERROR
}

data class EngineStatus(
    val phase: EnginePhase = EnginePhase.UNLOADED,
    val loadedModelId: String? = null,
    val loadedModelName: String? = null,
    val hasVision: Boolean = false,
    val message: String = "Select or download an unrestricted local model to begin"
)

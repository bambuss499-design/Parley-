package app.parley.mobile.engine

fun interface TokenCallback {
    fun onToken(token: String)
}

object LlamaNative {
    init {
        System.loadLibrary("parley_jni")
    }

    external fun nativeInit(nativeLibDir: String)
    external fun nativeGetSystemInfo(): String
    external fun nativeGetLastError(): String
    external fun nativeLoadModel(
        modelPath: String,
        mmprojPath: String?,
        nCtx: Int,
        nThreads: Int
    ): Int

    external fun nativeConfigureSampler(
        temp: Float,
        topP: Float,
        topK: Int,
        repeatPenalty: Float
    )

    external fun nativeHasVision(): Boolean

    external fun nativeResetConversation(
        systemPrompt: String,
        roles: Array<String>,
        contents: Array<String>,
        enableThinking: Boolean
    ): Int

    external fun nativeGenerateResponse(
        userText: String,
        imagePaths: Array<String>,
        maxTokens: Int,
        enableThinking: Boolean,
        callback: TokenCallback
    ): Int

    external fun nativeCancelGeneration()
    external fun nativeUnloadModel()
    external fun nativeShutdown()
}

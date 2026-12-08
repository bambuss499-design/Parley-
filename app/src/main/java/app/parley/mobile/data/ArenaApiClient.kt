package app.parley.mobile.data

import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicReference

/**
 * Optional Arena API chat for Android. OpenAI-compatible streaming over HTTPS;
 * the key is read from encrypted storage by the caller and is never logged.
 */
/** A model the user's Arena key can call, as reported by the API. */
data class ArenaModel(val id: String, val name: String, val note: String = "")

object ArenaApiClient {
    const val DEFAULT_MODEL = "coding-router-preview"

    /**
     * The one model id Arena documents as always available: the router that
     * picks a model per request. Everything else depends on the key, so it is
     * listed from the API rather than guessed at here.
     */
    const val ROUTER_MODEL = "coding-router-preview"
    const val ROUTER_NAME = "Arena Router"

    /**
     * Models the picker offers: whatever the key can actually call.
     *
     * Arena exposes `GET /v1/models` (models your key can call). This used to be
     * a hardcoded list, which is how a picker can offer model ids that do not
     * exist for anyone else's key. The router is listed first because it is the
     * only id Arena guarantees; the rest come from the response, and a failure
     * falls back to the router alone rather than to an empty menu.
     */
    suspend fun models(key: String): List<ArenaModel> = withContext(Dispatchers.IO) {
        val router = ArenaModel(id = ROUTER_MODEL, name = ROUTER_NAME, note = "Picks a model per request")
        if (key.isBlank()) return@withContext listOf(router)
        val fetched = runCatching {
            val connection = (URL(MODELS_ENDPOINT).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 15_000
                readTimeout = 20_000
                setRequestProperty("Authorization", "Bearer $key")
                setRequestProperty("Accept", "application/json")
            }
            try {
                if (connection.responseCode !in 200..299) return@runCatching emptyList()
                val text = connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                parseModels(text)
            } finally {
                connection.disconnect()
            }
        }.getOrDefault(emptyList())
        // The router may or may not come back in the response; it is always first.
        listOf(router) + fetched.filter { it.id != ROUTER_MODEL }
    }

    /** Reads either `{"data":[…]}`, `{"models":[…]}`, or a bare JSON array. */
    private fun parseModels(text: String): List<ArenaModel> {
        val array = runCatching {
            val trimmed = text.trim()
            when {
                trimmed.startsWith("[") -> JSONArray(trimmed)
                JSONObject(trimmed).has("data") -> JSONObject(trimmed).getJSONArray("data")
                JSONObject(trimmed).has("models") -> JSONObject(trimmed).getJSONArray("models")
                else -> JSONArray()
            }
        }.getOrDefault(JSONArray())
        val out = ArrayList<ArenaModel>(array.length())
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            // OpenAI uses "id"; some gateways return "name" or "slug".
            val id = item.optString("id")
                .ifBlank { item.optString("name") }
                .ifBlank { item.optString("slug") }
                .trim()
            if (id.isBlank() || id.length > 120) continue
            val label = item.optString("display_name")
                .ifBlank { item.optString("name") }
                .ifBlank { id }
                .trim()
            val note = item.optString("description").trim()
            out.add(ArenaModel(id = id, name = label.take(48), note = note.take(90)))
        }
        return out.sortedBy { it.name.lowercase() }
    }

    fun modelName(id: String): String = if (id == ROUTER_MODEL) ROUTER_NAME else id
    private const val ENDPOINT = "https://api.arena.ai/v1/chat/completions"
    private const val MODELS_ENDPOINT = "https://api.arena.ai/v1/models"
    private const val MAX_IMAGE_BYTES = 4 * 1024 * 1024
    private val active = AtomicReference<HttpURLConnection?>(null)

    data class Turn(val role: String, val content: String, val imagePaths: List<String> = emptyList())

    fun cancelActive() {
        active.getAndSet(null)?.runCatching { disconnect() }
    }

    suspend fun stream(
        apiKey: String,
        model: String,
        systemPrompt: String,
        history: List<Turn>,
        userText: String,
        userImages: List<String>,
        maxTokens: Int,
        onText: (answer: String, thinking: String) -> Unit
    ): Result<String> = withContext(Dispatchers.IO) {
        val body = runCatching { requestBody(model, systemPrompt, history, userText, userImages, maxTokens) }
            .getOrElse { return@withContext Result.failure(IllegalArgumentException("That message is too large to send.")) }
        var connection: HttpURLConnection? = null
        try {
            connection = (URL(ENDPOINT).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 30_000
                readTimeout = 180_000
                doOutput = true
                setRequestProperty("Authorization", "Bearer $apiKey")
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Accept", "text/event-stream")
                setRequestProperty("User-Agent", "Parley-Android")
            }
            active.set(connection)
            connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            if (status !in 200..299) {
                val detail = readLimited(connection.errorStream).trim()
                return@withContext Result.failure(IllegalStateException(friendlyError(status, detail)))
            }
            val answer = StringBuilder()
            val thinking = StringBuilder()
            BufferedReader(InputStreamReader(connection.inputStream, Charsets.UTF_8)).use { reader ->
                while (true) {
                    currentCoroutineContext().ensureActive()
                    val line = reader.readLine() ?: break
                    if (!line.startsWith("data:")) continue
                    val data = line.removePrefix("data:").trim()
                    if (data.isEmpty()) continue
                    if (data == "[DONE]") break
                    val event = runCatching { JSONObject(data) }.getOrNull() ?: continue
                    event.optJSONObject("error")?.optString("message")?.takeIf { it.isNotBlank() }?.let {
                        return@withContext Result.failure(IllegalStateException(friendlyError(status, it)))
                    }
                    val delta = event.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("delta") ?: continue
                    delta.optString("reasoning_content").takeIf { it.isNotEmpty() && it != "null" }?.let { thinking.append(it) }
                    delta.optString("reasoning").takeIf { it.isNotEmpty() && it != "null" && thinking.isEmpty() }?.let { thinking.append(it) }
                    delta.optString("content").takeIf { it.isNotEmpty() && it != "null" }?.let { answer.append(it) }
                    onText(answer.toString(), thinking.toString())
                }
            }
            if (answer.isBlank()) {
                Result.failure(IllegalStateException(if (thinking.isNotBlank()) "The model stopped after reasoning without a final answer. Try again or raise max tokens." else "Arena returned no text. Check the model name and your account access."))
            } else Result.success(answer.toString())
        } catch (error: Exception) {
            if (error is kotlinx.coroutines.CancellationException) throw error
            Result.failure(IllegalStateException(describe(error)))
        } finally {
            active.compareAndSet(connection, null)
            connection?.runCatching { disconnect() }
        }
    }

    private fun requestBody(model: String, system: String, history: List<Turn>, userText: String, images: List<String>, maxTokens: Int): String {
        val messages = JSONArray()
        if (system.isNotBlank()) messages.put(JSONObject().put("role", "system").put("content", system))
        history.takeLast(20).forEach { turn ->
            messages.put(JSONObject().put("role", turn.role).put("content", turn.content.take(24_000)))
        }
        val user = JSONObject().put("role", "user")
        if (images.isEmpty()) user.put("content", userText)
        else {
            val parts = JSONArray().put(JSONObject().put("type", "text").put("text", userText.ifBlank { "Describe this image." }))
            images.take(3).forEach { path ->
                val file = File(path)
                if (!file.isFile || file.length() > MAX_IMAGE_BYTES) throw IllegalArgumentException("Image too large")
                val encoded = Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
                parts.put(JSONObject().put("type", "image_url").put("image_url", JSONObject().put("url", "data:image/jpeg;base64,$encoded")))
            }
            user.put("content", parts)
        }
        messages.put(user)
        return JSONObject()
            .put("model", model)
            .put("messages", messages)
            .put("stream", true)
            .put("max_tokens", maxTokens.coerceIn(64, 8192))
            .toString()
    }

    private fun readLimited(stream: java.io.InputStream?): String {
        if (stream == null) return ""
        return runCatching { stream.bufferedReader().use { it.readText().take(600) } }.getOrDefault("")
    }

    private fun friendlyError(status: Int, detail: String): String {
        val hint = when (status) {
            401, 403 -> "Arena rejected the API key. Check or replace it in Settings."
            402 -> "Arena reports that this account has no remaining credit."
            404 -> "That model was not found. Check the model name in Settings."
            429 -> "Arena is rate limiting this account. Wait a moment and retry."
            in 500..599 -> "Arena had a server error. Retry in a moment."
            else -> "Arena rejected the request (HTTP $status)."
        }
        val safe = detail.replace(Regex("sk-[A-Za-z0-9_-]+"), "[redacted]").take(240)
        return if (safe.isBlank()) hint else "$hint $safe"
    }

    private fun describe(error: Exception): String = when (error) {
        is java.net.SocketTimeoutException -> "Arena did not respond in time. Check your connection and retry."
        is java.net.UnknownHostException -> "Could not reach Arena. Check your internet connection."
        is javax.net.ssl.SSLException -> "The secure connection to Arena failed."
        else -> error.message?.take(240) ?: "Arena request failed."
    }
}

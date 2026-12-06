package app.parley.mobile.data

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import app.parley.mobile.model.CuratedModels
import app.parley.mobile.model.LocalModelSpec
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

data class DownloadState(
    val activeModelId: String? = null,
    val modelName: String = "",
    val isDownloading: Boolean = false,
    val progress: Float = 0f,
    val statusText: String = "",
    val error: String? = null
)

class ModelDownloader(
    private val appContext: Context,
    private val database: ParleyDatabase
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val modelsDir: File = File(appContext.filesDir, "models").apply { mkdirs() }

    private val _downloadState = MutableStateFlow(DownloadState())
    val downloadState: StateFlow<DownloadState> = _downloadState.asStateFlow()

    private val _catalogRevision = MutableStateFlow(0)
    val catalogRevision: StateFlow<Int> = _catalogRevision.asStateFlow()

    private var activeJob: Job? = null

    fun allAvailableModels(): List<LocalModelSpec> {
        return CuratedModels.presets + database.getCustomModels()
    }

    fun resolveModelFiles(spec: LocalModelSpec): Pair<File, File?> {
        return if (spec.isCustom && !spec.customModelPath.isNullOrBlank()) {
            File(spec.customModelPath) to spec.customMmprojPath?.takeIf { it.isNotBlank() }?.let { File(it) }
        } else {
            val mainFile = File(modelsDir, spec.modelFileName)
            val mmprojFile = spec.mmprojFileName?.let { File(modelsDir, it) }
            mainFile to mmprojFile
        }
    }

    fun isModelDownloaded(spec: LocalModelSpec): Boolean {
        val (mainFile, mmprojFile) = resolveModelFiles(spec)
        val mainOk = mainFile.exists() && mainFile.length() > 1_000_000L
        val mmprojOk = if (spec.mmprojUrl != null || !spec.customMmprojPath.isNullOrBlank()) {
            mmprojFile != null && mmprojFile.exists() && mmprojFile.length() > 1_000_000L
        } else {
            true
        }
        return mainOk && mmprojOk
    }

    fun startCuratedDownload(modelId: String) {
        val spec = allAvailableModels().firstOrNull { it.id == modelId } ?: return
        if (_downloadState.value.isDownloading && _downloadState.value.activeModelId == modelId) return

        activeJob?.cancel()
        _downloadState.value = DownloadState(
            activeModelId = spec.id,
            modelName = spec.name,
            isDownloading = true,
            progress = 0f,
            statusText = "Connecting..."
        )
        activeJob = scope.launch {
            try {
                val (mainFile, mmprojFile) = resolveModelFiles(spec)
                val hasMmproj = spec.mmprojUrl != null && mmprojFile != null

                if (!mainFile.exists() || mainFile.length() < 1_000_000L) {
                    downloadWithResume(
                        url = spec.modelUrl,
                        destination = mainFile,
                        label = "Model weights",
                        baseProgress = 0f,
                        weight = if (hasMmproj) 0.72f else 1.0f
                    )
                }

                val mmprojUrl = spec.mmprojUrl
                if (mmprojUrl != null && mmprojFile != null && (!mmprojFile.exists() || mmprojFile.length() < 1_000_000L)) {
                    downloadWithResume(
                        url = mmprojUrl,
                        destination = mmprojFile,
                        label = "Vision projector",
                        baseProgress = 0.72f,
                        weight = 0.28f
                    )
                }

                _downloadState.value = DownloadState(
                    activeModelId = null,
                    modelName = spec.name,
                    isDownloading = false,
                    progress = 1f,
                    statusText = "Downloaded & ready"
                )
                _catalogRevision.value += 1
            } catch (ce: CancellationException) {
                _downloadState.value = DownloadState(
                    activeModelId = null,
                    isDownloading = false,
                    statusText = "Download paused"
                )
            } catch (e: Exception) {
                _downloadState.value = DownloadState(
                    activeModelId = null,
                    modelName = spec.name,
                    isDownloading = false,
                    error = e.message ?: "Download failed"
                )
            }
        }
    }

    fun cancelDownload() {
        activeJob?.cancel()
        activeJob = null
        _downloadState.value = _downloadState.value.copy(
            activeModelId = null,
            isDownloading = false,
            statusText = "Paused"
        )
    }

    suspend fun deleteModelFiles(spec: LocalModelSpec) = withContext(Dispatchers.IO) {
        val (mainFile, mmprojFile) = resolveModelFiles(spec)
        File(mainFile.absolutePath + ".part").delete()
        if (mainFile.exists()) mainFile.delete()
        if (mmprojFile != null) {
            File(mmprojFile.absolutePath + ".part").delete()
            if (mmprojFile.exists()) mmprojFile.delete()
        }
        if (spec.isCustom) {
            database.deleteCustomModel(spec.id)
        }
        _catalogRevision.value += 1
    }

    suspend fun importLocalModel(
        modelUri: Uri,
        mmprojUri: Uri?,
        displayName: String?,
        supportsThinking: Boolean
    ): Result<LocalModelSpec> = withContext(Dispatchers.IO) {
        runCatching {
            val modelName = queryFileName(modelUri) ?: "imported-model-${System.currentTimeMillis()}.gguf"
            val safeId = "custom_${System.currentTimeMillis()}"
            val modelTarget = File(modelsDir, "${safeId}_$modelName")
            copyUriToFile(modelUri, modelTarget)

            var mmprojTarget: File? = null
            if (mmprojUri != null) {
                val projName = queryFileName(mmprojUri) ?: "mmproj-${System.currentTimeMillis()}.gguf"
                mmprojTarget = File(modelsDir, "${safeId}_$projName")
                copyUriToFile(mmprojUri, mmprojTarget)
            }

            val sizeMb = (modelTarget.length() + (mmprojTarget?.length() ?: 0L)) / (1024L * 1024L)
            val cleanTitle = displayName?.takeIf { it.isNotBlank() }
                ?: modelName.removeSuffix(".gguf").replace('_', ' ')

            val spec = LocalModelSpec(
                id = safeId,
                name = cleanTitle,
                subtitle = if (mmprojTarget != null) "Imported GGUF + Vision Projector" else "Imported GGUF model",
                badge = "Imported GGUF",
                supportsVision = mmprojTarget != null,
                supportsThinking = supportsThinking,
                modelUrl = "",
                modelFileName = modelTarget.name,
                modelApproxMb = sizeMb.coerceAtLeast(1L),
                mmprojUrl = null,
                mmprojFileName = mmprojTarget?.name,
                recommendedCtx = 4096,
                isCustom = true,
                customModelPath = modelTarget.absolutePath,
                customMmprojPath = mmprojTarget?.absolutePath
            )
            database.insertCustomModel(spec)
            _catalogRevision.value += 1
            spec
        }
    }

    private fun queryFileName(uri: Uri): String? {
        appContext.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { c ->
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (c.moveToFirst() && idx >= 0 && !c.isNull(idx)) {
                    return c.getString(idx)
                }
            }
        return uri.lastPathSegment?.substringAfterLast('/')
    }

    private fun copyUriToFile(uri: Uri, dest: File) {
        val part = File(dest.absolutePath + ".part")
        appContext.contentResolver.openInputStream(uri)?.use { input ->
            FileOutputStream(part).use { output ->
                val buf = ByteArray(1024 * 256)
                while (true) {
                    val read = input.read(buf)
                    if (read <= 0) break
                    output.write(buf, 0, read)
                }
                output.flush()
            }
        } ?: error("Unable to open selected GGUF file")
        if (dest.exists()) dest.delete()
        if (!part.renameTo(dest)) error("Failed to save imported file")
    }

    private suspend fun downloadWithResume(
        url: String,
        destination: File,
        label: String,
        baseProgress: Float,
        weight: Float
    ) = withContext(Dispatchers.IO) {
        val partFile = File(destination.absolutePath + ".part")
        var existingBytes = if (partFile.exists()) partFile.length() else 0L

        var conn = openRedirectedConnection(url, existingBytes)
        try {
            var code = conn.responseCode
            if (code == 416) {
                conn.disconnect()
                partFile.delete()
                existingBytes = 0L
                conn = openRedirectedConnection(url, 0L)
                code = conn.responseCode
            }

            if (code !in 200..299) {
                error("HTTP $code while downloading $label")
            }

            val isPartial = (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L)
            if (!isPartial && existingBytes > 0L) {
                partFile.delete()
                existingBytes = 0L
            }

            val contentLen = conn.contentLengthLong
            val totalBytes = when {
                contentLen > 0L && isPartial -> existingBytes + contentLen
                contentLen > 0L -> contentLen
                else -> -1L
            }

            var downloaded = existingBytes
            var lastUiTick = 0L
            val buffer = ByteArray(1024 * 128)

            conn.inputStream.use { input ->
                FileOutputStream(partFile, isPartial).use { output ->
                    while (isActive) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        output.write(buffer, 0, read)
                        downloaded += read

                        val now = System.currentTimeMillis()
                        if (now - lastUiTick >= 200L) {
                            lastUiTick = now
                            val partProgress = if (totalBytes > 0L) {
                                (downloaded.toDouble() / totalBytes.toDouble()).toFloat().coerceIn(0f, 1f)
                            } else {
                                0f
                            }
                            val mbDone = downloaded / (1024.0 * 1024.0)
                            val mbTotal = if (totalBytes > 0L) totalBytes / (1024.0 * 1024.0) else -1.0
                            val text = if (mbTotal > 0.0) {
                                String.format("%s · %.0f / %.0f MB", label, mbDone, mbTotal)
                            } else {
                                String.format("%s · %.0f MB", label, mbDone)
                            }
                            _downloadState.value = _downloadState.value.copy(
                                progress = (baseProgress + partProgress * weight).coerceIn(0f, 1f),
                                statusText = text
                            )
                        }
                    }
                    output.flush()
                }
            }

            if (!isActive) throw CancellationException("Download cancelled")
            if (destination.exists()) destination.delete()
            if (!partFile.renameTo(destination)) {
                error("Could not finalize downloaded file ${destination.name}")
            }
        } finally {
            conn.disconnect()
        }
    }

    private fun openRedirectedConnection(rawUrl: String, rangeStart: Long): HttpURLConnection {
        var currentUrl = rawUrl
        repeat(8) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 20_000
                readTimeout = 45_000
                setRequestProperty("User-Agent", "Parley-Android/1.0")
                if (rangeStart > 0L) {
                    setRequestProperty("Range", "bytes=$rangeStart-")
                }
            }
            val code = conn.responseCode
            if (code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 || code == 308
            ) {
                val location = conn.getHeaderField("Location")
                conn.disconnect()
                if (location.isNullOrBlank()) {
                    error("Redirect missing Location header")
                }
                currentUrl = URL(URL(currentUrl), location).toString()
            } else {
                return conn
            }
        }
        error("Too many HTTP redirects")
    }
}

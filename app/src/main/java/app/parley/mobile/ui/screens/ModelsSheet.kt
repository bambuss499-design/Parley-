package app.parley.mobile.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Memory
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.parley.mobile.data.DownloadState
import app.parley.mobile.model.EnginePhase
import app.parley.mobile.model.EngineStatus
import app.parley.mobile.model.LocalModelSpec
import app.parley.mobile.ui.theme.LocalParleyPalette
import app.parley.mobile.ui.theme.frutigerGlass

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ModelsSheet(
    models: List<LocalModelSpec>,
    downloadedIds: Set<String>,
    engineStatus: EngineStatus,
    downloadState: DownloadState,
    ramSummary: String,
    onDownload: (LocalModelSpec) -> Unit,
    onCancelDownload: () -> Unit,
    onLoadModel: (LocalModelSpec) -> Unit,
    onUnloadModel: () -> Unit,
    onDeleteModel: (LocalModelSpec) -> Unit,
    onImportCustom: (Uri, Uri?, String?, Boolean) -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalParleyPalette.current
    var showImportDialog by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = palette.bgMid,
        contentColor = palette.textPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Unrestricted Local Models",
                        style = MaterialTheme.typography.titleLarge,
                        color = palette.textPrimary
                    )
                    Text(
                        text = ramSummary,
                        color = palette.textSecondary,
                        fontSize = 12.sp
                    )
                }
                OutlinedButton(
                    onClick = { showImportDialog = true },
                    shape = RoundedCornerShape(16.dp)
                ) {
                    Icon(Icons.Rounded.FolderOpen, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.size(6.dp))
                    Text("Import GGUF", fontSize = 12.5.sp)
                }
            }

            if (downloadState.error != null) {
                Text(
                    text = "Download issue: ${downloadState.error}",
                    color = palette.statusError,
                    fontSize = 12.5.sp
                )
            }

            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(440.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(models, key = { it.id }) { spec ->
                    val isDownloaded = spec.id in downloadedIds
                    val isLoaded = engineStatus.loadedModelId == spec.id &&
                        engineStatus.phase != EnginePhase.UNLOADED &&
                        engineStatus.phase != EnginePhase.ERROR
                    val isLoadingThis = engineStatus.loadedModelId == spec.id &&
                        engineStatus.phase == EnginePhase.LOADING
                    val isDownloadingThis = downloadState.isDownloading &&
                        downloadState.activeModelId == spec.id

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .frutigerGlass(
                                palette = palette,
                                shape = RoundedCornerShape(22.dp),
                                elevated = isLoaded,
                                prismBorder = isLoaded
                            )
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.Top
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = spec.name,
                                    color = palette.textPrimary,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.5.sp
                                )
                                Text(
                                    text = spec.badge + " · " + formatMb(spec.totalApproxMb),
                                    color = palette.accentPrimary,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 12.sp
                                )
                            }

                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                if (spec.supportsVision) {
                                    TagPill(
                                        icon = Icons.Rounded.Image,
                                        text = "Vision",
                                        tint = palette.accentSecondary
                                    )
                                }
                                if (spec.supportsThinking) {
                                    TagPill(
                                        icon = Icons.Rounded.AutoAwesome,
                                        text = "Think",
                                        tint = palette.accentPrimary
                                    )
                                }
                            }
                        }

                        Text(
                            text = spec.subtitle,
                            color = palette.textSecondary,
                            fontSize = 12.5.sp,
                            lineHeight = 17.sp
                        )
                        Text(
                            text = spec.ramNote,
                            color = palette.textSecondary.copy(alpha = 0.85f),
                            fontSize = 11.5.sp
                        )

                        if (isDownloadingThis) {
                            LinearProgressIndicator(
                                progress = { downloadState.progress },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(7.dp)
                                    .clip(RoundedCornerShape(4.dp)),
                                color = palette.accentPrimary
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = downloadState.statusText,
                                    color = palette.textSecondary,
                                    fontSize = 12.sp
                                )
                                TextButton(onClick = onCancelDownload) {
                                    Icon(Icons.Rounded.Pause, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.size(4.dp))
                                    Text("Pause")
                                }
                            }
                        } else {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                when {
                                    isLoadingThis -> {
                                        Text(
                                            text = "Loading into RAM...",
                                            color = palette.accentPrimary,
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 13.sp
                                        )
                                    }

                                    isLoaded -> {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Icon(
                                                Icons.Rounded.CheckCircle,
                                                contentDescription = null,
                                                tint = palette.statusSuccess,
                                                modifier = Modifier.size(18.dp)
                                            )
                                            Text(
                                                text = "Active in RAM",
                                                color = palette.statusSuccess,
                                                fontWeight = FontWeight.SemiBold,
                                                fontSize = 13.sp
                                            )
                                        }
                                        OutlinedButton(onClick = onUnloadModel) {
                                            Text("Unload", fontSize = 12.sp)
                                        }
                                    }

                                    isDownloaded -> {
                                        Button(
                                            onClick = { onLoadModel(spec) },
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = palette.accentPrimary
                                            ),
                                            shape = RoundedCornerShape(14.dp)
                                        ) {
                                            Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(17.dp))
                                            Spacer(Modifier.size(4.dp))
                                            Text("Load Model", fontSize = 13.sp)
                                        }
                                        IconButton(onClick = { onDeleteModel(spec) }) {
                                            Icon(
                                                Icons.Rounded.DeleteOutline,
                                                contentDescription = "Delete model files",
                                                tint = palette.statusError
                                            )
                                        }
                                    }

                                    else -> {
                                        Button(
                                            onClick = { onDownload(spec) },
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = palette.accentPrimary
                                            ),
                                            shape = RoundedCornerShape(14.dp)
                                        ) {
                                            Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(17.dp))
                                            Spacer(Modifier.size(6.dp))
                                            Text("Download (${formatMb(spec.totalApproxMb)})", fontSize = 13.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
        }
    }

    if (showImportDialog) {
        ImportGgufDialog(
            onConfirm = { mUri, pUri, title, think ->
                showImportDialog = false
                onImportCustom(mUri, pUri, title, think)
            },
            onDismiss = { showImportDialog = false }
        )
    }
}

@Composable
private fun TagPill(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    text: String,
    tint: Color
) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(tint.copy(alpha = 0.14f))
            .padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp)
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(13.dp))
        Text(text = text, color = tint, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun ImportGgufDialog(
    onConfirm: (Uri, Uri?, String?, Boolean) -> Unit,
    onDismiss: () -> Unit
) {
    var modelUri by remember { mutableStateOf<Uri?>(null) }
    var mmprojUri by remember { mutableStateOf<Uri?>(null) }
    var displayName by remember { mutableStateOf("") }
    var supportsThinking by remember { mutableStateOf(false) }

    val modelPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri -> if (uri != null) modelUri = uri }

    val mmprojPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri -> if (uri != null) mmprojUri = uri }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Import Local GGUF") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Pick any quantized .gguf file from phone storage, plus an optional mmproj.gguf vision projector.",
                    fontSize = 13.sp
                )
                OutlinedTextField(
                    value = displayName,
                    onValueChange = { displayName = it },
                    label = { Text("Display Name (optional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedButton(
                    onClick = { modelPicker.launch(arrayOf("*/*")) },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Rounded.Memory, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.size(6.dp))
                    Text(if (modelUri == null) "Select Model .gguf *" else "Model Selected ✓")
                }
                OutlinedButton(
                    onClick = { mmprojPicker.launch(arrayOf("*/*")) },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Rounded.Image, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.size(6.dp))
                    Text(if (mmprojUri == null) "Select Vision mmproj .gguf (Optional)" else "Vision Projector Selected ✓")
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Supports <think> reasoning", fontSize = 13.sp)
                    Switch(checked = supportsThinking, onCheckedChange = { supportsThinking = it })
                }
            }
        },
        confirmButton = {
            Button(
                enabled = modelUri != null,
                onClick = {
                    val m = modelUri ?: return@Button
                    onConfirm(m, mmprojUri, displayName.trim().ifEmpty { null }, supportsThinking)
                }
            ) {
                Text("Import & Load")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        }
    )
}

private fun formatMb(mb: Long): String {
    return if (mb >= 1024L) {
        String.format("%.2f GB", mb / 1024.0)
    } else {
        "$mb MB"
    }
}

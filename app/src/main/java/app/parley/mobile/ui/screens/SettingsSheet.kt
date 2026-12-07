package app.parley.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.parley.mobile.data.UserSettings
import app.parley.mobile.model.ThemeStyle
import app.parley.mobile.ui.theme.parleyMono
import app.parley.mobile.ui.theme.LocalParleyPalette
import app.parley.mobile.ui.theme.frutigerGlass
import app.parley.mobile.ui.theme.paletteFor

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun SettingsSheet(
    settings: UserSettings,
    ramSummary: String,
    systemInfo: String,
    onSelectTheme: (ThemeStyle) -> Unit,
    onToggleMechanicalKeys: (Boolean) -> Unit,
    onToggleSpaceTheme: (Boolean) -> Unit,
    onToggleParticles: (Boolean) -> Unit,
    onToggleArenaApi: (Boolean) -> Unit,
    onSetArenaModel: (String) -> Unit,
    onToggleArenaPersonality: (Boolean) -> Unit,
    onSaveArenaKey: (String) -> Unit,
    onClearArenaKey: () -> Unit,
    onUpdateSettings: (
        contextSize: Int?,
        threadCount: Int?,
        maxTokens: Int?,
        enableThinking: Boolean?,
        voiceAutoContinue: Boolean?,
        voiceAutoSpeak: Boolean?
    ) -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalParleyPalette.current
    var apiKeyInput by remember { mutableStateOf("") }
    var apiModelInput by remember(settings.arenaApiModel) { mutableStateOf(settings.arenaApiModel) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = palette.bgMid,
        contentColor = palette.textPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text(
                text = "Appearance & Local Engine",
                style = MaterialTheme.typography.titleLarge,
                color = palette.textPrimary
            )

            // Theme Studio
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Appearance",
                    color = palette.textSecondary,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.5.sp
                )

                ThemeStyle.entries.forEach { style ->
                    val swatchPalette = paletteFor(style, androidx.compose.foundation.isSystemInDarkTheme())
                    val selected = settings.theme == style
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .frutigerGlass(
                                palette = palette,
                                shape = RoundedCornerShape(18.dp),
                                elevated = selected,
                                prismBorder = selected
                            )
                            .clickable { onSelectTheme(style) }
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .background(swatchPalette.accentPrimary)
                                .border(2.dp, palette.glassBorder, CircleShape),
                            contentAlignment = Alignment.Center
                        ) {
                            if (selected) {
                                Icon(
                                    Icons.Rounded.Check,
                                    contentDescription = null,
                                    tint = if (swatchPalette.isDark) Color(0xFF0B1022) else Color.White,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = style.label,
                                color = palette.textPrimary,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 14.5.sp
                            )
                            Text(
                                text = style.subtitle,
                                color = palette.textSecondary,
                                fontSize = 12.sp
                            )
                        }
                    }
                }
            }

            // Mechanical keycap sounds while typing or generating text.
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .frutigerGlass(palette, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Mechanical keys", color = palette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp)
                    Text(
                        "Play a soft synthesised keycap click while you type and while the AI writes. Generated on your phone; no audio is downloaded.",
                        color = palette.textSecondary,
                        fontSize = 12.sp
                    )
                }
                Switch(
                    checked = settings.mechanicalKeys,
                    onCheckedChange = onToggleMechanicalKeys
                )
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .frutigerGlass(palette, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Theme song", color = palette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp)
                    Text(
                        "Loop an original 32-second NASA-style orbital ambience while Parley is open. Generated on your phone; nothing is downloaded.",
                        color = palette.textSecondary,
                        fontSize = 12.sp
                    )
                }
                Switch(checked = settings.spaceTheme, onCheckedChange = onToggleSpaceTheme)
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .frutigerGlass(palette, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Background particles", color = palette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp)
                    Text(
                        "Slow drifting stars behind the chat. Off by default and skipped when Android asks for reduced motion.",
                        color = palette.textSecondary,
                        fontSize = 12.sp
                    )
                }
                Switch(checked = settings.particles, onCheckedChange = onToggleParticles)
            }

            // Galaxy A56 / Device Tuning
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .frutigerGlass(palette, RoundedCornerShape(22.dp), elevated = true)
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = "Mid-Range & Galaxy A56 Tuning",
                    color = palette.textPrimary,
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp
                )
                Text(
                    text = ramSummary,
                    color = palette.accentPrimary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium
                )

                Text("Context Window (Reload model to apply)", color = palette.textSecondary, fontSize = 12.5.sp)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(2048, 4096, 6144, 8192).forEach { ctx ->
                        FilterChip(
                            selected = settings.contextSize == ctx,
                            onClick = { onUpdateSettings(ctx, null, null, null, null, null) },
                            label = { Text("${ctx / 1024}K") }
                        )
                    }
                }

                Text("CPU Inference Threads (Exynos 1580 optimal: 4)", color = palette.textSecondary, fontSize = 12.5.sp)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(2, 4, 6, 8).forEach { t ->
                        FilterChip(
                            selected = settings.threadCount == t,
                            onClick = { onUpdateSettings(null, t, null, null, null, null) },
                            label = { Text("$t threads") }
                        )
                    }
                }

                Text("Max Tokens per Reply", color = palette.textSecondary, fontSize = 12.5.sp)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(384, 768, 1280, 2048, 4096).forEach { tok ->
                        FilterChip(
                            selected = settings.maxTokens == tok,
                            onClick = { onUpdateSettings(null, null, tok, null, null, null) },
                            label = { Text("$tok") }
                        )
                    }
                }

                ToggleRow(
                    title = "Enable Thinking Mode (<think>)",
                    subtitle = "Show step-by-step local reasoning on Qwen3 models",
                    checked = settings.enableThinking,
                    onCheckedChange = { onUpdateSettings(null, null, null, it, null, null) }
                )

                ToggleRow(
                    title = "Voice Auto-Speak Replies",
                    subtitle = "Read replies aloud automatically during Voice Mode",
                    checked = settings.voiceAutoSpeak,
                    onCheckedChange = { onUpdateSettings(null, null, null, null, null, it) }
                )

                ToggleRow(
                    title = "Hands-Free Voice Loop",
                    subtitle = "Automatically listen again after AI finishes speaking",
                    checked = settings.voiceAutoContinue,
                    onCheckedChange = { onUpdateSettings(null, null, null, null, it, null) }
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Arena API (optional)",
                    color = palette.textSecondary,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.5.sp
                )
                Text(
                    text = "Use a cloud model instead of a local GGUF. Your key is sent only to api.arena.ai and is stored encrypted with Android Keystore. Cloud usage is billed by Arena.",
                    color = palette.textSecondary,
                    fontSize = 12.sp,
                    lineHeight = 17.sp
                )
                ToggleRow(
                    title = "Use Arena API for new messages",
                    subtitle = "Local engine stays installed; this only changes where replies come from",
                    checked = settings.arenaApiEnabled,
                    onCheckedChange = onToggleArenaApi
                )
                OutlinedTextField(
                    value = apiModelInput,
                    onValueChange = {
                        apiModelInput = it
                        onSetArenaModel(it)
                    },
                    label = { Text("Model ID") },
                    placeholder = { Text("coding-router-preview") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                ToggleRow(
                    title = "Send the selected personality",
                    subtitle = "Safety and accurate model identity always stay in the system prompt",
                    checked = settings.arenaUsePersonality,
                    onCheckedChange = onToggleArenaPersonality
                )
                OutlinedTextField(
                    value = apiKeyInput,
                    onValueChange = { apiKeyInput = it },
                    label = { Text("Arena API key") },
                    placeholder = { Text(if (settings.hasArenaApiKey) "Saved - paste a new key to replace" else "Paste your key") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            onSaveArenaKey(apiKeyInput)
                            apiKeyInput = ""
                        },
                        enabled = apiKeyInput.isNotBlank()
                    ) { Text("Save key") }
                    if (settings.hasArenaApiKey) {
                        Button(onClick = onClearArenaKey) { Text("Remove key") }
                    }
                }
                Text(
                    text = "Keys are never shown again or written to chat history. Android backup may exclude the encrypted value; re-enter it after moving phones.",
                    color = palette.textSecondary,
                    fontSize = 11.sp,
                    lineHeight = 16.sp
                )
            }

            if (systemInfo.isNotBlank()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .frutigerGlass(palette, RoundedCornerShape(18.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text(
                        text = "Native KleidiAI / ggml Backend",
                        color = palette.textPrimary,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.sp
                    )
                    Text(
                        text = systemInfo,
                        color = palette.textSecondary,
                        fontFamily = parleyMono,
                        fontSize = 11.sp,
                        lineHeight = 15.sp
                    )
                }
            }

            Spacer(Modifier.height(20.dp))
        }
    }
}

@Composable
private fun ToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    val palette = LocalParleyPalette.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            Text(subtitle, color = palette.textSecondary, fontSize = 11.5.sp)
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

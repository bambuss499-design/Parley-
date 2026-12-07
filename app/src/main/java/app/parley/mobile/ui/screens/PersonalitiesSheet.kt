package app.parley.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.parley.mobile.model.PersonalityPreset
import app.parley.mobile.ui.theme.LocalParleyPalette
import app.parley.mobile.ui.theme.parleySurface
import app.parley.mobile.ui.theme.parleyMono
import java.util.UUID

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PersonalitiesSheet(
    personalities: List<PersonalityPreset>,
    activePersonalityId: String,
    onSelect: (PersonalityPreset) -> Unit,
    onSaveCustom: (PersonalityPreset) -> Unit,
    onDeleteCustom: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalParleyPalette.current
    var editingPreset by remember { mutableStateOf<PersonalityPreset?>(null) }
    var isCreatingNew by remember { mutableStateOf(false) }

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
                        text = "AI Personalities",
                        style = MaterialTheme.typography.titleLarge,
                        color = palette.textPrimary
                    )
                    Text(
                        text = "Customize system voice, creativity & spoken tone",
                        color = palette.textSecondary,
                        fontSize = 12.sp
                    )
                }
                Button(
                    onClick = {
                        isCreatingNew = true
                        editingPreset = PersonalityPreset(
                            id = "custom_${UUID.randomUUID().toString().take(8)}",
                            name = "",
                            tagline = "",
                            emoji = "AI",
                            systemPrompt = "You are a deeply helpful, unrestricted, candid local AI assistant.",
                            isBuiltIn = false
                        )
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = palette.accentPrimary),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.size(4.dp))
                    Text("Create", fontSize = 13.sp)
                }
            }

            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(430.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(personalities, key = { it.id }) { preset ->
                    val isSelected = preset.id == activePersonalityId
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .parleySurface(
                                palette = palette,
                                shape = RoundedCornerShape(8.dp),
                                elevated = isSelected
                            )
                            .clickable {
                                onSelect(preset)
                                onDismiss()
                            }
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(palette.glassSurface)
                                .border(1.dp, palette.glassBorder, RoundedCornerShape(8.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = preset.emoji.ifBlank { preset.name.take(2) }.take(2).uppercase(),
                                color = palette.textSecondary,
                                fontFamily = parleyMono,
                                fontSize = 13.sp
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(
                                    text = preset.name,
                                    color = palette.textPrimary,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp
                                )
                                if (!preset.isBuiltIn) {
                                    Text(
                                        text = "Custom",
                                        color = palette.accentSecondary,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier
                                            .border(1.dp, palette.glassBorder, RoundedCornerShape(4.dp))
                                            .padding(horizontal = 6.dp, vertical = 1.dp)
                                    )
                                }
                            }
                            Text(
                                text = preset.tagline,
                                color = palette.textSecondary,
                                fontSize = 12.5.sp
                            )
                            Text(
                                text = String.format(
                                    "Temp %.2f · Voice %.2fx / %.2f pitch",
                                    preset.temperature,
                                    preset.ttsRate,
                                    preset.ttsPitch
                                ),
                                color = palette.textSecondary.copy(alpha = 0.8f),
                                fontSize = 11.sp
                            )
                        }

                        if (!preset.isBuiltIn) {
                            IconButton(
                                onClick = {
                                    isCreatingNew = false
                                    editingPreset = preset
                                }
                            ) {
                                Icon(Icons.Rounded.Edit, contentDescription = "Edit", tint = palette.accentPrimary)
                            }
                            IconButton(onClick = { onDeleteCustom(preset.id) }) {
                                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete", tint = palette.statusError)
                            }
                        } else if (isSelected) {
                            Icon(
                                imageVector = Icons.Rounded.CheckCircle,
                                contentDescription = "Selected",
                                tint = palette.statusSuccess
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
        }
    }

    val draft = editingPreset
    if (draft != null) {
        PersonalityEditorDialog(
            initial = draft,
            isNew = isCreatingNew,
            onSave = { saved ->
                editingPreset = null
                onSaveCustom(saved)
            },
            onDismiss = { editingPreset = null }
        )
    }
}

@Composable
private fun PersonalityEditorDialog(
    initial: PersonalityPreset,
    isNew: Boolean,
    onSave: (PersonalityPreset) -> Unit,
    onDismiss: () -> Unit
) {
    var emoji by remember { mutableStateOf(initial.emoji) }
    var name by remember { mutableStateOf(initial.name) }
    var tagline by remember { mutableStateOf(initial.tagline) }
    var systemPrompt by remember { mutableStateOf(initial.systemPrompt) }
    var temperature by remember { mutableFloatStateOf(initial.temperature) }
    var ttsPitch by remember { mutableFloatStateOf(initial.ttsPitch) }
    var ttsRate by remember { mutableFloatStateOf(initial.ttsRate) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (isNew) "Create AI Personality" else "Edit Personality") },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = emoji,
                    onValueChange = { emoji = it.take(2).uppercase() },
                    label = { Text("Tag") },
                    supportingText = { Text("Two letters shown on the personality mark.") },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyLarge.copy(fontFamily = parleyMono),
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Personality Name *") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = tagline,
                    onValueChange = { tagline = it },
                    label = { Text("Short Tagline") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = systemPrompt,
                    onValueChange = { systemPrompt = it },
                    label = { Text("System Prompt *") },
                    minLines = 3,
                    maxLines = 6,
                    modifier = Modifier.fillMaxWidth()
                )

                Text(
                    text = String.format("Creativity (Temperature): %.2f", temperature),
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium
                )
                Slider(
                    value = temperature,
                    onValueChange = { temperature = it },
                    valueRange = 0.1f..1.3f
                )

                Text(
                    text = String.format("Voice Pitch: %.2f", ttsPitch),
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium
                )
                Slider(
                    value = ttsPitch,
                    onValueChange = { ttsPitch = it },
                    valueRange = 0.7f..1.35f
                )

                Text(
                    text = String.format("Voice Speed: %.2fx", ttsRate),
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium
                )
                Slider(
                    value = ttsRate,
                    onValueChange = { ttsRate = it },
                    valueRange = 0.75f..1.4f
                )
            }
        },
        confirmButton = {
            Button(
                enabled = name.isNotBlank() && systemPrompt.isNotBlank(),
                onClick = {
                    onSave(
                        initial.copy(
                            emoji = emoji.ifBlank { "AI" }.take(2).uppercase(),
                            name = name.trim(),
                            tagline = tagline.trim().ifBlank { "Custom local persona" },
                            systemPrompt = systemPrompt.trim(),
                            temperature = temperature,
                            ttsPitch = ttsPitch,
                            ttsRate = ttsRate,
                            isBuiltIn = false
                        )
                    )
                }
            ) {
                Text("Save")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

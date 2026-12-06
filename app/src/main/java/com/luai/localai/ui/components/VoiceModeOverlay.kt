package com.luai.localai.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoMode
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.luai.localai.model.PersonalityPreset
import com.luai.localai.ui.theme.LocalLuaiPalette
import com.luai.localai.ui.theme.frutigerGlass
import com.luai.localai.voice.VoiceOrbState
import com.luai.localai.voice.VoiceUiState

@Composable
fun VoiceModeOverlay(
    voiceState: VoiceUiState,
    personality: PersonalityPreset,
    assistantCaption: String,
    autoContinue: Boolean,
    onToggleAutoContinue: () -> Unit,
    onOrbClick: () -> Unit,
    onStopVoiceTurn: () -> Unit,
    onClose: () -> Unit
) {
    val palette = LocalLuaiPalette.current
    val infinite = rememberInfiniteTransition(label = "voice_orb")
    val rotation by infinite.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 8500, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "orb_rotation"
    )
    val idleBreath by infinite.animateFloat(
        initialValue = 0.96f,
        targetValue = 1.05f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 2200),
            repeatMode = RepeatMode.Reverse
        ),
        label = "orb_breath"
    )
    val smoothedRms by animateFloatAsState(
        targetValue = voiceState.rmsLevel,
        animationSpec = tween(durationMillis = 90),
        label = "rms"
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(
                        palette.bgTop.copy(alpha = 0.96f),
                        palette.bgMid.copy(alpha = 0.97f),
                        palette.bgBottom.copy(alpha = 0.98f)
                    )
                )
            )
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 20.dp, vertical = 14.dp)
    ) {
        Column(
            modifier = Modifier.fillMaxSize(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.SpaceBetween
        ) {
            // Top bar
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    modifier = Modifier
                        .frutigerGlass(palette, RoundedCornerShape(50), elevated = true, prismBorder = true)
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(personality.emoji, fontSize = 16.sp)
                    Column {
                        Text(
                            text = "${personality.name} · Voice",
                            color = palette.textPrimary,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = if (voiceState.isOfflineRecognizer) "100% On-Device STT + TTS" else "Local Voice Mode",
                            color = palette.textSecondary,
                            fontSize = 11.sp
                        )
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Surface(
                        shape = CircleShape,
                        color = if (autoContinue) palette.accentPrimary.copy(alpha = 0.2f) else palette.glassSurface,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(onClick = onToggleAutoContinue)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.AutoMode,
                                contentDescription = "Hands-free loop",
                                tint = if (autoContinue) palette.accentPrimary else palette.textSecondary,
                                modifier = Modifier.size(16.dp)
                            )
                            Text(
                                text = if (autoContinue) "Loop On" else "Loop Off",
                                color = if (autoContinue) palette.accentPrimary else palette.textSecondary,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }

                    IconButton(
                        onClick = onClose,
                        modifier = Modifier.frutigerGlass(palette, CircleShape, elevated = true)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = "Exit Voice Mode",
                            tint = palette.textPrimary
                        )
                    }
                }
            }

            // Center Aero-Prism Orb + Live Transcript
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Box(
                    modifier = Modifier
                        .size(240.dp)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = onOrbClick
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        val center = Offset(size.width / 2f, size.height / 2f)
                        val baseRadius = size.minDimension * 0.30f
                        val scaleFactor = when (voiceState.orbState) {
                            VoiceOrbState.LISTENING -> 1.0f + smoothedRms * 0.24f
                            VoiceOrbState.SPEAKING -> 1.03f + (idleBreath - 0.96f) * 1.4f
                            VoiceOrbState.THINKING -> 0.95f + (idleBreath - 0.96f) * 1.1f
                            else -> idleBreath
                        }
                        val orbR = baseRadius * scaleFactor

                        // Outer Pride aura bloom
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(
                                    palette.prideGradient.first().copy(alpha = 0.32f),
                                    palette.prideGradient[palette.prideGradient.size / 2].copy(alpha = 0.22f),
                                    Color.Transparent
                                ),
                                center = center,
                                radius = orbR * 1.68f
                            ),
                            center = center,
                            radius = orbR * 1.68f
                        )

                        // Rotating Pride prism ring
                        rotate(degrees = rotation, pivot = center) {
                            drawCircle(
                                brush = Brush.sweepGradient(
                                    colors = palette.prideGradient + palette.prideGradient.first(),
                                    center = center
                                ),
                                radius = orbR * 1.14f,
                                center = center,
                                style = Stroke(width = 7.dp.toPx(), cap = StrokeCap.Round)
                            )
                        }

                        // Core Frutiger Aero glossy liquid sphere
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.95f),
                                    palette.accentSecondary.copy(alpha = 0.88f),
                                    palette.accentPrimary.copy(alpha = 0.95f)
                                ),
                                center = Offset(center.x - orbR * 0.26f, center.y - orbR * 0.30f),
                                radius = orbR * 1.38f
                            ),
                            center = center,
                            radius = orbR
                        )

                        // Specular glass crescent reflection on top half
                        drawOval(
                            brush = Brush.verticalGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.78f),
                                    Color.White.copy(alpha = 0.05f)
                                )
                            ),
                            topLeft = Offset(center.x - orbR * 0.62f, center.y - orbR * 0.84f),
                            size = Size(orbR * 1.24f, orbR * 0.66f)
                        )
                    }

                    Icon(
                        imageVector = when (voiceState.orbState) {
                            VoiceOrbState.LISTENING -> Icons.Rounded.Mic
                            VoiceOrbState.SPEAKING -> Icons.Rounded.GraphicEq
                            else -> Icons.Rounded.Mic
                        },
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(38.dp)
                    )
                }

                Spacer(modifier = Modifier.height(14.dp))

                Text(
                    text = voiceState.statusNote,
                    color = palette.textPrimary,
                    style = MaterialTheme.typography.titleMedium,
                    textAlign = TextAlign.Center
                )

                Spacer(modifier = Modifier.height(16.dp))

                // Live captions box
                if (voiceState.partialTranscript.isNotBlank() || assistantCaption.isNotBlank()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(170.dp)
                            .frutigerGlass(palette, RoundedCornerShape(24.dp), elevated = true)
                            .verticalScroll(rememberScrollState())
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        if (voiceState.partialTranscript.isNotBlank()) {
                            Text(
                                text = "You: ${voiceState.partialTranscript}",
                                color = palette.accentPrimary,
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.Medium
                            )
                        }
                        if (assistantCaption.isNotBlank()) {
                            Text(
                                text = assistantCaption,
                                color = palette.textPrimary,
                                fontSize = 14.5.sp,
                                lineHeight = 21.sp
                            )
                        }
                    }
                }
            }

            // Bottom quick action bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 10.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    modifier = Modifier
                        .frutigerGlass(palette, RoundedCornerShape(32.dp), elevated = true)
                        .clickable(onClick = onOrbClick)
                        .padding(horizontal = 22.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Mic,
                        contentDescription = "Speak",
                        tint = palette.accentPrimary
                    )
                    Text(
                        text = when (voiceState.orbState) {
                            VoiceOrbState.LISTENING -> "Finish Listening"
                            VoiceOrbState.SPEAKING -> "Interrupt & Speak"
                            VoiceOrbState.THINKING -> "Cancel & Speak"
                            else -> "Tap to Speak"
                        },
                        color = palette.textPrimary,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.sp
                    )
                }

                if (voiceState.orbState == VoiceOrbState.SPEAKING || voiceState.orbState == VoiceOrbState.THINKING) {
                    Spacer(modifier = Modifier.size(12.dp))
                    IconButton(
                        onClick = onStopVoiceTurn,
                        modifier = Modifier
                            .size(50.dp)
                            .frutigerGlass(palette, CircleShape, elevated = true)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Stop,
                            contentDescription = "Stop",
                            tint = palette.statusError
                        )
                    }
                }
            }
        }
    }
}

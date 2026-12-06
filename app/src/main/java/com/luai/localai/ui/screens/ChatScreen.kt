package com.luai.localai.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Menu
import androidx.compose.material.icons.rounded.Memory
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Psychology
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.luai.localai.model.ChatMessage
import com.luai.localai.model.EnginePhase
import com.luai.localai.model.MessageRole
import com.luai.localai.ui.MainViewModel
import com.luai.localai.ui.components.AeroBackground
import com.luai.localai.ui.components.MarkdownText
import com.luai.localai.ui.components.VoiceModeOverlay
import com.luai.localai.ui.theme.LocalLuaiPalette
import com.luai.localai.ui.theme.frutigerGlass
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

@Composable
fun LuaiMainScreen(viewModel: MainViewModel) {
    val palette = LocalLuaiPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)

    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val engineStatus by viewModel.engineStatus.collectAsStateWithLifecycle()
    val downloadState by viewModel.downloadState.collectAsStateWithLifecycle()
    val conversations by viewModel.conversations.collectAsStateWithLifecycle()
    val activeConversationId by viewModel.activeConversationId.collectAsStateWithLifecycle()
    val messages by viewModel.messages.collectAsStateWithLifecycle()
    val personalities by viewModel.personalities.collectAsStateWithLifecycle()
    val activePersonality by viewModel.activePersonality.collectAsStateWithLifecycle()
    val models by viewModel.models.collectAsStateWithLifecycle()
    val activeModel by viewModel.activeModel.collectAsStateWithLifecycle()
    val downloadedIds by viewModel.downloadedModelIds.collectAsStateWithLifecycle()
    val pendingImages by viewModel.pendingImages.collectAsStateWithLifecycle()
    val streaming by viewModel.streaming.collectAsStateWithLifecycle()
    val voiceUiState by viewModel.voiceUiState.collectAsStateWithLifecycle()
    val isVoiceOpen by viewModel.isVoiceOverlayOpen.collectAsStateWithLifecycle()
    val voiceCaption by viewModel.voiceAssistantCaption.collectAsStateWithLifecycle()
    val bannerMessage by viewModel.bannerMessage.collectAsStateWithLifecycle()
    val systemInfo by viewModel.systemInfoText.collectAsStateWithLifecycle()

    var showModelsSheet by remember { mutableStateOf(false) }
    var showPersonalitiesSheet by remember { mutableStateOf(false) }
    var showSettingsSheet by remember { mutableStateOf(false) }
    var composerText by remember { mutableStateOf("") }
    var showAttachMenu by remember { mutableStateOf(false) }
    var pendingCameraUri by remember { mutableStateOf<Uri?>(null) }

    val galleryLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) viewModel.attachImage(uri)
    }

    val cameraLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture()
    ) { success ->
        val uri = pendingCameraUri
        if (success && uri != null) {
            viewModel.attachImage(uri)
        }
    }

    fun launchCameraCapture() {
        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
        val file = File(dir, "capture_${System.currentTimeMillis()}.jpg")
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        pendingCameraUri = uri
        cameraLauncher.launch(uri)
    }

    val cameraPermLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) launchCameraCapture()
        else viewModel.showBanner("Camera permission is needed to take photos.")
    }

    val micPermLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) viewModel.openVoiceMode()
        else viewModel.showBanner("Microphone permission is needed for Voice Mode.")
    }

    val notifPermLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { _ -> }

    fun requestStartVoice() {
        val granted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) viewModel.openVoiceMode()
        else micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
    }

    fun requestCamera() {
        val granted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) launchCameraCapture()
        else cameraPermLauncher.launch(Manifest.permission.CAMERA)
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(
                drawerContainerColor = palette.bgMid,
                drawerContentColor = palette.textPrimary,
                modifier = Modifier.width(304.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxHeight()
                        .statusBarsPadding()
                        .navigationBarsPadding()
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Parley",
                            style = MaterialTheme.typography.headlineMedium,
                            color = palette.textPrimary
                        )
                        Text(
                            text = "100% Local",
                            color = palette.accentSecondary,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .background(palette.accentSecondary.copy(alpha = 0.14f))
                                .padding(horizontal = 9.dp, vertical = 4.dp)
                        )
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .frutigerGlass(palette, RoundedCornerShape(18.dp), elevated = true, prismBorder = true)
                            .clickable {
                                viewModel.createNewChat()
                                scope.launch { drawerState.close() }
                            }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(Icons.Rounded.EditNote, contentDescription = null, tint = palette.accentPrimary)
                        Text(
                            text = "New Local Chat",
                            color = palette.textPrimary,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 14.5.sp
                        )
                    }

                    Text(
                        text = "Conversations",
                        color = palette.textSecondary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(top = 4.dp)
                    )

                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        items(conversations, key = { it.id }) { conv ->
                            val selected = conv.id == activeConversationId
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(
                                        if (selected) palette.accentPrimary.copy(alpha = 0.16f)
                                        else Color.Transparent
                                    )
                                    .clickable {
                                        viewModel.selectConversation(conv.id)
                                        scope.launch { drawerState.close() }
                                    }
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    Icons.Rounded.ChatBubbleOutline,
                                    contentDescription = null,
                                    tint = if (selected) palette.accentPrimary else palette.textSecondary,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(Modifier.size(10.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = conv.title,
                                        color = palette.textPrimary,
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                        fontSize = 13.5.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    if (conv.lastPreview.isNotBlank()) {
                                        Text(
                                            text = conv.lastPreview,
                                            color = palette.textSecondary,
                                            fontSize = 11.5.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                                IconButton(
                                    onClick = { viewModel.deleteConversation(conv.id) },
                                    modifier = Modifier.size(28.dp)
                                ) {
                                    Icon(
                                        Icons.Rounded.DeleteOutline,
                                        contentDescription = "Delete chat",
                                        tint = palette.textSecondary.copy(alpha = 0.7f),
                                        modifier = Modifier.size(16.dp)
                                    )
                                }
                            }
                        }
                    }

                    HorizontalDivider(color = palette.glassBorder.copy(alpha = 0.4f))

                    DrawerActionRow(
                        icon = Icons.Rounded.Memory,
                        label = "Models (${engineStatus.loadedModelName ?: "None loaded"})",
                        onClick = {
                            scope.launch { drawerState.close() }
                            showModelsSheet = true
                        }
                    )
                    DrawerActionRow(
                        icon = Icons.Rounded.Psychology,
                        label = "Personalities (${activePersonality.emoji} ${activePersonality.name})",
                        onClick = {
                            scope.launch { drawerState.close() }
                            showPersonalitiesSheet = true
                        }
                    )
                    DrawerActionRow(
                        icon = Icons.Rounded.Tune,
                        label = "Themes & Device Tuning",
                        onClick = {
                            scope.launch { drawerState.close() }
                            viewModel.refreshSystemInfo()
                            showSettingsSheet = true
                        }
                    )
                }
            }
        }
    ) {
        AeroBackground {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .statusBarsPadding()
                    .navigationBarsPadding()
                    .imePadding()
            ) {
                // Top Glass Header
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        IconButton(
                            onClick = { scope.launch { drawerState.open() } },
                            modifier = Modifier
                                .size(40.dp)
                                .frutigerGlass(palette, CircleShape, elevated = true)
                        ) {
                            Icon(Icons.Rounded.Menu, contentDescription = "Chats", tint = palette.textPrimary)
                        }

                        // Active Personality Selector Pill
                        Row(
                            modifier = Modifier
                                .frutigerGlass(palette, RoundedCornerShape(50), elevated = true)
                                .clickable { showPersonalitiesSheet = true }
                                .padding(horizontal = 11.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            Text(activePersonality.emoji, fontSize = 14.sp)
                            Text(
                                text = activePersonality.name,
                                color = palette.textPrimary,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.widthIn(max = 105.dp)
                            )
                        }

                        // Active Model Pill
                        val dotColor = when (engineStatus.phase) {
                            EnginePhase.READY -> palette.statusSuccess
                            EnginePhase.LOADING, EnginePhase.THINKING, EnginePhase.GENERATING -> palette.accentPrimary
                            EnginePhase.ERROR -> palette.statusError
                            EnginePhase.UNLOADED -> palette.statusWarning
                        }
                        Row(
                            modifier = Modifier
                                .frutigerGlass(palette, RoundedCornerShape(50), elevated = true, prismBorder = engineStatus.phase == EnginePhase.READY)
                                .clickable { showModelsSheet = true }
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(dotColor)
                            )
                            Text(
                                text = engineStatus.loadedModelName?.substringBefore(" ")
                                    ?: if (downloadState.isDownloading) "${(downloadState.progress * 100).toInt()}%" else "Model",
                                color = palette.textPrimary,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        IconButton(
                            onClick = { viewModel.createNewChat() },
                            modifier = Modifier
                                .size(40.dp)
                                .frutigerGlass(palette, CircleShape, elevated = true)
                        ) {
                            Icon(Icons.Rounded.EditNote, contentDescription = "New Chat", tint = palette.textPrimary)
                        }
                        IconButton(
                            onClick = {
                                viewModel.refreshSystemInfo()
                                showSettingsSheet = true
                            },
                            modifier = Modifier
                                .size(40.dp)
                                .frutigerGlass(palette, CircleShape, elevated = true)
                        ) {
                            Icon(Icons.Rounded.Tune, contentDescription = "Themes & Settings", tint = palette.textPrimary)
                        }
                    }
                }

                // Dismissible status banner
                AnimatedVisibility(visible = bannerMessage != null) {
                    bannerMessage?.let { msg ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 4.dp)
                                .frutigerGlass(palette, RoundedCornerShape(16.dp), elevated = true, prismBorder = true)
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = msg,
                                color = palette.textPrimary,
                                fontSize = 12.5.sp,
                                modifier = Modifier.weight(1f)
                            )
                            IconButton(
                                onClick = { viewModel.dismissBanner() },
                                modifier = Modifier.size(24.dp)
                            ) {
                                Icon(Icons.Rounded.Close, contentDescription = "Dismiss", tint = palette.textSecondary, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }

                // Message list or Empty Hero
                val listState = rememberLazyListState()
                LaunchedEffect(messages.size, streaming.answer, streaming.thinking) {
                    if (messages.isNotEmpty() || streaming.isStreaming) {
                        val totalItems = messages.size + if (streaming.isStreaming) 1 else 0
                        val target = (totalItems - 1).coerceAtLeast(0)
                        listState.animateScrollToItem(target)
                    }
                }

                if (messages.isEmpty() && !streaming.isStreaming) {
                    EmptyChatHero(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        engineLoaded = engineStatus.loadedModelId != null && engineStatus.phase != EnginePhase.UNLOADED,
                        hasVision = engineStatus.hasVision,
                        downloadState = downloadState,
                        recommendedModelName = models.first().name,
                        recommendedSizeMb = models.first().totalApproxMb,
                        onQuickDownloadRecommended = {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                            }
                            viewModel.startDownload(models.first())
                        },
                        onOpenModels = { showModelsSheet = true },
                        onOpenPersonalities = { showPersonalitiesSheet = true },
                        onStarterClick = { starter ->
                            composerText = starter
                        }
                    )
                } else {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        items(messages, key = { it.id }) { msg ->
                            MessageItem(
                                message = msg,
                                onSpeak = { viewModel.speakMessage(msg.content) }
                            )
                        }

                        if (streaming.isStreaming && streaming.conversationId == activeConversationId) {
                            item(key = "streaming_bubble") {
                                StreamingAssistantBubble(
                                    thinking = streaming.thinking,
                                    answer = streaming.answer,
                                    isCurrentlyThinking = streaming.isCurrentlyThinking
                                )
                            }
                        }
                    }
                }

                // Floating Frosted Glass Capsule Composer
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp)
                        .frutigerGlass(palette, RoundedCornerShape(28.dp), elevated = true, prismBorder = true)
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (pendingImages.isNotEmpty()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            pendingImages.forEach { path ->
                                Box(modifier = Modifier.size(64.dp)) {
                                    LocalThumbImage(
                                        path = path,
                                        modifier = Modifier
                                            .fillMaxSize()
                                            .clip(RoundedCornerShape(14.dp))
                                            .border(1.dp, Color.White.copy(alpha = 0.7f), RoundedCornerShape(14.dp))
                                    )
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .padding(3.dp)
                                            .size(20.dp)
                                            .clip(CircleShape)
                                            .background(Color.Black.copy(alpha = 0.7f))
                                            .clickable { viewModel.removePendingImage(path) },
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            Icons.Rounded.Close,
                                            contentDescription = "Remove image",
                                            tint = Color.White,
                                            modifier = Modifier.size(13.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.Bottom,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Box {
                            IconButton(
                                onClick = { showAttachMenu = true },
                                modifier = Modifier
                                    .size(40.dp)
                                    .clip(CircleShape)
                                    .background(palette.accentPrimary.copy(alpha = 0.12f))
                            ) {
                                Icon(
                                    Icons.Rounded.Add,
                                    contentDescription = "Attach Photo",
                                    tint = palette.accentPrimary
                                )
                            }
                            DropdownMenu(
                                expanded = showAttachMenu,
                                onDismissRequest = { showAttachMenu = false }
                            ) {
                                DropdownMenuItem(
                                    text = { Text("Choose Photo (Vision)") },
                                    leadingIcon = { Icon(Icons.Rounded.PhotoLibrary, contentDescription = null) },
                                    onClick = {
                                        showAttachMenu = false
                                        galleryLauncher.launch(
                                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                                        )
                                    }
                                )
                                DropdownMenuItem(
                                    text = { Text("Take Photo") },
                                    leadingIcon = { Icon(Icons.Rounded.CameraAlt, contentDescription = null) },
                                    onClick = {
                                        showAttachMenu = false
                                        requestCamera()
                                    }
                                )
                            }
                        }

                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .padding(vertical = 8.dp, horizontal = 4.dp),
                            contentAlignment = Alignment.CenterStart
                        ) {
                            if (composerText.isEmpty()) {
                                Text(
                                    text = if (engineStatus.hasVision) "Message or attach a photo..." else "Ask anything locally...",
                                    color = palette.textSecondary.copy(alpha = 0.75f),
                                    fontSize = 15.sp
                                )
                            }
                            BasicTextField(
                                value = composerText,
                                onValueChange = { composerText = it },
                                maxLines = 5,
                                textStyle = TextStyle(
                                    color = palette.textPrimary,
                                    fontSize = 15.sp,
                                    lineHeight = 21.sp
                                ),
                                cursorBrush = SolidColor(palette.accentPrimary),
                                modifier = Modifier.fillMaxWidth()
                            )
                        }

                        if (activeModel.supportsThinking) {
                            IconButton(
                                onClick = {
                                    viewModel.updateRuntimeSettings(
                                        enableThinking = !settings.enableThinking
                                    )
                                },
                                modifier = Modifier
                                    .size(38.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (settings.enableThinking) palette.accentPrimary.copy(alpha = 0.22f)
                                        else Color.Transparent
                                    )
                            ) {
                                Icon(
                                    Icons.Rounded.AutoAwesome,
                                    contentDescription = "Toggle Thinking",
                                    tint = if (settings.enableThinking) palette.accentPrimary else palette.textSecondary,
                                    modifier = Modifier.size(19.dp)
                                )
                            }
                        }

                        // Voice Mode Orb Button
                        IconButton(
                            onClick = { requestStartVoice() },
                            modifier = Modifier
                                .size(40.dp)
                                .clip(CircleShape)
                                .background(Brush.linearGradient(palette.prideGradient.take(3)))
                        ) {
                            Icon(
                                Icons.Rounded.GraphicEq,
                                contentDescription = "Voice Mode",
                                tint = Color.White,
                                modifier = Modifier.size(20.dp)
                            )
                        }

                        // Send or Stop
                        if (streaming.isStreaming) {
                            IconButton(
                                onClick = { viewModel.cancelActiveGeneration() },
                                modifier = Modifier
                                    .size(40.dp)
                                    .clip(CircleShape)
                                    .background(palette.statusError)
                            ) {
                                Icon(
                                    Icons.Rounded.Stop,
                                    contentDescription = "Stop generating",
                                    tint = Color.White,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        } else {
                            val canSend = composerText.isNotBlank() || pendingImages.isNotEmpty()
                            IconButton(
                                enabled = canSend,
                                onClick = {
                                    val outgoing = composerText
                                    composerText = ""
                                    viewModel.sendMessage(outgoing, fromVoice = false)
                                },
                                modifier = Modifier
                                    .size(40.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (canSend) palette.accentPrimary
                                        else palette.textSecondary.copy(alpha = 0.2f)
                                    )
                            ) {
                                Icon(
                                    Icons.Rounded.ArrowUpward,
                                    contentDescription = "Send",
                                    tint = Color.White,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    AnimatedVisibility(
        visible = isVoiceOpen,
        enter = fadeIn(),
        exit = fadeOut()
    ) {
        VoiceModeOverlay(
            voiceState = voiceUiState,
            personality = activePersonality,
            assistantCaption = voiceCaption,
            autoContinue = settings.voiceAutoContinue,
            onToggleAutoContinue = {
                viewModel.updateRuntimeSettings(voiceAutoContinue = !settings.voiceAutoContinue)
            },
            onOrbClick = { viewModel.onVoiceOrbTapped() },
            onStopVoiceTurn = {
                viewModel.cancelActiveGeneration()
                viewModel.voiceController.stopSpeakingOnly()
            },
            onClose = { viewModel.closeVoiceMode() }
        )
    }

    if (showModelsSheet) {
        ModelsSheet(
            models = models,
            downloadedIds = downloadedIds,
            engineStatus = engineStatus,
            downloadState = downloadState,
            ramSummary = viewModel.deviceRamSummary(),
            onDownload = { spec ->
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
                viewModel.startDownload(spec)
            },
            onCancelDownload = { viewModel.cancelDownload() },
            onLoadModel = { spec -> viewModel.loadModelSpec(spec) },
            onUnloadModel = { viewModel.unloadCurrentModel() },
            onDeleteModel = { spec -> viewModel.deleteModel(spec) },
            onImportCustom = { mUri, pUri, name, think ->
                viewModel.importLocalGguf(mUri, pUri, name, think)
            },
            onDismiss = { showModelsSheet = false }
        )
    }

    if (showPersonalitiesSheet) {
        PersonalitiesSheet(
            personalities = personalities,
            activePersonalityId = activePersonality.id,
            onSelect = { viewModel.selectPersonality(it) },
            onSaveCustom = { viewModel.saveCustomPersonality(it) },
            onDeleteCustom = { viewModel.deleteCustomPersonality(it) },
            onDismiss = { showPersonalitiesSheet = false }
        )
    }

    if (showSettingsSheet) {
        SettingsSheet(
            settings = settings,
            ramSummary = viewModel.deviceRamSummary(),
            systemInfo = systemInfo,
            onSelectTheme = { viewModel.setTheme(it) },
            onUpdateSettings = { ctx, thr, maxT, think, autoC, autoS ->
                viewModel.updateRuntimeSettings(ctx, thr, maxT, think, autoC, autoS)
            },
            onDismiss = { showSettingsSheet = false }
        )
    }
}

@Composable
private fun DrawerActionRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit
) {
    val palette = LocalLuaiPalette.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Icon(icon, contentDescription = null, tint = palette.accentPrimary, modifier = Modifier.size(19.dp))
        Text(
            text = label,
            color = palette.textPrimary,
            fontSize = 13.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun EmptyChatHero(
    modifier: Modifier,
    engineLoaded: Boolean,
    hasVision: Boolean,
    downloadState: com.luai.localai.data.DownloadState,
    recommendedModelName: String,
    recommendedSizeMb: Long,
    onQuickDownloadRecommended: () -> Unit,
    onOpenModels: () -> Unit,
    onOpenPersonalities: () -> Unit,
    onStarterClick: (String) -> Unit
) {
    val palette = LocalLuaiPalette.current
    val starters = listOf(
        "Explain quantum entanglement with an everyday analogy",
        "Write an evocative sci-fi scene set in an underwater glass city",
        "Help me debug a slow Kotlin Coroutines flow",
        if (hasVision) "Attach a photo with + and ask me what's inside!" else "Give me 5 bold ideas for a weekend creative project"
    )

    Column(
        modifier = modifier
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // Glossy Frutiger Aero × Pride prism emblem
        Box(
            modifier = Modifier
                .size(72.dp)
                .clip(CircleShape)
                .background(Brush.linearGradient(palette.prideGradient))
                .border(2.5.dp, Color.White.copy(alpha = 0.85f), CircleShape),
            contentAlignment = Alignment.Center
        ) {
            Text("✦", fontSize = 32.sp, color = Color.White)
        }

        Spacer(Modifier.height(14.dp))

        Text(
            text = "Private. Unrestricted. Yours.",
            style = MaterialTheme.typography.headlineMedium,
            color = palette.textPrimary
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = "Runs 100% locally with voice, vision & custom personas",
            color = palette.textSecondary,
            fontSize = 13.5.sp
        )

        Spacer(Modifier.height(18.dp))

        if (!engineLoaded) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .frutigerGlass(palette, RoundedCornerShape(24.dp), elevated = true, prismBorder = true)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    text = "Get started with an unrestricted local model",
                    color = palette.textPrimary,
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp
                )
                Text(
                    text = "$recommendedModelName (${String.format("%.2f GB", recommendedSizeMb / 1024.0)}) runs fast on Galaxy A56 5G with full local Vision + Chat.",
                    color = palette.textSecondary,
                    fontSize = 12.5.sp,
                    lineHeight = 18.sp
                )
                if (downloadState.isDownloading) {
                    LinearProgressIndicator(
                        progress = { downloadState.progress },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(7.dp)
                            .clip(RoundedCornerShape(4.dp)),
                        color = palette.accentPrimary
                    )
                    Text(
                        text = downloadState.statusText,
                        color = palette.accentPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium
                    )
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            onClick = onQuickDownloadRecommended,
                            colors = ButtonDefaults.buttonColors(containerColor = palette.accentPrimary),
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.size(6.dp))
                            Text("Download Pick", fontSize = 13.sp)
                        }
                        OutlinedButton(
                            onClick = onOpenModels,
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Text("Browse / Import", fontSize = 13.sp)
                        }
                    }
                }
            }
            Spacer(Modifier.height(14.dp))
        }

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            starters.forEach { prompt ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .frutigerGlass(palette, RoundedCornerShape(18.dp))
                        .clickable { onStarterClick(prompt) }
                        .padding(horizontal = 14.dp, vertical = 11.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = prompt,
                        color = palette.textPrimary,
                        fontSize = 13.sp,
                        modifier = Modifier.weight(1f)
                    )
                    Icon(
                        Icons.Rounded.ArrowUpward,
                        contentDescription = null,
                        tint = palette.accentPrimary,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
        }

        TextButton(onClick = onOpenPersonalities) {
            Text(
                text = "Customize AI Personality →",
                color = palette.accentPrimary,
                fontWeight = FontWeight.SemiBold,
                fontSize = 13.sp
            )
        }
    }
}

@Composable
private fun MessageItem(
    message: ChatMessage,
    onSpeak: () -> Unit
) {
    val palette = LocalLuaiPalette.current
    val clipboard = LocalClipboardManager.current

    if (message.role == MessageRole.USER) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = 310.dp)
                    .clip(RoundedCornerShape(22.dp, 22.dp, 6.dp, 22.dp))
                    .background(
                        Brush.linearGradient(
                            listOf(palette.userBubbleStart, palette.userBubbleEnd)
                        )
                    )
                    .border(1.dp, Color.White.copy(alpha = 0.35f), RoundedCornerShape(22.dp, 22.dp, 6.dp, 22.dp))
                    .padding(13.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (message.imagePaths.isNotEmpty()) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        message.imagePaths.forEach { imgPath ->
                            LocalThumbImage(
                                path = imgPath,
                                modifier = Modifier
                                    .size(92.dp)
                                    .clip(RoundedCornerShape(14.dp))
                            )
                        }
                    }
                }
                if (message.content.isNotBlank()) {
                    Text(
                        text = message.content,
                        color = palette.userBubbleText,
                        style = MaterialTheme.typography.bodyLarge
                    )
                }
            }
        }
    } else {
        var showThinking by remember { mutableStateOf(false) }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .frutigerGlass(palette, RoundedCornerShape(22.dp))
                .padding(15.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (message.thinking.isNotBlank()) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.accentPrimary.copy(alpha = 0.12f))
                        .clickable { showThinking = !showThinking }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        Icons.Rounded.AutoAwesome,
                        contentDescription = null,
                        tint = palette.accentPrimary,
                        modifier = Modifier.size(14.dp)
                    )
                    Text(
                        text = if (showThinking) "Hide reasoning" else "Show local reasoning",
                        color = palette.accentPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Icon(
                        if (showThinking) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = null,
                        tint = palette.accentPrimary,
                        modifier = Modifier.size(16.dp)
                    )
                }
                AnimatedVisibility(visible = showThinking) {
                    Text(
                        text = message.thinking,
                        color = palette.textSecondary,
                        fontSize = 12.5.sp,
                        lineHeight = 18.sp,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.glassSurface.copy(alpha = 0.45f))
                            .padding(10.dp)
                    )
                }
            }

            MarkdownText(
                markdown = message.content,
                textColor = palette.textPrimary
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(
                    onClick = onSpeak,
                    modifier = Modifier.size(30.dp)
                ) {
                    Icon(
                        Icons.AutoMirrored.Rounded.VolumeUp,
                        contentDescription = "Read aloud",
                        tint = palette.textSecondary,
                        modifier = Modifier.size(16.dp)
                    )
                }
                IconButton(
                    onClick = { clipboard.setText(AnnotatedString(message.content)) },
                    modifier = Modifier.size(30.dp)
                ) {
                    Icon(
                        Icons.Rounded.ContentCopy,
                        contentDescription = "Copy reply",
                        tint = palette.textSecondary,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun StreamingAssistantBubble(
    thinking: String,
    answer: String,
    isCurrentlyThinking: Boolean
) {
    val palette = LocalLuaiPalette.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .frutigerGlass(palette, RoundedCornerShape(22.dp), elevated = true, prismBorder = true)
            .padding(15.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        if (thinking.isNotBlank()) {
            Text(
                text = if (isCurrentlyThinking) "Thinking locally..." else "Local reasoning",
                color = palette.accentPrimary,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold
            )
            Text(
                text = thinking,
                color = palette.textSecondary,
                fontSize = 12.5.sp,
                lineHeight = 18.sp
            )
        }
        if (answer.isNotBlank()) {
            MarkdownText(
                markdown = "$answer ▌",
                textColor = palette.textPrimary
            )
        } else if (!isCurrentlyThinking) {
            Text(
                text = "Generating locally... ▌",
                color = palette.textSecondary,
                fontSize = 14.sp
            )
        }
    }
}

@Composable
private fun LocalThumbImage(
    path: String,
    modifier: Modifier = Modifier
) {
    val imageBitmap by produceState<ImageBitmap?>(initialValue = null, key1 = path) {
        value = withContext(Dispatchers.IO) {
            runCatching { BitmapFactory.decodeFile(path)?.asImageBitmap() }.getOrNull()
        }
    }

    val bmp = imageBitmap
    if (bmp != null) {
        Image(
            bitmap = bmp,
            contentDescription = "Attached image",
            contentScale = ContentScale.Crop,
            modifier = modifier
        )
    } else {
        Box(
            modifier = modifier.background(Color.Gray.copy(alpha = 0.2f))
        )
    }
}

package app.parley.mobile.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.media.MediaPlayer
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
import androidx.compose.material.icons.rounded.KeyboardArrowDown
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
import androidx.compose.runtime.DisposableEffect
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
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.parley.mobile.R
import app.parley.mobile.data.ArenaApiClient
import app.parley.mobile.model.ChatMessage
import app.parley.mobile.model.EnginePhase
import app.parley.mobile.model.MessageRole
import app.parley.mobile.ui.MainViewModel
import app.parley.mobile.ui.components.AeroBackground
import app.parley.mobile.ui.components.MarkdownText
import app.parley.mobile.ui.components.VoiceModeOverlay
import app.parley.mobile.ui.theme.LocalParleyPalette
import app.parley.mobile.ui.theme.parleySurface
import app.parley.mobile.util.MechanicalKeys
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

@Composable
fun ParleyMainScreen(viewModel: MainViewModel) {
    val palette = LocalParleyPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)

    val settings by viewModel.settings.collectAsStateWithLifecycle()

    // Opt-in orbital loop. The WAV ships inside the APK; no streaming, no tracking.
    DisposableEffect(settings.spaceTheme) {
        if (!settings.spaceTheme) return@DisposableEffect onDispose { }
        val player = MediaPlayer.create(context, app.parley.mobile.R.raw.space_theme)
        player?.isLooping = true
        player?.setVolume(0.30f, 0.30f)
        player?.start()
        onDispose {
            runCatching { player?.stop() }
            player?.release()
        }
    }
    val engineStatus by viewModel.engineStatus.collectAsStateWithLifecycle()
    val arenaModels by viewModel.arenaModels.collectAsStateWithLifecycle()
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
    val keySounds = remember { MechanicalKeys(context) }
    LaunchedEffect(settings.mechanicalKeys) { keySounds.enabled = settings.mechanicalKeys }
    LaunchedEffect(composerText) { if (composerText.isNotEmpty()) keySounds.click() }
    LaunchedEffect(streaming.answer.length, streaming.isStreaming) {
        if (streaming.isStreaming && streaming.answer.isNotEmpty()) keySounds.click(ai = true)
    }
    DisposableEffect(Unit) { onDispose { keySounds.release() } }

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
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ParleyMark(28)
                            Text(text = "Parley", style = MaterialTheme.typography.headlineMedium, color = palette.textPrimary)
                        }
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
                            .parleySurface(palette, RoundedCornerShape(8.dp), elevated = true)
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
                            text = "New chat",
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
                        label = "Personalities (${activePersonality.name})",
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
        AeroBackground(particles = settings.particles) {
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
                                .parleySurface(palette, CircleShape, elevated = true)
                        ) {
                            Icon(Icons.Rounded.Menu, contentDescription = "Chats", tint = palette.textPrimary)
                        }

                        // Active Personality Selector Pill
                        Row(
                            modifier = Modifier
                                .parleySurface(palette, CircleShape, elevated = true)
                                .clickable { showPersonalitiesSheet = true }
                                .padding(horizontal = 11.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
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

                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        IconButton(
                            onClick = { viewModel.createNewChat() },
                            modifier = Modifier
                                .size(40.dp)
                                .parleySurface(palette, CircleShape, elevated = true)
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
                                .parleySurface(palette, CircleShape, elevated = true)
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
                                .parleySurface(palette, RoundedCornerShape(8.dp), elevated = true)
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
                        apiEnabled = settings.arenaApiEnabled,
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
                        .parleySurface(palette, RoundedCornerShape(12.dp), elevated = true)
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

                    // Thumb-friendly model selector sits in the composer, like the
                    // current Claude mobile app, instead of the top title bar.
                    val modelDotColor = when (engineStatus.phase) {
                        EnginePhase.READY -> palette.statusSuccess
                        EnginePhase.LOADING, EnginePhase.THINKING, EnginePhase.GENERATING -> palette.accentPrimary
                        EnginePhase.ERROR -> palette.statusError
                        EnginePhase.UNLOADED -> palette.statusWarning
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(50))
                            .clickable { showModelsSheet = true }
                            .padding(horizontal = 2.dp, vertical = 1.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Box(modifier = Modifier.size(7.dp).clip(CircleShape).background(modelDotColor))
                        Text(
                            // In API mode the model in play is the Arena one, not
                            // whatever GGUF happens to be loaded on the phone.
                            text = if (settings.arenaApiEnabled) {
                                arenaModels.firstOrNull { it.id == settings.arenaApiModel }?.name
                                    ?: ArenaApiClient.modelName(settings.arenaApiModel)
                            } else {
                                engineStatus.loadedModelName?.substringBefore(" ")
                                    ?: if (downloadState.isDownloading) "Downloading ${(downloadState.progress * 100).toInt()}%" else "Choose model"
                            },
                            color = palette.textSecondary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = "Change model", tint = palette.textSecondary, modifier = Modifier.size(15.dp))
                        if (settings.enableThinking && activeModel.supportsThinking) {
                            Text("· thinking", color = palette.accentPrimary, fontSize = 11.sp)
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
                                .background(palette.accentPrimary)
                        ) {
                            Icon(
                                Icons.Rounded.GraphicEq,
                                contentDescription = "Voice Mode",
                                tint = MaterialTheme.colorScheme.onPrimary,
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
                                    tint = MaterialTheme.colorScheme.onError,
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
                                    tint = if (canSend) MaterialTheme.colorScheme.onPrimary else palette.textSecondary,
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
        // The picker's contents depend on the key's plan, so ask again on open.
        LaunchedEffect(settings.arenaApiEnabled) {
            if (settings.arenaApiEnabled) viewModel.refreshArenaModels()
        }
        ModelsSheet(
            models = models,
            arenaMode = settings.arenaApiEnabled,
            arenaModels = arenaModels,
            selectedArenaModel = settings.arenaApiModel,
            onSelectArenaModel = { viewModel.setArenaApiModel(it) },
            onRefreshArenaModels = { viewModel.refreshArenaModels() },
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
            onToggleMechanicalKeys = { viewModel.setMechanicalKeys(it) },
            onToggleSpaceTheme = { viewModel.setSpaceTheme(it) },
            onToggleParticles = { viewModel.setParticles(it) },
            onToggleParleyBot = { viewModel.setParleyBotEnabled(it) },
            onToggleArenaApi = { viewModel.setArenaApiEnabled(it) },
            onSetArenaModel = { viewModel.setArenaApiModel(it) },
            onToggleArenaPersonality = { viewModel.setArenaUsePersonality(it) },
            onSaveArenaKey = { viewModel.setArenaApiKey(it) },
            onClearArenaKey = { viewModel.setArenaApiKey("") },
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
    val palette = LocalParleyPalette.current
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
    apiEnabled: Boolean,
    hasVision: Boolean,
    downloadState: app.parley.mobile.data.DownloadState,
    recommendedModelName: String,
    recommendedSizeMb: Long,
    onQuickDownloadRecommended: () -> Unit,
    onOpenModels: () -> Unit,
    onOpenPersonalities: () -> Unit,
    onStarterClick: (String) -> Unit
) {
    val palette = LocalParleyPalette.current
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
        ParleyMark(72)

        Spacer(Modifier.height(14.dp))

        Text(
            text = "Start a conversation",
            style = MaterialTheme.typography.headlineMedium,
            color = palette.textPrimary
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = if (apiEnabled) "Arena API is on — replies come from the cloud." else "Choose a model and send a message.",
            color = palette.textSecondary,
            fontSize = 13.5.sp
        )

        Spacer(Modifier.height(18.dp))

        if (!engineLoaded && !apiEnabled) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .parleySurface(palette, RoundedCornerShape(12.dp), elevated = true)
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
                        .parleySurface(palette, RoundedCornerShape(8.dp))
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
                text = "Customize personality",
                color = palette.accentPrimary,
                fontWeight = FontWeight.SemiBold,
                fontSize = 13.sp
            )
        }
    }
}

@Composable
private fun ParleyMark(size: Int) {
    val palette = LocalParleyPalette.current
    Box(
        modifier = Modifier.size(size.dp).clip(RoundedCornerShape(percent = 27)).background(palette.accentPrimary),
        contentAlignment = Alignment.Center
    ) {
        // R.drawable.parley_mark, not the launcher foreground: that one is drawn
        // for a 108dp adaptive canvas and sat off-centre in these small boxes.
        Image(
            painter = painterResource(R.drawable.parley_mark),
            contentDescription = null,
            colorFilter = ColorFilter.tint(if (palette.isDark) Color(0xFF0B1022) else Color.White),
            modifier = Modifier.fillMaxSize().padding(size.dp / 6)
        )
    }
}

@Composable
private fun MessageItem(message: ChatMessage, onSpeak: () -> Unit) {
    val palette = LocalParleyPalette.current
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    val isUser = message.role == MessageRole.USER
    var showThinking by remember(message.id) { mutableStateOf(false) }
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
        if (isUser) {
            Box(Modifier.size(28.dp).clip(RoundedCornerShape(6.dp)).background(palette.codeBackground), contentAlignment = Alignment.Center) {
                Text("Y", color = palette.textSecondary, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
            }
        } else ParleyMark(28)
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(if (isUser) "You" else "Parley", color = palette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                Text(android.text.format.DateFormat.getTimeFormat(context).format(java.util.Date(message.createdAt)), color = palette.textSecondary, fontSize = 12.sp)
            }
            if (message.imagePaths.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    message.imagePaths.forEach { path -> LocalThumbImage(path, Modifier.size(92.dp).clip(RoundedCornerShape(10.dp))) }
                }
            }
            if (!isUser && message.thinking.isNotBlank()) {
                Row(
                    modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { showThinking = !showThinking }.padding(vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Icon(if (showThinking) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore, contentDescription = null, tint = palette.textSecondary, modifier = Modifier.size(16.dp))
                    Text("Reasoning", color = palette.textSecondary, fontSize = 12.sp)
                }
                AnimatedVisibility(visible = showThinking) {
                    Text(message.thinking, color = palette.textSecondary, fontSize = 12.sp, lineHeight = 18.sp)
                }
            }
            if (isUser) {
                if (message.content.isNotBlank()) Text(message.content, color = palette.textPrimary, style = MaterialTheme.typography.bodyLarge)
            } else {
                MarkdownText(markdown = message.content, textColor = palette.textPrimary)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onSpeak, modifier = Modifier.size(36.dp)) {
                        Icon(Icons.AutoMirrored.Rounded.VolumeUp, contentDescription = "Read aloud", tint = palette.textSecondary, modifier = Modifier.size(16.dp))
                    }
                    IconButton(onClick = { clipboard.setText(AnnotatedString(message.content)) }, modifier = Modifier.size(36.dp)) {
                        Icon(Icons.Rounded.ContentCopy, contentDescription = "Copy reply", tint = palette.textSecondary, modifier = Modifier.size(16.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun StreamingAssistantBubble(thinking: String, answer: String, isCurrentlyThinking: Boolean) {
    val palette = LocalParleyPalette.current
    var showThinking by remember { mutableStateOf(false) }
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        ParleyMark(28)
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Parley", color = palette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            if (thinking.isNotBlank()) {
                Text(if (showThinking) "Hide reasoning" else "Show reasoning", color = palette.textSecondary, fontSize = 12.sp, modifier = Modifier.clickable { showThinking = !showThinking })
                if (showThinking) Text(thinking, color = palette.textSecondary, fontSize = 12.sp, lineHeight = 18.sp)
            }
            if (answer.isNotBlank()) MarkdownText(markdown = answer, textColor = palette.textPrimary)
            else Text(if (isCurrentlyThinking) "Thinking…" else "Generating…", color = palette.textSecondary, fontSize = 14.sp)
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

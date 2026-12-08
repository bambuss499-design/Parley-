package app.parley.calls

import android.os.Bundle
import android.content.Intent
import android.os.Build
import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val Geist = FontFamily(Font(R.font.geist))
private val Bricolage = FontFamily(Font(R.font.bricolage_grotesque, FontWeight.SemiBold))
private val Mono = FontFamily(Font(R.font.geist_mono))

class MainActivity : ComponentActivity() {
    companion object {
        /** Set by IncomingActivity so an answered call opens the right chat. */
        const val EXTRA_CONVERSATION_ID = "app.parley.calls.CONVERSATION_ID"
    }

    /**
     * The chat to open because a call was answered from the lock screen.
     *
     * Held in a companion field rather than only the Intent: the composable reads
     * it once, and onNewIntent replaces the Intent while the screen is already
     * composed, so an Intent-only read would miss a call answered while open.
     */
    private var answeredConversation: String? = null

    fun consumeAnsweredConversation(): String? = answeredConversation.also { answeredConversation = null }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        answeredConversation = intent?.getStringExtra(EXTRA_CONVERSATION_ID)
        setContent { CallsTheme { CallsApp() } }
    }
    override fun onStart() {
        super.onStart()
        ConnectionHub.activityVisible = true
        ConnectionHub.redeliverPending()
        // Pairing is what makes this app useful, and a paired phone that is not
        // listening is a phone that cannot be called. Ask for notifications here
        // and start the listener as soon as there is something to listen with,
        // rather than waiting for someone to find a button in Settings.
        ConnectionHub.init(this)
        if (android.os.Build.VERSION.SDK_INT >= 33 &&
            androidx.core.content.ContextCompat.checkSelfPermission(this, android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 40)
        }
        if (ConnectionHub.hasPairing(this)) {
            Reconnect.arm(this)
            if (!ConnectionHub.serviceActive) runCatching { CallListenerService.start(this) }
        }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        intent.getStringExtra(EXTRA_CONVERSATION_ID)?.let { answeredConversation = it }
        ConnectionHub.redeliverPending()
    }
    override fun onStop() { ConnectionHub.activityVisible = false; super.onStop() }
}

@Composable
private fun CallsTheme(content: @Composable () -> Unit) {
    // Studio: the same ink-and-paper palette the desktop and Parley use, so a
    // call on the phone looks like the app on the machine that placed it.
    val dark = isSystemInDarkTheme()
    val bg = if (dark) Color(0xFF111110) else Color(0xFFF7F6F3)
    val surface = if (dark) Color(0xFF181816) else Color.White
    val sunk = if (dark) Color(0xFF0C0C0B) else Color(0xFFEFEEE8)
    val fg = if (dark) Color(0xFFF2F1EC) else Color(0xFF16150F)
    val fg2 = if (dark) Color(0xFFA8A69D) else Color(0xFF55534B)
    val accent = if (dark) Color(0xFFE2603C) else Color(0xFFB23A1A)
    val onAccent = if (dark) Color(0xFF111110) else Color.White
    val line = if (dark) Color(0xFF2A2A26) else Color(0xFFE2E0D8)
    val soft = if (dark) Color(0xFF26160F) else Color(0xFFF6E6E0)
    val bad = if (dark) Color(0xFFE0806F) else Color(0xFFA32E21)
    val colors = if (dark) darkColorScheme() else lightColorScheme()
    val scheme = colors.copy(primary = accent, onPrimary = onAccent, primaryContainer = soft,
        onPrimaryContainer = fg, secondary = accent, onSecondary = onAccent,
        secondaryContainer = soft, onSecondaryContainer = fg, tertiary = accent, onTertiary = onAccent,
        tertiaryContainer = soft, onTertiaryContainer = fg, background = bg, onBackground = fg,
        surface = surface, onSurface = fg, surfaceVariant = sunk, onSurfaceVariant = fg2,
        surfaceTint = Color.Transparent, outline = line, error = bad, onError = onAccent,
        errorContainer = sunk, onErrorContainer = bad, surfaceContainerLowest = surface,
        surfaceContainerLow = surface, surfaceContainer = surface, surfaceContainerHigh = sunk,
        surfaceContainerHighest = sunk, surfaceDim = bg, surfaceBright = surface)
    MaterialTheme(colorScheme = scheme, typography = Typography(
        headlineMedium = androidx.compose.ui.text.TextStyle(fontFamily = Bricolage, fontWeight = FontWeight.SemiBold, fontSize = 26.sp),
        bodyLarge = androidx.compose.ui.text.TextStyle(fontFamily = Geist, fontSize = 15.sp, lineHeight = 25.5.sp),
        bodyMedium = androidx.compose.ui.text.TextStyle(fontFamily = Geist, fontSize = 14.sp),
        labelLarge = androidx.compose.ui.text.TextStyle(fontFamily = Geist, fontWeight = FontWeight.Medium, fontSize = 14.sp)
    ), content = content)
}

private enum class Page { Pair, Chats, Chat, VoiceChat, Call, Settings }
private data class ChatSummary(val id: String, val title: String)
private data class ChatLine(val id: String, val role: String, val text: String, val partial: Boolean, val attachments: Boolean)

@Composable
private fun CallsApp() {
    val context = androidx.compose.ui.platform.LocalContext.current
    val preferences = remember { context.getSharedPreferences("calls_settings", 0) }
    var page by remember { mutableStateOf(Page.Pair) }
    var code by remember { mutableStateOf("") }
    var room by remember { mutableStateOf("") }
    var pastedInvite by remember { mutableStateOf("") }
    var showManualPairing by remember { mutableStateOf(false) }
    var lan by remember { mutableStateOf(preferences.getString("lan_url", "") ?: "") }
    var relay by remember { mutableStateOf(preferences.getString("relay_url", "") ?: "") }
    var fingerprint by remember { mutableStateOf("") }
    var pairNotice by remember { mutableStateOf("") }
    var pairing by remember { mutableStateOf(false) }
    var paired by remember { mutableStateOf(false) }
    var connected by remember { mutableStateOf(false) }
    var chats by remember { mutableStateOf<List<ChatSummary>>(emptyList()) }
    var chatLines by remember { mutableStateOf<List<ChatLine>>(emptyList()) }
    var selectedChat by remember { mutableStateOf<ChatSummary?>(null) }
    var chatDraft by remember { mutableStateOf("") }
    val drafts = remember { mutableStateMapOf<String, String>() }
    var sending by remember { mutableStateOf(false) }
    var voicePending by remember { mutableStateOf(false) }
    var autoVoice by remember { mutableStateOf(false) }
    var voiceWaiting by remember { mutableStateOf(false) }
    var voiceBaseline by remember { mutableStateOf<String?>(null) }
    var showAuto by remember { mutableStateOf(false) }
    var autoPrompt by remember { mutableStateOf("Continue the previous task. If it is complete, say what remains or state that it is complete.") }
    var autoTurns by remember { mutableStateOf("40") }
    var autoMinutes by remember { mutableStateOf("120") }
    var autoErrors by remember { mutableStateOf("3") }
    var partialChats by remember { mutableStateOf(false) }
    var partialMessages by remember { mutableStateOf(false) }
    var unpairDialog by remember { mutableStateOf(false) }
    var keepListening by remember { mutableStateOf(ConnectionHub.serviceActive) }
    var incomingVoiceChat by remember { mutableStateOf<String?>(null) }
    var incomingAccepted by remember { mutableStateOf(false) }
    var incomingRevision by remember { mutableIntStateOf(0) }
    val secureStore = remember { SecureStore(context) }
    val deviceId = remember {
        preferences.getString("device_id", null) ?: randomDeviceId().also { preferences.edit().putString("device_id", it).commit() }
    }
    val uiEvents = remember { object : PairClient.Events {
        override fun status(message: String) {
            pairNotice = if (sending && message.contains("ended", true)) "$message The last request may have been accepted. Check the computer and refresh before retrying." else message
            if (message.contains("ended", true)) {
                pairing = message.contains("Trying the relay", true)
                // Do not clear keepListening on a drop. The service is what makes
                // the reconnect loop possible, and clearing it here was how a
                // single dropped socket turned into "the call keeps disconnecting".
                connected = false; sending = false; voicePending = false; voiceWaiting = false; incomingVoiceChat = null
            }
        }
        override fun compareFingerprint(value: String) { fingerprint = value }
        override fun failed(message: String) { pairNotice = message; pairing = false; connected = false; sending = false; voicePending = false; voiceWaiting = false; fingerprint = ""; incomingVoiceChat = null }
        override fun received(json: String) {
            runCatching {
                val data = org.json.JSONObject(json)
                when (data.optString("type")) {
                    "chats" -> {
                        val items = data.getJSONArray("chats")
                        chats = (0 until minOf(items.length(), 100)).map { index -> items.getJSONObject(index).let { ChatSummary(it.getString("id"), it.optString("title", "Chat")) } }
                        partialChats = data.optBoolean("partial")
                    }
                    "chat" -> {
                        if (data.optString("id") == selectedChat?.id) {
                            val items = data.getJSONArray("messages")
                            chatLines = (0 until minOf(items.length(), 40)).map { index -> items.getJSONObject(index).let { ChatLine(it.optString("id"), it.optString("role"), it.optString("content"), it.optBoolean("partial"), it.optBoolean("hasAttachments")) } }
                            partialMessages = data.optBoolean("partial")
                        }
                    }
                    "voice_invitation" -> {
                        val id = data.optString("conversationId")
                        if (id.isNotEmpty() && id.length <= 128) { incomingAccepted = ConnectionHub.acceptedInvitation; incomingVoiceChat = id; incomingRevision++ }
                    }
                    "assistant_answer" -> {
                        // The answer to a voice message. The send reply only meant the
                        // computer accepted it, so this is what ends the wait and
                        // gives VoiceConversation something to speak.
                        val id = data.optString("conversationId")
                        if (id.isNotEmpty() && id == selectedChat?.id) {
                            val line = ChatLine(
                                data.optString("messageId"),
                                "assistant",
                                data.optString("text"),
                                false,
                                false,
                            )
                            chatLines = chatLines.filterNot { it.id == line.id && line.id.isNotEmpty() } + line
                            // Keep waiting TRUE so the speak effect fires. Clearing it
                            // here was the whole reason no answer was ever spoken: the
                            // effect gates on `waiting`, and this line removed the only
                            // reason it had to run. The effect clears it once it has
                            // actually spoken.
                            voiceWaiting = true
                        }
                    }
                    "autopilot_result" -> { sending = false; pairNotice = data.optString("message", "Check autopilot on the computer.") }
                    "send_result" -> {
                        sending = false
                        pairNotice = data.optString("message", "Check the chat before retrying.")
                        // A refused send means no answer is coming; drop the wait so the
                        // call does not sit on "Thinking" for ever.
                        if (!data.optBoolean("ok") && voicePending) voiceWaiting = false
                        if (data.optBoolean("ok")) {
                            // Leave voiceWaiting alone. send_result only says the message
                            // was accepted; the model has not answered. Raising the flag
                            // here made the phone wait for an answer that did not exist
                            // yet, and clearing it would stop the answer being spoken.
                            if (!voicePending) { chatDraft = ""; selectedChat?.let { drafts.remove(it.id) } }
                        }
                        voicePending = false
                    }
                    "error" -> pairNotice = data.optString("message", "Could not load chats.")
                }
            }.onFailure { pairNotice = "The computer sent an invalid response." }
        }
        override fun paired() { paired = true; connected = true; pairing = false; fingerprint = ""; code = ""; page = Page.Chats; preferences.edit().putString("lan_url", lan).apply(); pairNotice = "Connected. Open the same chat on your computer to send a message." }
    } }
    val client = remember { ConnectionHub.client(context) }

    // A call answered from the lock screen arrives with a chat id. Poll for it on
    // every start as well as on first composition, because onNewIntent can land
    // while this screen is already composed.
    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    var startTick by remember { mutableIntStateOf(0) }
    DisposableEffect(lifecycleOwner) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_START) startTick++
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(startTick) {
        val answered = (context as? MainActivity)?.consumeAnsweredConversation() ?: return@LaunchedEffect
        // Wait for the session so the chat can actually be requested.
        if (!ConnectionHub.connected) return@LaunchedEffect
        selectedChat = chats.firstOrNull { it.id == answered } ?: ChatSummary(answered, "Computer chat")
        chatLines = emptyList()
        voiceWaiting = false
        autoVoice = true
        page = Page.VoiceChat
        ConnectionHub.clearInvitation()
        if (!client.requestChat(answered)) pairNotice = "The connection ended. Reconnect to continue."
    }
    LaunchedEffect(Unit) {
        paired = runCatching { secureStore.get("pairing")?.let { data -> val valid = data.size == 64; data.fill(0); valid } ?: false }.getOrElse { pairNotice = "Could not read saved pairing. Unpair and try again."; false }
    }

    // Reconnect by itself.
    //
    // Resume used to be reachable only from a button that appears once the app
    // already knows it is disconnected. So every launch after pairing sat there
    // disconnected until somebody found that button, and an invitation from the
    // computer had nothing to arrive on. Pairing once should be enough.
    // Keyed on `paired` because that is read asynchronously above; keying on Unit
    // would run before the value arrives and silently do nothing.
    LaunchedEffect(paired) {
        if (!paired || ConnectionHub.connected || pairing) return@LaunchedEffect
        if (lan.isBlank() && relay.isBlank()) return@LaunchedEffect
        pairing = true
        ConnectionHub.setPaired()
        // Start the listener first: it owns the retry loop, so the connection
        // survives this screen closing or the phone sleeping.
        if (!ConnectionHub.serviceActive) runCatching { CallListenerService.start(context) }
        try {
            client.resume(deviceId, lan, relay)
        } catch (error: Exception) {
            pairing = false
            pairNotice = "Could not reconnect automatically: ${error.message}. Tap Reconnect, and check the computer is running."
        }
    }
    // The service retries on its own; this only mirrors that into the screen so
    // the person can see it is trying rather than staring at "Disconnected".
    DisposableEffect(Unit) {
        val observer = object : ConnectionHub.CallObserver {
            override fun onNotice(message: String) { pairNotice = message }
        }
        ConnectionHub.setCallObserver(observer)
        onDispose { ConnectionHub.setCallObserver(null) }
    }
    DisposableEffect(uiEvents) {
        ConnectionHub.attach(uiEvents)
        onDispose { ConnectionHub.detach(uiEvents); if (!ConnectionHub.serviceActive) ConnectionHub.disconnect() }
    }
    fun startListeningService() {
        if (!ConnectionHub.connected) { pairNotice = "Connect to the computer first."; return }
        try {
            ContextCompat.startForegroundService(context, Intent(context, CallListenerService::class.java))
            keepListening = true
            pairNotice = "Background listening enabled. Android may still stop the connection."
        } catch (error: Exception) { keepListening = false; pairNotice = "Could not start background listening: ${error.message}" }
    }
    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) startListeningService() else pairNotice = "Notifications are required for background invitations."
    }
    LaunchedEffect(incomingVoiceChat) {
        if (incomingVoiceChat != null) { kotlinx.coroutines.delay(60_000); incomingVoiceChat = null }
    }
    LaunchedEffect(incomingVoiceChat, incomingAccepted, incomingRevision) {
        val id = incomingVoiceChat
        if (id != null && incomingAccepted && ConnectionHub.acceptedInvitation && ConnectionHub.activityVisible && connected && !sending) {
            incomingVoiceChat = null; ConnectionHub.clearInvitation()
            selectedChat = chats.firstOrNull { it.id == id } ?: ChatSummary(id, "Computer chat")
            chatLines = emptyList(); voiceWaiting = false; autoVoice = true; page = Page.VoiceChat
            if (!client.requestChat(id)) pairNotice = "The connection ended. Reconnect to continue."
        }
    }
    incomingVoiceChat?.let { id ->
        AlertDialog(onDismissRequest = { incomingVoiceChat = null; ConnectionHub.clearInvitation() },
            title = { Text("Voice conversation invitation") },
            text = { Text("Answer to start an automated voice conversation with your computer. Your spoken words are transcribed and sent automatically; speech services may use the network. The microphone requires permission and works only while this screen is open. This is not a cellular or emergency call.") },
            confirmButton = { TextButton(onClick = {
                incomingVoiceChat = null; ConnectionHub.clearInvitation()
                if (connected && !sending) {
                    selectedChat = chats.firstOrNull { it.id == id } ?: ChatSummary(id, "Computer chat")
                    chatLines = emptyList(); voiceWaiting = false; autoVoice = true; page = Page.VoiceChat
                    if (!client.requestChat(id)) pairNotice = "The connection ended. Reconnect to continue."
                } else pairNotice = "The phone is busy or disconnected. Reconnect and open the chat manually."
            }) { Text("Open voice chat") } },
            dismissButton = { TextButton(onClick = { incomingVoiceChat = null; ConnectionHub.clearInvitation() }) { Text("Dismiss") } })
    }
    LaunchedEffect(connected) { if (connected && !client.requestChats()) pairNotice = "Could not request chats." }
    LaunchedEffect(page, selectedChat?.id, connected, sending) {
        if ((page == Page.Chat || page == Page.VoiceChat) && connected && !sending) {
            while (true) {
                kotlinx.coroutines.delay(5_000)
                selectedChat?.let { client.requestChat(it.id) }
            }
        }
    }
    val qrScanner = rememberLauncherForActivityResult(ScanContract()) { result ->
        if (result.contents != null) {
            val parsed = parsePairInvite(result.contents)
            if (parsed == null) pairNotice = "This is not a valid ParleyCalls LAN invitation."
            else { code = parsed.code; room = parsed.room; lan = parsed.lan; pairNotice = "Invitation scanned. Verify the details, then tap Pair." }
        }
    }
    val cameraPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) qrScanner.launch(ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE).setPrompt("Scan the QR code on your computer").setBeepEnabled(false).setOrientationLocked(false))
        else { showManualPairing = true; pairNotice = "Camera permission was denied. Use the manual pairing details instead." }
    }
    var notice by remember { mutableStateOf("") }
    Scaffold(containerColor = MaterialTheme.colorScheme.background, topBar = {
        Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).statusBarsPadding().padding(16.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("ParleyCalls", style = MaterialTheme.typography.headlineMedium)
            TextButton(onClick = { page = Page.Settings }, enabled = !sending) { Text("Settings") }
        }
    }, bottomBar = {
        Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).navigationBarsPadding().padding(8.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
            TextButton(onClick = { page = Page.Pair }, enabled = !sending) { Text("Pair") }
            TextButton(onClick = { page = Page.Chats }, enabled = !sending) { Text("Chats") }
            TextButton(onClick = { page = Page.Settings }, enabled = !sending) { Text("Settings") }
        }
    }) { inset ->
        Column(Modifier.fillMaxSize().padding(inset).verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            when (page) {
                Page.Pair -> {
                    Text("Pair with your computer", style = MaterialTheme.typography.headlineMedium)
                    Text("Connect your phone and computer to the same Wi-Fi. On the computer open Settings → Phone pairing, choose its Wi-Fi IPv4, then generate a fresh QR code. Allow Parley through Windows Firewall on private networks if prompted. Scan here, tap Pair, then compare and approve the confirmation string on both devices. Guest networks can block device-to-device connections.")
                    if (paired) Text("A computer is paired. Unpair it in Settings before pairing another.")
                    OutlinedButton(onClick = {
                        if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) qrScanner.launch(ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE).setPrompt("Scan the QR code on your computer").setBeepEnabled(false).setOrientationLocked(false))
                        else cameraPermission.launch(Manifest.permission.CAMERA)
                    }, enabled = !paired && !pairing) { Text("Scan QR code in app") }
                    OutlinedButton(onClick = { showManualPairing = !showManualPairing }, enabled = !paired && !pairing) { Text(if (showManualPairing) "Hide manual pairing" else "Enter pairing details instead") }
                    if (showManualPairing && !paired) {
                        Text("On your computer choose Show manual pairing. Enter all three details below, or paste the complete private invitation here. The eight-character code alone is not enough.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        OutlinedTextField(value = pastedInvite, onValueChange = { pastedInvite = it.take(1024) }, label = { Text("Paste complete invitation (optional)") }, enabled = !pairing, modifier = Modifier.fillMaxWidth())
                        OutlinedButton(onClick = {
                            val parsed = parsePairInvite(pastedInvite.trim())
                            if (parsed == null) pairNotice = "Invalid invitation. Copy the complete invitation from your computer, or enter all three fields below."
                            else { code = parsed.code; room = parsed.room; lan = parsed.lan; pastedInvite = ""; pairNotice = "Invitation loaded. Tap Pair, then compare the confirmation strings." }
                        }, enabled = !pairing && pastedInvite.isNotBlank()) { Text("Use invitation") }
                    }
                    OutlinedTextField(value = code, onValueChange = { code = it.uppercase().filter { c -> c in "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" }.take(8) }, label = { Text("Pairing code") }, enabled = !paired && !pairing, singleLine = true, textStyle = androidx.compose.ui.text.TextStyle(fontFamily = Mono), modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = room, onValueChange = { room = it.lowercase().filter { c -> c in "0123456789abcdef" }.take(64) }, label = { Text("Room ID") }, enabled = !paired && !pairing, textStyle = androidx.compose.ui.text.TextStyle(fontFamily = Mono), modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = lan, onValueChange = { lan = it }, label = { Text("Computer LAN address (ws://…:47822)") }, enabled = !paired && !pairing, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = {
                            try { client.begin(code, room, deviceId, lan, relay); pairing = true; fingerprint = "" }
                            catch (error: Exception) { pairNotice = error.message ?: "Could not start pairing." }
                        }, enabled = !paired && !pairing && code.length == 8 && room.length == 64 && (lan.isNotBlank() || relay.isNotBlank()), shape = RoundedCornerShape(12.dp)) { Text("Pair") }
                        if (pairing) OutlinedButton(onClick = { client.cancel(); pairing = false; fingerprint = ""; pairNotice = "Pairing cancelled." }) { Text("Cancel") }
                    }
                    if (fingerprint.isNotEmpty()) {
                        Text("Compare this string on your computer:")
                        Text(fingerprint, fontFamily = Mono, fontWeight = FontWeight.Bold)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { client.approve(); fingerprint = ""; pairNotice = "Waiting for computer approval…" }) { Text("They match") }
                            OutlinedButton(onClick = { client.reject(); fingerprint = ""; pairing = false }) { Text("They do not match") }
                        }
                    }
                    if (pairNotice.isNotEmpty()) Text(pairNotice, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Page.Chats -> {
                    Text("Chats", style = MaterialTheme.typography.headlineMedium)
                    Text("Recent text-only snapshots from your computer. Open the same chat on the computer before sending. Attachments are not supported.")
                    if (!connected) Text(if (paired) "Session disconnected. Start the companion listener on your computer, then reconnect." else "Pair your computer to see chats.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (!paired) Button(onClick = { page = Page.Pair }) { Text("Pair a computer") }
                    if (connected) OutlinedButton(onClick = { if (!client.requestChats()) pairNotice = "Could not request chats." }) { Text("Refresh") }
                    if (paired && !connected) Button(onClick = { try { client.resume(deviceId, lan, relay); pairing = true } catch (error: Exception) { pairNotice = error.message ?: "Could not reconnect." } }, enabled = !pairing && (lan.isNotBlank() || relay.isNotBlank())) { Text("Reconnect") }
                    if (partialChats) Text("Only the first 100 chats are shown.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    chats.forEach { chat ->
                        OutlinedButton(onClick = { selectedChat = chat; chatDraft = drafts[chat.id].orEmpty(); chatLines = emptyList(); page = Page.Chat; if (!client.requestChat(chat.id)) pairNotice = "The session is disconnected." }, enabled = connected, modifier = Modifier.fillMaxWidth()) { Text(chat.title) }
                    }
                    if (pairNotice.isNotEmpty()) Text(pairNotice, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Page.Chat -> {
                    Text(selectedChat?.title ?: "Chat", style = MaterialTheme.typography.headlineMedium)
                    Text("Open this chat on your computer before sending. Attachments and long messages may be omitted or shortened.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (partialMessages) Text("Showing only the most recent 40 messages.")
                    chatLines.forEach { line ->
                        Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface, RoundedCornerShape(12.dp)).padding(12.dp)) {
                            Text(if (line.role == "user") "You" else "Parley", fontWeight = FontWeight.SemiBold)
                            Text(line.text, style = MaterialTheme.typography.bodyLarge)
                            if (line.partial || line.attachments) Text(if (line.partial && line.attachments) "Text shortened; attachments omitted." else if (line.partial) "Text shortened." else "Attachments omitted.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    OutlinedButton(onClick = { voiceWaiting = false; autoVoice = false; page = Page.VoiceChat }, enabled = connected && !sending) { Text("Voice conversation") }
                    OutlinedButton(onClick = { showAuto = !showAuto }, enabled = connected && !sending) { Text(if (showAuto) "Hide autopilot" else "Autopilot controls") }
                    if (showAuto) {
                        Text("Read-only, foreground autopilot on the computer. The same chat must be open there. API use may incur charges; no file changes or background calls.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        OutlinedTextField(value = autoPrompt, onValueChange = { autoPrompt = it.take(4000) }, label = { Text("Repeated instruction") }, enabled = !sending, modifier = Modifier.fillMaxWidth())
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(value = autoTurns, onValueChange = { autoTurns = it.filter(Char::isDigit).take(2) }, label = { Text("Turns") }, singleLine = true, enabled = !sending, modifier = Modifier.weight(1f))
                            OutlinedTextField(value = autoMinutes, onValueChange = { autoMinutes = it.filter(Char::isDigit).take(3) }, label = { Text("Minutes") }, singleLine = true, enabled = !sending, modifier = Modifier.weight(1f))
                            OutlinedTextField(value = autoErrors, onValueChange = { autoErrors = it.filter(Char::isDigit).take(1) }, label = { Text("Errors") }, singleLine = true, enabled = !sending, modifier = Modifier.weight(1f))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = {
                                val target = selectedChat
                                if (target != null && client.controlAutopilot(target.id, true, autoPrompt.trim(), autoTurns.toIntOrNull() ?: 0, autoMinutes.toIntOrNull() ?: 0, autoErrors.toIntOrNull() ?: 0)) { sending = true; pairNotice = "Starting read-only autopilot…" }
                                else pairNotice = "Enter an instruction and limits up to 40 turns, 120 minutes and 3 errors."
                            }, enabled = connected && !sending) { Text("Start") }
                            OutlinedButton(onClick = {
                                val target = selectedChat
                                if (target != null && client.controlAutopilot(target.id, false, "", 0, 0, 0)) { sending = true; pairNotice = "Stopping autopilot…" }
                                else pairNotice = "Could not send the stop request. Check the connection."
                            }, enabled = connected && !sending) { Text("Stop") }
                        }
                    }
                    OutlinedTextField(value = chatDraft, onValueChange = { value -> chatDraft = value; selectedChat?.let { drafts[it.id] = value } }, label = { Text("Message") }, enabled = connected && !sending, modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = {
                            val target = selectedChat
                            if (target != null && client.sendMessage(target.id, chatDraft.trim())) { sending = true; pairNotice = "Sending to your computer…" }
                            else pairNotice = "Could not send. Check the connection and keep the message below 8192 UTF-8 bytes."
                        }, enabled = connected && !sending && chatDraft.isNotBlank()) { Text("Send") }
                        OutlinedButton(onClick = { selectedChat?.let { client.requestChat(it.id) } }, enabled = connected && !sending) { Text("Refresh") }
                    }
                    if (pairNotice.isNotEmpty()) Text(pairNotice, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    OutlinedButton(onClick = { page = Page.Chats }, enabled = !sending) { Text("Back to chats") }
                }
                Page.VoiceChat -> VoiceConversation(
                    title = selectedChat?.title ?: "Your computer",
                    connected = connected, sending = sending, waiting = voiceWaiting, automatic = autoVoice,
                    latestAnswer = chatLines.lastOrNull { it.role == "assistant" }, baseline = voiceBaseline,
                    notice = pairNotice,
                    onSubmit = { text ->
                        val target = selectedChat
                        if (target != null && client.sendMessage(target.id, text)) {
                            voiceBaseline = chatLines.lastOrNull { it.role == "assistant" }?.id
                            voicePending = true; voiceWaiting = false; sending = true; pairNotice = "Sending transcript to your computer…"
                        } else pairNotice = "Could not send the transcript. Check your connection and try again."
                    },
                    onAnswerSpoken = { voiceWaiting = false },
                    onEnd = { voiceWaiting = false; page = Page.Chat }
                )
                Page.Call -> VoiceCheck(onEnd = { page = Page.Settings })
                Page.Settings -> {
                    Text("Settings", style = MaterialTheme.typography.headlineMedium)
                    Text("Relay fallback", style = MaterialTheme.typography.titleMedium)
                    Text("Optional HTTPS base URL for your own relay. Direct LAN will be preferred when transport is available.")
                    OutlinedTextField(value = relay, onValueChange = { relay = it; notice = "" }, label = { Text("Relay URL") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Button(onClick = {
                        val value = relay.trim()
                        val uri = runCatching { java.net.URI(value) }.getOrNull()
                        if (value.isEmpty() || (uri?.scheme == "https" && !uri.host.isNullOrBlank() && uri.userInfo == null && uri.query == null && uri.fragment == null)) {
                            preferences.edit().putString("relay_url", value).apply()
                            notice = "Relay setting saved. Use the same relay on your computer."
                        } else notice = "Enter an HTTPS URL without credentials, query or fragment."
                    }) { Text("Save") }
                    if (notice.isNotEmpty()) Text(notice, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text("Voice", style = MaterialTheme.typography.titleMedium)
                    Text("Test speech on this device. This does not start a call or send a transcript.")
                    OutlinedButton(onClick = { page = Page.Call }) { Text("Check voice") }
                    Text("Background invitations", style = MaterialTheme.typography.titleMedium)
                    Text("Keep the encrypted connection open with a persistent notification. Voice invitations can vibrate and appear on the lock screen. Android can still suspend or stop the service; keep the computer connected. Audio begins only in the opened voice screen.")
                    if (!keepListening) Button(onClick = {
                        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                        else startListeningService()
                    }, enabled = connected) { Text("Enable background listening") }
                    else OutlinedButton(onClick = {
                        context.stopService(Intent(context, CallListenerService::class.java)); keepListening = false
                        pairNotice = "Background listening stopped; reconnect if needed."
                    }) { Text("Stop background listening") }
                    Text("Allow notification and full-screen permissions in Android settings if prompted. The device controls sound and vibration.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (Build.VERSION.SDK_INT >= 34 && !context.getSystemService(android.app.NotificationManager::class.java).canUseFullScreenIntent()) {
                        OutlinedButton(onClick = {
                            runCatching { context.startActivity(Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, android.net.Uri.parse("package:${context.packageName}"))) }
                                .onFailure { pairNotice = "Open Android settings to allow full-screen notifications." }
                        }) { Text("Full-screen notification settings") }
                    }
                    Text("Paired computer", style = MaterialTheme.typography.titleMedium)
                    Text(if (paired) "Paired. Text chats are available while connected." else "Not paired")
                    OutlinedButton(onClick = { unpairDialog = true }, enabled = paired) { Text("Unpair") }
                    if (unpairDialog) AlertDialog(onDismissRequest = { unpairDialog = false }, title = { Text("Unpair computer?") }, text = { Text("Remove the stored key from this phone. Also unpair on your computer.") }, confirmButton = {
                        TextButton(onClick = { context.stopService(Intent(context, CallListenerService::class.java)); keepListening = false; ConnectionHub.disconnect(); runCatching { secureStore.clear() }.onSuccess { paired = false; connected = false; chats = emptyList(); chatLines = emptyList(); drafts.clear(); chatDraft = ""; pairNotice = "Unpaired on this phone. Also unpair on the computer." }.onFailure { pairNotice = "Could not remove the saved pairing." }; unpairDialog = false; page = Page.Pair }) { Text("Unpair") }
                    }, dismissButton = { TextButton(onClick = { unpairDialog = false }) { Text("Cancel") } })
                }
            }
        }
    }
}

@Composable
private fun VoiceCheck(onEnd: () -> Unit) {
    val context = androidx.compose.ui.platform.LocalContext.current
    var caption by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("Tap the microphone to check speech recognition.") }
    var voice by remember { mutableStateOf<VoiceSession?>(null) }
    DisposableEffect(context) {
        val session = VoiceSession(context, { text, _ -> caption = text }, { text -> status = text })
        voice = session
        onDispose { session.close(); voice = null }
    }
    val microphone = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) voice?.listen() else status = "Microphone permission is needed to recognize speech."
    }
    Text("Voice check", style = MaterialTheme.typography.headlineMedium)
    Text("Local test only. No call or chat is connected.", color = MaterialTheme.colorScheme.onSurfaceVariant)
    Box(Modifier.fillMaxWidth().padding(vertical = 20.dp), contentAlignment = Alignment.Center) {
        Box(Modifier.size(112.dp).border(2.dp, MaterialTheme.colorScheme.primary, CircleShape).padding(10.dp)
            .background(MaterialTheme.colorScheme.primary, CircleShape)
            .clickable {
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) voice?.listen()
                else microphone.launch(Manifest.permission.RECORD_AUDIO)
            }.semantics { contentDescription = "Start listening or interrupt speech" }, contentAlignment = Alignment.Center) {
            Text("Speak", color = MaterialTheme.colorScheme.onPrimary, style = MaterialTheme.typography.labelLarge)
        }
    }
    Text(status, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Text(if (caption.isBlank()) "Your live caption appears here." else caption, style = MaterialTheme.typography.bodyLarge)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedButton(onClick = { voice?.mute() }) { Text("Mute") }
        OutlinedButton(onClick = { voice?.speak(caption) }, enabled = caption.isNotBlank()) { Text("Read caption") }
        Button(onClick = onEnd) { Text("End") }
    }
}

/**
 * The in-call experience.
 *
 * Presentation lives in CallScreen; this keeps the speech plumbing that was
 * already verified - recogniser, TTS, auto-listen, barge-in - and feeds it.
 */
@Composable
private fun VoiceConversation(
    title: String,
    connected: Boolean,
    sending: Boolean,
    waiting: Boolean,
    automatic: Boolean,
    latestAnswer: ChatLine?,
    baseline: String?,
    notice: String,
    onSubmit: (String) -> Unit,
    onAnswerSpoken: () -> Unit,
    onEnd: () -> Unit,
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    var caption by remember { mutableStateOf("") }
    var finalCaption by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("") }
    var voice by remember { mutableStateOf<VoiceSession?>(null) }
    var autoActive by remember { mutableStateOf(automatic) }
    var soundEnabled by remember { mutableStateOf(true) }
    var muted by remember { mutableStateOf(false) }
    var speaking by remember { mutableStateOf(false) }
    val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    var screenActive by remember(lifecycle) { mutableStateOf(lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) }
    val canAutoListen = rememberUpdatedState(autoActive && soundEnabled && connected && !sending && screenActive)

    DisposableEffect(context) {
        val session = VoiceSession(
            context,
            { text, final -> caption = text; finalCaption = final },
            { status = it },
            {
                speaking = false
                if (canAutoListen.value && ConnectionHub.activityVisible) voice?.listen()
            },
        )
        voice = session
        onDispose { session.close(); voice = null }
    }

    // Speak the answer, once.
    //
    // This effect is the only place an answer becomes sound, so it has to be
    // certain it fires. It keys on the answer id as well as the wait flag: the
    // flag is raised when the answer arrives, and the id changes even if an
    // answer arrives while the flag was already set.
    LaunchedEffect(waiting, latestAnswer?.id, voice, screenActive, soundEnabled) {
        val answer = latestAnswer
        // `voice` is a delegated property (by remember), so it cannot be smart
        // cast. Hold it in a local before using it.
        val session = voice
        if (!screenActive || !soundEnabled || !waiting || session == null) return@LaunchedEffect
        if (answer == null || answer.id.isEmpty() || answer.id == baseline) return@LaunchedEffect
        speaking = true
        val spoken = session.speak(answer.text)
        if (!spoken) speaking = false
        // Clear the flag whether or not playback started: a failed read must not
        // leave the call stuck on "Thinking", and the next answer re-raises it.
        onAnswerSpoken()
    }

    val microphone = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted && ConnectionHub.activityVisible) voice?.listen()
        else status = "Microphone permission is required to talk."
    }

    LaunchedEffect(voice, automatic, screenActive) {
        if (autoActive && automatic && voice != null && connected && screenActive && ConnectionHub.activityVisible) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) voice?.listen()
            else microphone.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    LaunchedEffect(finalCaption, caption, autoActive, sending, waiting, connected) {
        if (autoActive && finalCaption && caption.isNotBlank() && !sending && !waiting && connected && ConnectionHub.activityVisible) {
            val text = caption.trim()
            finalCaption = false
            caption = ""
            onSubmit(text)
        }
    }

    DisposableEffect(lifecycle, voice) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_START) screenActive = true
            if (event == androidx.lifecycle.Lifecycle.Event.ON_STOP) {
                screenActive = false
                autoActive = false
                voice?.mute()
                speaking = false
            }
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }

    CallScreen(
        title = title,
        connected = connected,
        listening = autoActive && !muted,
        speaking = speaking,
        thinking = waiting || sending,
        caption = caption,
        status = if (notice.isNotBlank()) notice else status,
        muted = muted,
        onEnd = { voice?.mute(); onEnd() },
        onToggleListen = {
            muted = false
            soundEnabled = true
            autoActive = true
            finalCaption = false
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) voice?.listen()
            else microphone.launch(Manifest.permission.RECORD_AUDIO)
        },
        onMute = {
            if (muted) {
                muted = false
                autoActive = true
                voice?.listen()
            } else {
                muted = true
                autoActive = false
                voice?.mute()
            }
        },
    )
}

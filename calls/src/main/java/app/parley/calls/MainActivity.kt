package app.parley.calls

import android.os.Bundle
import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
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
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { CallsTheme { CallsApp() } }
    }
}

@Composable
private fun CallsTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val bg = if (dark) Color(0xFF0E121A) else Color(0xFFF1F3F7)
    val surface = if (dark) Color(0xFF141924) else Color.White
    val sunk = if (dark) Color(0xFF1B2131) else Color(0xFFE7EBF2)
    val fg = if (dark) Color(0xFFE8ECF5) else Color(0xFF141A26)
    val fg2 = if (dark) Color(0xFFB0BAD0) else Color(0xFF434E66)
    val accent = if (dark) Color(0xFF8392FF) else Color(0xFF3347D9)
    val onAccent = if (dark) Color(0xFF0B1022) else Color.White
    val line = if (dark) Color(0xFF283044) else Color(0xFFD6DCE7)
    val soft = if (dark) Color(0xFF222A55) else Color(0xFFE3E7FC)
    val bad = if (dark) Color(0xFFF0707A) else Color(0xFFB02A2A)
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

private enum class Page { Pair, Chats, Chat, Call, Settings }

@Composable
private fun CallsApp() {
    val context = androidx.compose.ui.platform.LocalContext.current
    val preferences = remember { context.getSharedPreferences("calls_settings", 0) }
    var page by remember { mutableStateOf(Page.Pair) }
    var code by remember { mutableStateOf("") }
    var relay by remember { mutableStateOf(preferences.getString("relay_url", "") ?: "") }
    var notice by remember { mutableStateOf("") }
    Scaffold(containerColor = MaterialTheme.colorScheme.background, topBar = {
        Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).statusBarsPadding().padding(16.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("ParleyCalls", style = MaterialTheme.typography.headlineMedium)
            TextButton(onClick = { page = Page.Settings }) { Text("Settings") }
        }
    }, bottomBar = {
        Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).navigationBarsPadding().padding(8.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
            TextButton(onClick = { page = Page.Pair }) { Text("Pair") }
            TextButton(onClick = { page = Page.Chats }) { Text("Chats") }
            TextButton(onClick = { page = Page.Settings }) { Text("Settings") }
        }
    }) { inset ->
        Column(Modifier.fillMaxSize().padding(inset).verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            when (page) {
                Page.Pair -> {
                    Text("Pair with your computer", style = MaterialTheme.typography.headlineMedium)
                    Text("Enter the eight-character code shown by Parley. Pairing is not available in this build yet.")
                    OutlinedTextField(value = code, onValueChange = { code = it.uppercase().filter { c -> c in "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" }.take(8) }, label = { Text("Pairing code") }, singleLine = true, textStyle = androidx.compose.ui.text.TextStyle(fontFamily = Mono), modifier = Modifier.fillMaxWidth())
                    Button(onClick = {}, enabled = false, shape = RoundedCornerShape(12.dp)) { Text("Pair") }
                    Text("No computer is paired. No chat or voice traffic is sent.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Page.Chats -> {
                    Text("Chats", style = MaterialTheme.typography.headlineMedium)
                    Text("Your computer is the source of truth. Pair it to see your chats.")
                    Button(onClick = { page = Page.Pair }) { Text("Pair a computer") }
                }
                Page.Chat -> { Text("Chat", style = MaterialTheme.typography.headlineMedium); Text("Pair your computer before opening a chat."); Button(onClick = { page = Page.Pair }) { Text("Pair a computer") } }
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
                            notice = "Relay setting saved. Transport is not available yet."
                        } else notice = "Enter an HTTPS URL without credentials, query or fragment."
                    }) { Text("Save") }
                    if (notice.isNotEmpty()) Text(notice, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text("Voice", style = MaterialTheme.typography.titleMedium)
                    Text("Test speech on this device. This does not start a call or send a transcript.")
                    OutlinedButton(onClick = { page = Page.Call }) { Text("Check voice") }
                    Text("Paired computer", style = MaterialTheme.typography.titleMedium)
                    Text("Not paired")
                    OutlinedButton(onClick = {}, enabled = false) { Text("Unpair") }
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

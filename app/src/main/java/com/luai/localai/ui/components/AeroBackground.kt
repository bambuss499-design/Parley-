package com.luai.localai.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.luai.localai.ui.theme.LocalLuaiPalette

@Composable
fun AeroBackground(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Box(modifier = modifier.fillMaxSize().background(LocalLuaiPalette.current.bgMid)) { content() }
}

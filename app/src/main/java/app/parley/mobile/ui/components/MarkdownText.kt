package app.parley.mobile.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.parley.mobile.ui.theme.parleyMono
import app.parley.mobile.ui.theme.LocalParleyPalette
import kotlinx.coroutines.delay

private sealed interface MdBlock {
    data class Paragraph(val text: String) : MdBlock
    data class Heading(val level: Int, val text: String) : MdBlock
    data class Code(val language: String, val code: String) : MdBlock
}

@Composable
fun MarkdownText(
    markdown: String,
    textColor: Color,
    modifier: Modifier = Modifier
) {
    val palette = LocalParleyPalette.current
    val blocks = remember(markdown) { parseBlocks(markdown) }

    SelectionContainer {
        Column(
            modifier = modifier,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            blocks.forEach { block ->
                when (block) {
                    is MdBlock.Heading -> {
                        val size = when (block.level) {
                            1 -> 19.sp
                            2 -> 17.5.sp
                            else -> 16.sp
                        }
                        Text(
                            text = parseInlineStyles(
                                text = block.text,
                                codeBg = palette.accentPrimary.copy(alpha = 0.14f),
                                codeColor = palette.accentPrimary
                            ),
                            color = textColor,
                            fontSize = size,
                            fontWeight = FontWeight.Bold,
                            lineHeight = (size.value + 6f).sp
                        )
                    }

                    is MdBlock.Paragraph -> {
                        Text(
                            text = parseInlineStyles(
                                text = block.text,
                                codeBg = palette.accentPrimary.copy(alpha = 0.12f),
                                codeColor = palette.accentPrimary
                            ),
                            color = textColor,
                            style = MaterialTheme.typography.bodyLarge
                        )
                    }

                    is MdBlock.Code -> {
                        CodeCard(
                            language = block.language,
                            code = block.code,
                            bg = palette.codeBackground,
                            accent = palette.accentSecondary
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CodeCard(
    language: String,
    code: String,
    bg: Color,
    accent: Color
) {
    val clipboard = LocalClipboardManager.current
    val palette = LocalParleyPalette.current
    var copied by remember { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1600)
            copied = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(bg)
            .border(1.dp, palette.glassBorder, RoundedCornerShape(16.dp))
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.glassSurface)
                .padding(horizontal = 12.dp, vertical = 7.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = language.ifBlank { "code" }.lowercase(),
                color = accent,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = parleyMono
            )
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .clickable {
                        clipboard.setText(AnnotatedString(code))
                        copied = true
                    }
                    .padding(horizontal = 6.dp, vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Icon(
                    imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                    contentDescription = "Copy code",
                    tint = palette.textSecondary,
                    modifier = Modifier.size(14.dp)
                )
                Text(
                    text = if (copied) "Copied" else "Copy",
                    color = palette.textSecondary,
                    fontSize = 11.sp
                )
            }
        }
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = code,
            color = palette.textPrimary,
            fontFamily = parleyMono,
            fontSize = 13.sp,
            lineHeight = 19.sp,
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(12.dp)
        )
    }
}

private fun parseBlocks(input: String): List<MdBlock> {
    val lines = input.replace("\r\n", "\n").split("\n")
    val out = mutableListOf<MdBlock>()
    val para = StringBuilder()
    var inCode = false
    var codeLang = ""
    val codeBuf = StringBuilder()

    fun flushPara() {
        val text = para.toString().trimEnd()
        if (text.isNotEmpty()) {
            out += MdBlock.Paragraph(text)
        }
        para.clear()
    }

    for (line in lines) {
        val trimmed = line.trimStart()
        if (trimmed.startsWith("```")) {
            if (!inCode) {
                flushPara()
                inCode = true
                codeLang = trimmed.removePrefix("```").trim()
                codeBuf.clear()
            } else {
                inCode = false
                out += MdBlock.Code(codeLang, codeBuf.toString().trimEnd())
                codeBuf.clear()
            }
            continue
        }

        if (inCode) {
            if (codeBuf.isNotEmpty()) codeBuf.append('\n')
            codeBuf.append(line)
            continue
        }

        val headingMatch = Regex("^(#{1,3})\\s+(.+)$").find(trimmed)
        if (headingMatch != null) {
            flushPara()
            out += MdBlock.Heading(
                level = headingMatch.groupValues[1].length,
                text = headingMatch.groupValues[2]
            )
            continue
        }

        if (trimmed.isEmpty()) {
            flushPara()
        } else {
            if (para.isNotEmpty()) para.append('\n')
            val bulletNormalized = if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
                "• " + trimmed.drop(2)
            } else {
                line
            }
            para.append(bulletNormalized)
        }
    }

    if (inCode && codeBuf.isNotEmpty()) {
        out += MdBlock.Code(codeLang, codeBuf.toString().trimEnd())
    } else {
        flushPara()
    }

    return out
}

private fun parseInlineStyles(
    text: String,
    codeBg: Color,
    codeColor: Color
): AnnotatedString = buildAnnotatedString {
    var i = 0
    while (i < text.length) {
        when {
            text.startsWith("**", i) -> {
                val end = text.indexOf("**", i + 2)
                if (end != -1) {
                    val inner = text.substring(i + 2, end)
                    pushStyle(SpanStyle(fontWeight = FontWeight.Bold))
                    append(inner)
                    pop()
                    i = end + 2
                } else {
                    append("**")
                    i += 2
                }
            }

            text[i] == '`' -> {
                val end = text.indexOf('`', i + 1)
                if (end != -1) {
                    val inner = text.substring(i + 1, end)
                    pushStyle(
                        SpanStyle(
                            fontFamily = parleyMono,
                            background = codeBg,
                            color = codeColor,
                            fontSize = 14.sp
                        )
                    )
                    append(" $inner ")
                    pop()
                    i = end + 1
                } else {
                    append('`')
                    i += 1
                }
            }

            text[i] == '*' -> {
                val end = text.indexOf('*', i + 1)
                if (end != -1 && end > i + 1 && !text.substring(i + 1, end).contains('\n')) {
                    val inner = text.substring(i + 1, end)
                    pushStyle(SpanStyle(fontStyle = FontStyle.Italic))
                    append(inner)
                    pop()
                    i = end + 1
                } else {
                    append('*')
                    i += 1
                }
            }

            else -> {
                append(text[i])
                i += 1
            }
        }
    }
}

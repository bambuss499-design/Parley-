package app.parley.mobile.engine

data class ParsedAssistantOutput(
    val thinking: String,
    val visibleAnswer: String,
    val isCurrentlyThinking: Boolean
)

object ThinkingParser {
    private const val OPEN_TAG = "<think>"
    private const val CLOSE_TAG = "</think>"

    fun parse(raw: String): ParsedAssistantOutput {
        if (raw.isEmpty()) {
            return ParsedAssistantOutput("", "", isCurrentlyThinking = false)
        }

        val startIdx = raw.indexOf(OPEN_TAG)
        if (startIdx == -1) {
            return ParsedAssistantOutput(
                thinking = "",
                visibleAnswer = raw.trimStart(),
                isCurrentlyThinking = false
            )
        }

        val afterOpen = raw.substring(startIdx + OPEN_TAG.length)
        val closeIdx = afterOpen.indexOf(CLOSE_TAG)
        return if (closeIdx == -1) {
            val prefix = raw.substring(0, startIdx).trim()
            ParsedAssistantOutput(
                thinking = afterOpen.trim(),
                visibleAnswer = prefix,
                isCurrentlyThinking = true
            )
        } else {
            val thinkingContent = afterOpen.substring(0, closeIdx).trim()
            val prefix = raw.substring(0, startIdx).trim()
            val suffix = afterOpen.substring(closeIdx + CLOSE_TAG.length).trimStart()
            val combined = buildString {
                if (prefix.isNotEmpty()) {
                    append(prefix)
                    if (suffix.isNotEmpty()) append("\n\n")
                }
                append(suffix)
            }
            ParsedAssistantOutput(
                thinking = thinkingContent,
                visibleAnswer = combined,
                isCurrentlyThinking = false
            )
        }
    }

    fun sanitizeForSpeech(text: String): String {
        val parsed = parse(text).visibleAnswer
        return parsed
            .replace(Regex("```[\\s\\S]*?```"), " Code snippet omitted. ")
            .replace(Regex("`([^`]*)`"), "$1")
            .replace(Regex("\\*\\*([^*]*)\\*\\*"), "$1")
            .replace(Regex("\\*([^*]*)\\*"), "$1")
            .replace(Regex("#{1,6}\\s*"), "")
            .replace(Regex("\\[([^\\]]+)]\\([^)]+\\)"), "$1")
            .replace(Regex("\\s+"), " ")
            .trim()
    }
}

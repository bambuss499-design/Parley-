package app.parley.calls

internal fun validAutopilotRequest(id: String, start: Boolean, prompt: String, turns: Int, minutes: Int, errors: Int): Boolean {
    if (id.isEmpty() || id.length > 128) return false
    return !start || (prompt.isNotBlank() && prompt.toByteArray(Charsets.UTF_8).size <= 4000 && turns in 1..40 && minutes in 1..120 && errors in 1..3)
}

# Cloud providers, recovery behaviour, Team canvas and mobile themes

## Cloud providers

Cloud chats use one provider at a time. Arena remains the default; the model
picker and **Settings → General → AI providers** also support OpenAI, Anthropic,
Google Gemini, Perplexity, OpenRouter, Groq, DeepSeek, xAI, Mistral and Together AI.

- Every provider has its own API key. Keys are written to Windows Credential
  Manager (`app.parley.desktop.providers`) and are never stored in the SQLite
  database, logs or error messages. An Arena key saved by an older Parley
  version is read from its previous credential entry and can be removed from
  the same screen.
- Arena and most providers use the OpenAI-compatible streaming API. Anthropic
  uses the Messages API and Google uses `streamGenerateContent`; both are
  converted from the same internal history, including local images.
- Model lists come from the provider. A typed model ID is always accepted, so a
  newly released model does not require an app update. Known fallback IDs are
  shown when discovery fails.
- Requests, attachments and workspace files that the assistant reads are sent
  to the selected provider and may be billed by it. A connection test sends only
  a fixed two-word prompt.

## "Filtered" or stopped answers

A provider can finish a response with `length`/`max_tokens` or with a safety
filter even when the account has credit. Parley now:

1. Continues automatically (up to three times) when the output-token limit is
   reached, instead of reporting a filter.
2. Reports a real safety refusal as such: the partial answer is kept, the error
   is not written into the transcript, and the chat remains usable.
3. Never saves an error notice as an assistant message, and ignores notices that
   older versions saved, so a refusal cannot poison later requests in the same
   chat.
4. Raises the default maximum generation tokens to 4096. The setting still
   caps output and can be lowered for cost control.

Workspace safety is unchanged: one mutation per response, revalidation of the
folder and permission at dispatch time, and a new user request after untrusted
content is read.

## Website and app code in the chat

When a folder is connected, the cloud system prompt asks the model to save
website files with the file commands and to keep the chat reply to a summary.
Large code blocks and complete `<!doctype html>` documents are collapsed by
default with a **Show code** control, so generated source no longer floods the
answer. Nothing is hidden permanently and copying is still available.

## Team canvas

**Team canvas** replaces the chat area with a dot-grid canvas, one movable and
resizable window per team member, and a task dock. A team starts with Lead,
Builder and Reviewer; you can add up to eight members, rename them, choose a
role, and set a provider and model per member. Configuration, the transcript
and window geometry live in local WebView storage for that chat and are removed
when the chat is deleted.

Small tasks go to the start member only. Large or project-shaped tasks get a
planning pass; the lead delegates with `@Name: task` or `HANDOFF: Name - task`
lines, delegated members run in order, and a member can hand back. A round stops
at the **Turns** limit, when the queue is empty, or on **Stop**. There is no
guarantee that a model will delegate correctly.

Team members use configured cloud providers, so each turn may be billed; a
local-only installation needs a provider key before a member can answer. The
main assistant in an Arena API chat receives the latest team replies as
untrusted context on its next turn. See `docs/companion.md` for placement and
the manual checks file for what has not been exercised in a real window.

## Mobile

- The **Claude** appearance is mobile-only: warm paper (light) or warm charcoal
  (dark), terracotta accent, serif headings and the same rounded message and
  composer shapes. It follows the device light/dark setting.
- The model selector moved from the title bar into the composer, directly above
  the text field, where it is easy to reach with a thumb.
- **Mechanical keys** (off by default) synthesises short keycap clicks on the
  phone while typing and while an answer streams. No audio file is downloaded;
  the sound can be disabled in Settings. The desktop has the same toggle in
  Settings → Appearance and as **Keys** in the chat title bar, synthesised with
  Web Audio.

## Chats that stopped working after a code block

Older builds disabled file commands permanently once any earlier message in the
chat contained a fenced code block, quoted passage, tool transcript or image.
A website chat almost always contains code, so those chats appeared broken for
good. Now every old message is still treated as untrusted for command matching,
but only untrusted material in the **current** request (or a file/web result in
this round) blocks file actions. A pasted document in the message you just sent
still requires a text-only follow-up; old answers no longer do.

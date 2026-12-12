import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  Brain,
  ImagePlus,
  Loader2,
  Mic,
  Send,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { EngineStatus, PersonalityPreset } from '../types';

interface ComposerProps {
  input: string;
  onChangeInput: (val: string) => void;
  images: string[];
  onAddImages: (imgs: string[]) => void;
  onRemoveImage: (index: number) => void;
  onSend: () => void;
  blocked?: boolean;
  blockedHint?: string;
  onStop: () => void;
  isStreaming: boolean;
  /**
   * Dictation state, and the handlers the microphone button calls.
   *
   * It was `listening` plus a one-shot toggle: a single 8-second Windows SAPI
   * capture with no way to see that it had started. Hold-to-talk needs a press
   * and a release, and the state has to say which of the three phases it is in.
   */
  dictation: 'idle' | 'recording' | 'transcribing';
  onDictationStart: () => void;
  onDictationStop: () => void;
  /** Dictation needs a desktop window and a microphone; hidden where it cannot work. */
  dictationAvailable: boolean;
  /** What the recogniser has heard so far, shown while recording. */
  dictationInterim?: string;
  enableThinking: boolean;
  onToggleThinking: () => void;
  engineStatus: EngineStatus;
  conversationKind?: 'local' | 'arena_agent' | 'arena_api';
  activePersonality?: PersonalityPreset;
  brand?: 'Claude' | 'Parley';
  onToast: (tone: 'info' | 'success' | 'error', msg: string) => void;
  /** Roblox Studio chat mode for this chat, and how to change it. */
  roblox?: {
    on: boolean;
    connected: boolean;
    toolCount: number;
    onToggle: () => void;
    busy?: boolean;
  };
}

export function Composer({
  input,
  onChangeInput,
  images,
  onAddImages,
  onRemoveImage,
  onSend,
  blocked = false,
  blockedHint,
  onStop,
  isStreaming,
  dictation,
  onDictationStart,
  onDictationStop,
  dictationAvailable,
  dictationInterim = '',
  enableThinking,
  onToggleThinking,
  engineStatus,
  conversationKind = 'local',
  activePersonality,
  brand = 'Parley',
  onToast,
  roblox,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handlePickImages = async () => {
    try {
      const selected = await open({
        multiple: true,
        title: 'Attach Images for Vision Analysis',
        filters: [
          {
            name: 'Images',
            extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'],
          },
        ],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      const loaded: string[] = [];
      for (const p of paths) {
        const dataUrl = await api.readImageAsDataUrl(p);
        loaded.push(dataUrl);
      }
      if (loaded.length > 0) {
        onAddImages(loaded);
      }
    } catch (e) {
      onToast('error', `Could not read image: ${String(e)}`);
    }
  };

  const handlePaste = async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imgFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imgFiles.push(file);
      }
    }
    if (imgFiles.length === 0) return;

    e.preventDefault();
    const urls: string[] = [];
    for (const f of imgFiles) {
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Clipboard image read failed'));
        reader.readAsDataURL(f);
      });
      urls.push(url);
    }
    if (urls.length > 0) {
      onAddImages(urls);
      onToast('info', `Pasted ${urls.length} screenshot${urls.length > 1 ? 's' : ''} from clipboard`);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!isStreaming && !blocked) onSend();
    }
  };

  const canSend =
    !blocked && !isStreaming && (input.trim().length > 0 || images.length > 0);
  const visionReady = conversationKind !== 'local' || (engineStatus.phase === 'ready' && engineStatus.hasVision);

  return (
    <div className="px-4 pb-4 pt-2 max-w-[752px] w-full mx-auto">
      <div
        className="composer-card rounded-xl border p-2.5"
        style={{ borderColor: 'var(--line)' }}
      >
        {/* Attached Image Thumbnails */}
        {images.length > 0 && (
          <div className="flex flex-wrap gap-2 px-2 pb-2.5">
            {images.map((src, idx) => (
              <div key={idx} className="relative group">
                <img
                  src={src}
                  alt={`Preview ${idx + 1}`}
                  className="h-16 w-16 rounded-lg object-cover border"
                  style={{ borderColor: 'var(--glass-border-strong)' }}
                />
                <button
                  onClick={() => onRemoveImage(idx)}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[var(--surface)] text-[var(--fg-2)] flex items-center justify-center border border-[var(--line)] hover:text-[var(--bad)] transition cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
            {conversationKind === 'local' && engineStatus.phase === 'ready' && !engineStatus.hasVision && (
              <div className="text-[11px] text-[var(--accent)] self-center px-2">
                Note: active model is text-only — switch to a VL/Vision model to analyze images.
              </div>
            )}
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => onChangeInput(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          rows={2}
          placeholder={
            brand === 'Claude'
              ? 'How can I help you today?'
              : conversationKind === 'arena_api'
              ? 'Message Arena API…'
              : conversationKind === 'arena_agent'
              ? 'Message Arena.ai Agent Mode via background browser tab… (Enter to send)'
              : engineStatus.phase === 'ready'
              ? `Message ${activePersonality?.name ?? 'Parley'}… (Enter to send · Ctrl+V to paste screenshots · Drag & drop images)`
              : 'Load or download a local GGUF model to chat 100% offline…'
          }
          className="w-full bg-transparent outline-none resize-none px-2.5 py-1.5 text-sm leading-relaxed max-h-48"
          style={{ color: 'var(--text-primary)' }}
        />

        {/* Bottom Toolbar */}
        <div className="flex items-center justify-between pt-1.5 px-1">
          <div className="flex items-center gap-1.5">
            {/* The Roblox mode toggle sits with the message controls rather
                than in a settings panel: it changes what this chat is for, and
                the moment someone wants it is the moment they are typing. */}
            {roblox && (
              <button
                type="button"
                onClick={roblox.onToggle}
                aria-pressed={roblox.on}
                disabled={roblox.busy}
                title={
                  roblox.on
                    ? "This chat is a Roblox Studio chat. Turn it off to get a normal chat."
                    : "Make this chat a Roblox Studio chat: the model can inspect and script your open place, with approval for every change."
                }
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition cursor-pointer disabled:opacity-50 disabled:cursor-wait ${
                  roblox.on ? '' : 'hover:bg-[var(--sunk)]'
                }`}
                style={{
                  borderColor: roblox.on
                    ? roblox.connected
                      ? 'var(--ok)'
                      : 'var(--warn)'
                    : 'var(--glass-border)',
                  color: roblox.on
                    ? roblox.connected
                      ? 'var(--ok)'
                      : 'var(--warn)'
                    : 'var(--text-secondary)',
                  background: roblox.on ? 'var(--glass-bg)' : 'var(--glass-bg-soft)',
                }}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{roblox.on ? 'Roblox chat' : 'Roblox'}</span>
                {roblox.on && (
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: roblox.connected ? 'var(--ok)' : 'var(--warn)' }}
                    aria-hidden="true"
                  />
                )}
              </button>
            )}

            <button
              onClick={handlePickImages}
              title={
                visionReady
                  ? 'Attach image for local Vision AI (or Ctrl+V / drag-drop)'
                  : 'Attach image (load a Vision model like Qwen3-VL 4B to analyze)'
              }
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition hover:bg-[var(--sunk)] cursor-pointer"
              style={{
                borderColor: 'var(--glass-border)',
                color: visionReady ? 'var(--accent-primary)' : 'var(--text-secondary)',
                background: 'var(--glass-bg-soft)',
              }}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Image</span>
            </button>

            <button
              onClick={onToggleThinking}
              title="Toggle step-by-step <think> reasoning on supported models (Qwen3)"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition cursor-pointer"
              style={{
                borderColor: enableThinking
                  ? 'var(--glass-border-strong)'
                  : 'var(--glass-border)',
                color: enableThinking
                  ? 'var(--accent-secondary)'
                  : 'var(--text-muted)',
                background: enableThinking
                  ? 'var(--accent-soft)'
                  : 'var(--glass-bg-soft)',
              }}
            >
              <Brain className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                Think {enableThinking ? 'On' : 'Off'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Hold to talk. Beside send, because that is where the thought
                finishes, and press-and-hold because a toggle keeps recording
                while the person is thinking. PC only: there is no microphone on
                a phone build and no MediaRecorder in a webview that has not
                asked for one. */}
            {dictationAvailable && (
              <button
                type="button"
                aria-label={dictation === 'recording' ? 'Recording, release to transcribe' : 'Hold to dictate'}
                aria-pressed={dictation === 'recording'}
                title={
                  dictation === 'transcribing'
                    ? 'Transcribing with a speech model…'
                    : dictation === 'recording'
                      ? 'Recording. Release to transcribe.'
                      : 'Hold to dictate. Released, it transcribes with a speech model and puts the words in the box.'
                }
                disabled={dictation === 'transcribing' || isStreaming}
                onPointerDown={(event) => {
                  // Pointer capture, so a release slightly outside the button
                  // still stops the recording instead of leaving it running.
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                  if (dictation === 'idle') onDictationStart();
                }}
                onPointerUp={() => { if (dictation === 'recording') onDictationStop(); }}
                onPointerCancel={() => { if (dictation === 'recording') onDictationStop(); }}
                onKeyDown={(event) => {
                  if ((event.key === ' ' || event.key === 'Enter') && !event.repeat && dictation === 'idle') {
                    event.preventDefault();
                    onDictationStart();
                  }
                }}
                onKeyUp={(event) => {
                  if (event.key === ' ' || event.key === 'Enter') {
                    event.preventDefault();
                    if (dictation === 'recording') onDictationStop();
                  }
                }}
                className={`composer-mic${dictation === 'recording' ? ' is-recording' : ''}`}
                style={{
                  borderColor: dictation === 'recording' ? 'var(--bad)' : 'var(--glass-border)',
                  color: dictation === 'recording' ? 'var(--bad)' : 'var(--text-secondary)',
                  background: dictation === 'recording' ? 'var(--sunk)' : 'var(--glass-bg-soft)',
                }}
              >
                {dictation === 'transcribing'
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : <Mic className="w-3.5 h-3.5" />}
              </button>
            )}
            {isStreaming ? (
              <button
                onClick={onStop}
                aria-label="Stop generating"
                className="composer-send aero-btn-primary"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                onClick={onSend}
                disabled={!canSend}
                aria-label="Send message"
                className="composer-send aero-btn-primary disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
      {brand === 'Claude' ? (
        <p className="composer-hint claude-composer-hint">{blockedHint ?? 'Claude can make mistakes. Please double-check responses.'}</p>
      ) : dictationInterim ? (
        // The recogniser's running text, shown where the hint was. Seeing the
        // words appear is the feedback that proves it is listening; the old
        // button gave none until it was already over.
        <p className="composer-hint" aria-live="polite">{dictationInterim}</p>
      ) : (
        <p className="composer-hint">{blockedHint ?? 'Enter sends, Shift+Enter adds a line.'}</p>
      )}
    </div>
  );
}

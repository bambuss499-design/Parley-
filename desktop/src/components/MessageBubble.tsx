import { useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js/lib/common';
import {
  AlertCircle,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  FolderLock,
  Globe,
  Pencil,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ChatMessage, PersonalityPreset, ToolExecutionRecord } from '../types';

interface MessageBubbleProps {
  message: ChatMessage;
  personality?: PersonalityPreset;
  isStreaming?: boolean;
  isSpeaking?: boolean;
  onSpeak: (text: string) => void;
  onStopSpeak: () => void;
  onRegenerate?: () => void;
  onEditUser?: (message: ChatMessage, newText: string) => void;
}

function CodeCard({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const rawCode = String(children ?? '').replace(/\n$/, '');
  const langMatch = /language-([\w-]+)/.exec(className || '');
  const lang = langMatch ? langMatch[1] : '';

  let highlighted = '';
  try {
    highlighted = lang && hljs.getLanguage(lang)
      ? hljs.highlight(rawCode, { language: lang }).value
      : hljs.highlightAuto(rawCode).value;
  } catch {
    highlighted = rawCode
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  return (
    <div
      className="my-2.5 rounded-xl overflow-hidden border shadow-md"
      style={{
        background: 'var(--code-bg)',
        borderColor: 'var(--glass-border)',
      }}
    >
      <div
        className="flex items-center justify-between px-3 py-1.5 border-b text-[11px]"
        style={{
          borderColor: 'rgba(255,255,255,0.08)',
          background: 'rgba(255,255,255,0.04)',
          color: '#9bb6d8',
        }}
      >
        <span className="font-mono uppercase tracking-wider">
          {lang || 'code'}
        </span>
        <button
          onClick={() => {
            navigator.clipboard.writeText(rawCode).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          }}
          className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-white/10 transition cursor-pointer text-xs"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono m-0!">
        <code
          className="hljs"
          dangerouslySetInnerHTML={{ __html: highlighted }}
        />
      </pre>
    </div>
  );
}

function ToolActivityCard({ record }: { record: ToolExecutionRecord }) {
  const [open, setOpen] = useState(false);
  const isWeb =
    record.toolName === 'web_search' || record.toolName === 'fetch_webpage';

  return (
    <div
      className="rounded-xl border overflow-hidden text-xs"
      style={{
        borderColor: record.ok
          ? 'var(--glass-border)'
          : 'rgba(251, 113, 133, 0.45)',
        background: 'var(--glass-bg-soft)',
      }}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-white/5 transition cursor-pointer text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isWeb ? (
            <Globe className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
          ) : (
            <FolderLock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-secondary)' }} />
          )}
          <span className="font-semibold truncate">{record.summary}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {record.ok ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
          )}
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 opacity-70" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 opacity-70" />
          )}
        </div>
      </button>

      {open && record.outputPreview && (
        <pre
          className="px-3 py-2 border-t font-mono text-[11px] max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed"
          style={{
            borderColor: 'var(--glass-border)',
            color: 'var(--text-secondary)',
          }}
        >
          {record.outputPreview}
        </pre>
      )}
    </div>
  );
}

export function MessageBubble({
  message,
  personality,
  isStreaming = false,
  isSpeaking = false,
  onSpeak,
  onStopSpeak,
  onRegenerate,
  onEditUser,
}: MessageBubbleProps) {
  const [thinkingOpen, setThinkingOpen] = useState(isStreaming);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(message.content);

  const isUser = message.role === 'user';

  if (isUser) {
    return (
      <div className="flex justify-end group">
        <div className="max-w-[78%] space-y-2">
          {message.images.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              {message.images.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`Attachment ${i + 1}`}
                  className="max-h-56 max-w-xs rounded-2xl border object-cover shadow-lg"
                  style={{ borderColor: 'var(--glass-border-strong)' }}
                />
              ))}
            </div>
          )}

          {editing ? (
            <div
              className="rounded-2xl p-3 border aero-glass-elevated space-y-2 min-w-[320px]"
              style={{ borderColor: 'var(--glass-border-strong)' }}
            >
              <textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                rows={3}
                className="w-full bg-transparent outline-none text-sm resize-y"
                style={{ color: 'var(--text-primary)' }}
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => {
                    setEditText(message.content);
                    setEditing(false);
                  }}
                  className="px-3 py-1 rounded-lg text-xs hover:bg-white/10 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setEditing(false);
                    if (editText.trim() && onEditUser) {
                      onEditUser(message, editText.trim());
                    }
                  }}
                  className="px-3 py-1 rounded-lg text-xs aero-btn-primary cursor-pointer"
                >
                  Save & Resend
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-end justify-end gap-2">
              <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition mb-1">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(message.content).catch(() => {});
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  title="Copy prompt"
                  className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                {onEditUser && (
                  <button
                    onClick={() => {
                      setEditText(message.content);
                      setEditing(true);
                    }}
                    title="Edit & Resend"
                    className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div
                className="rounded-2xl rounded-br-md px-4 py-2.5 border text-sm leading-relaxed whitespace-pre-wrap aero-gloss shadow-md"
                style={{
                  background: 'var(--user-bubble)',
                  borderColor: 'var(--glass-border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                {message.content}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Assistant Bubble
  const hasThinking = message.thinking.trim().length > 0;
  const accent = personality?.accentHex ?? '#00D4FF';

  return (
    <div className="flex items-start gap-3 group">
      <div
        className="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-base border shadow-sm aero-gloss mt-0.5"
        style={{
          borderColor: `${accent}55`,
          background: `${accent}20`,
        }}
        title={personality?.name ?? 'Luai'}
      >
        {personality?.emoji ?? '💠'}
      </div>

      <div className="min-w-0 flex-1 max-w-[88%] space-y-2">
        {/* Header Row */}
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            {personality?.name ?? 'Luai'}
          </span>
          {isStreaming && (
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-medium animate-pulse"
              style={{
                background: `${accent}25`,
                color: 'var(--accent-primary)',
              }}
            >
              Streaming locally…
            </span>
          )}
          {!isStreaming && message.tokensPerSec !== null && (
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-medium border"
              style={{
                borderColor: 'var(--glass-border)',
                background: 'var(--glass-bg-soft)',
                color: 'var(--text-secondary)',
              }}
            >
              {message.tokensPerSec.toFixed(1)} tok/s
              {message.tokenCount ? ` · ${message.tokenCount} tok` : ''}
            </span>
          )}
        </div>

        {/* Collapsible Tool Execution Badges (Single-Folder & Web Access) */}
        {message.toolEvents && message.toolEvents.length > 0 && (
          <div className="space-y-1.5">
            {message.toolEvents.map((ev) => (
              <ToolActivityCard key={ev.id} record={ev} />
            ))}
          </div>
        )}

        {/* Collapsible Thinking Card */}
        {hasThinking && (
          <div
            className="rounded-xl border overflow-hidden"
            style={{
              borderColor: 'var(--glass-border)',
              background: 'var(--glass-bg-soft)',
            }}
          >
            <button
              onClick={() => setThinkingOpen((o) => !o)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-xs font-medium cursor-pointer hover:bg-white/5 transition"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span className="flex items-center gap-1.5">
                <Brain className="w-3.5 h-3.5" style={{ color: accent }} />
                <span>
                  {isStreaming && !message.content
                    ? 'Thinking deeply…'
                    : 'Reasoning trace'}
                </span>
              </span>
              {thinkingOpen ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            {thinkingOpen && (
              <div
                className="px-3.5 py-2.5 border-t text-xs leading-relaxed whitespace-pre-wrap font-mono opacity-85 max-h-64 overflow-y-auto"
                style={{
                  borderColor: 'var(--glass-border)',
                  color: 'var(--text-secondary)',
                }}
              >
                {message.thinking}
              </div>
            )}
          </div>
        )}

        {/* Main Markdown Response Card */}
        <div
          className="rounded-2xl rounded-tl-md px-4 py-3 border aero-glass aero-gloss"
          style={{ borderColor: 'var(--glass-border)' }}
        >
          {message.content ? (
            <div className="luai-prose">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  code({ className, children, ...props }) {
                    const isBlock =
                      Boolean(className) || String(children).includes('\n');
                    if (isBlock) {
                      return <CodeCard className={className}>{children}</CodeCard>;
                    }
                    return (
                      <code className={className} {...props}>
                        {children}
                      </code>
                    );
                  },
                }}
              >
                {message.content}
              </ReactMarkdown>
            </div>
          ) : isStreaming ? (
            <div className="flex items-center gap-1.5 py-1">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce [animation-delay:-0.2s]" />
              <span className="w-2 h-2 rounded-full bg-teal-400 animate-bounce [animation-delay:-0.1s]" />
              <span className="w-2 h-2 rounded-full bg-sky-400 animate-bounce" />
            </div>
          ) : null}
        </div>

        {/* Message Actions */}
        {!isStreaming && message.content && (
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition pt-0.5">
            <button
              onClick={() => {
                navigator.clipboard.writeText(message.content).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] hover:bg-white/10 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <button
              onClick={() =>
                isSpeaking ? onStopSpeak() : onSpeak(message.content)
              }
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] hover:bg-white/10 cursor-pointer"
              style={{
                color: isSpeaking ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              {isSpeaking ? (
                <>
                  <VolumeX className="w-3 h-3" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3 h-3" />
                  <span>Read aloud</span>
                </>
              )}
            </button>

            {onRegenerate && (
              <button
                onClick={onRegenerate}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] hover:bg-white/10 cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <RotateCcw className="w-3 h-3" />
                <span>Regenerate</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

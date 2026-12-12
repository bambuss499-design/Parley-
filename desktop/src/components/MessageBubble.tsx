import { ModelBadge } from './ModelBadge';
import { ParleyMark } from './ParleyMark';
import { isValidElement, memo, useState, type ReactNode } from 'react';
import { stripCommandBlocks, stripToolRequestBlocks } from '../chatDisplay';
import { formatTokens } from '../spend';
import { formatUsd } from '../modelPricing';
import type { MessageSpend } from '../spend';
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
  Wrench,
} from 'lucide-react';
import type { ChatMessage, ToolExecutionRecord } from '../types';

interface MessageBubbleProps {
  message: ChatMessage;
  isStreaming?: boolean;
  isSpeaking?: boolean;
  onSpeak?: (text: string) => void;
  assistantLabel?: string;
  onStopSpeak?: () => void;
  onRegenerate?: () => void;
  onEditUser?: (message: ChatMessage, newText: string) => void;
  onShowActivity?: () => void;
  usage?: MessageSpend;
}


const expandedCards = new Map<string, boolean>();

function CodeCard({
  className,
  children,
  persistKey,
}: {
  className?: string;
  children?: ReactNode;
  persistKey?: string;
}) {
  const [copied, setCopied] = useState(false);
  const rawCode = String(children ?? '').replace(/\n$/, '');
  const langMatch = /language-([\w-]+)/.exec(className || '');
  const lang = langMatch ? langMatch[1] : '';
  const isDocument = /<!doctype html|<html[\s>]/i.test(rawCode);
  const lineCount = rawCode.split('\n').length;
  // A generated website is written to the workspace. Keep its source out of
  // the way instead of flooding the answer with hundreds of lines.
  const collapsible = isDocument || rawCode.length > 3000 || lineCount > 40;
  const key = persistKey ?? `${lang}:${lineCount}:${rawCode.slice(0, 40)}`;
  const [expanded, setExpanded] = useState(() => expandedCards.get(key) ?? !collapsible);
  const toggleExpanded = () => {
    setExpanded(value => {
      const next = !value;
      expandedCards.set(key, next);
      return next;
    });
  };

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
      className="my-2.5 rounded-lg overflow-hidden border"
      style={{
        background: 'var(--code-bg)',
        borderColor: 'var(--glass-border)',
      }}
    >
      <div
        className="flex items-center justify-between px-3 py-1.5 border-b text-[11px]"
        style={{
          borderColor: 'var(--line)',
          background: 'var(--sunk)',
          color: 'var(--fg-2)',
        }}
      >
        <span className="font-mono flex items-center gap-2 min-w-0">
          <span>{lang || (isDocument ? 'website' : 'code')}</span>
          {collapsible && <span className="opacity-70 truncate">{lineCount} lines{isDocument ? ' · saved in your folder' : ''}</span>}
        </span>
        <span className="flex items-center gap-1">
        {collapsible && <button aria-expanded={expanded} onClick={toggleExpanded} className="px-2 py-0.5 rounded-md hover:bg-[var(--sunk)] transition cursor-pointer text-xs">{expanded ? 'Hide' : 'Show code'}</button>}
        <button
          onClick={() => {
            navigator.clipboard.writeText(rawCode).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          }}
          className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-[var(--sunk)] transition cursor-pointer text-xs"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-[var(--ok)]" />
              <span className="text-[var(--ok)]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </>
          )}
        </button>
        </span>
      </div>
      {expanded ? <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono m-0!">
        <code
          className="hljs"
          dangerouslySetInnerHTML={{ __html: highlighted }}
        />
      </pre> : <p className="px-3 py-2 text-[11px]" style={{ color: 'var(--fg-2)' }}>{isDocument ? 'The complete website source is in the connected workspace folder. Expand only if you need to inspect it.' : 'Large code block collapsed to keep the answer readable.'}</p>}
    </div>
  );
}

function ToolActivityCard({ record }: { record: ToolExecutionRecord }) {
  const [open, setOpen] = useState(false);
  const isWeb =
    record.toolName === 'web_search' || record.toolName === 'fetch_webpage';

  return (
    <div
      className="rounded-lg border overflow-hidden text-xs"
      style={{
        borderColor: record.ok
          ? 'var(--glass-border)'
          : 'var(--bad)',
        background: 'var(--glass-bg-soft)',
      }}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-transparent transition cursor-pointer text-left"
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
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--ok)]" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 text-[var(--bad)]" />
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

function MessageBubbleImpl({
  message,
  isStreaming = false,
  isSpeaking = false,
  onSpeak,
  onStopSpeak,
  assistantLabel = 'Parley',
  onRegenerate,
  onEditUser,
  onShowActivity,
  usage,
}: MessageBubbleProps) {
  const [thinkingOpen, setThinkingOpen] = useState(isStreaming);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(message.content);

  const isUser = message.role === 'user';
  const isTool = message.role === 'tool';
  // A Studio tool request is in the stored reply so the history can show the
  // model what it asked for, but it is already visible in the approval card and
  // is not an answer, so it is removed from what is rendered.
  const displayContent = isUser
    ? message.content
    : stripToolRequestBlocks(stripCommandBlocks(message.content));

  // A tool result is neither a question nor an answer. It is the thing that came
  // back, and it is folded away: a search of a game tree or a directory listing
  // is hundreds of lines, and putting it in the transcript as speech was the
  // reason an approved call made the chat look broken.
  if (isTool) {
    const body = message.content.replace(/^\[Tool result\]\s*/, '');
    const lines = body.split('\n').length;
    return (
      <div className="message-row message-row-tool flex items-start gap-3">
        <div className="message-avatar message-avatar-tool" aria-hidden="true">
          <Wrench size={14} />
        </div>
        <div className="min-w-0 flex-1">
          <details className="tool-result">
            <summary>
              <strong>Tool result</strong>
              <span className="tool-result-meta">
                {lines === 1 ? '1 line' : `${lines} lines`} · sent back to the model
              </span>
            </summary>
            <pre className="tool-result-body">{body}</pre>
          </details>
        </div>
      </div>
    );
  }

  if (isUser) {
    return (
      <div className="message-row flex items-start gap-3 group">
        <div className="message-avatar" aria-hidden="true">Y</div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="message-heading"><strong>You</strong><time dateTime={new Date(message.createdAt).toISOString()}>{new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></div>
          {message.images.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {message.images.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`Attachment ${i + 1}`}
                  className="max-h-56 max-w-xs rounded-lg border object-cover"
                  style={{ borderColor: 'var(--glass-border-strong)' }}
                />
              ))}
            </div>
          )}

          {editing ? (
            <div
              className="rounded-xl p-3 border aero-glass-elevated space-y-2 min-w-[320px]"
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
                  className="px-3 py-1 rounded-lg text-xs hover:bg-[var(--sunk)] cursor-pointer"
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
            <div className="flex flex-col items-start gap-2">
              <div className="flex items-center gap-1 mb-1">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(displayContent).catch(() => {});
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  title="Copy prompt"
                  className="p-1.5 rounded-lg hover:bg-[var(--sunk)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[var(--ok)]" />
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
                    className="p-1.5 rounded-lg hover:bg-[var(--sunk)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div
                className="message-text user-message-text whitespace-pre-wrap"
                style={{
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
  const accent = 'var(--accent-primary)';

  return (
    <div className="message-row flex items-start gap-3 group">
      <ParleyMark size={26} className="message-avatar-mark" />

      <div className="min-w-0 flex-1 space-y-2">
        {/* Header Row */}
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            {assistantLabel}
          </span>
          {message.modelId && <ModelBadge id={message.modelId} />}
          {message.routingReason && <span className="route-pill" title={message.routingReason}>Routed</span>}
          <time style={{ color: 'var(--text-secondary)' }} dateTime={new Date(message.createdAt).toISOString()}>{new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
          {isStreaming && (
            <span
              className="px-1.5 py-0.5 rounded-sm text-[10px] font-medium"
              style={{
                background: 'var(--accent-soft)',
                color: 'var(--accent-primary)',
              }}
            >
              Generating
            </span>
          )}
        </div>

        {/* Collapsible Tool Execution Badges (Single-Folder & Web Access) */}
        {message.toolEvents && message.toolEvents.length > 0 && (
          <details className="work-disclosure">
            <summary>{message.workDurationMs != null ? `Worked for ${Math.max(1, Math.round(message.workDurationMs / 1000))}s` : `Worked on ${message.toolEvents.length} ${message.toolEvents.length === 1 ? 'action' : 'actions'}`}</summary>
            <div className="space-y-1.5 mt-2">
              {message.toolEvents.map((ev) => (
                <ToolActivityCard key={ev.id} record={ev} />
              ))}
            </div>
          </details>
        )}

        {/* Collapsible Thinking Card */}
        {hasThinking && (
          <div
            className="rounded-lg border overflow-hidden"
            style={{
              borderColor: 'var(--glass-border)',
              background: 'var(--glass-bg-soft)',
            }}
          >
            <button
              onClick={() => setThinkingOpen((o) => !o)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-xs font-medium cursor-pointer hover:bg-transparent transition"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span className="flex items-center gap-1.5">
                <Brain className="w-3.5 h-3.5" style={{ color: accent }} />
                <span>
                  {isStreaming && !displayContent
                    ? 'Thinking deeply…'
                    : 'Reasoning'}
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
          className="message-text assistant-response"
        >
          {displayContent ? (
            <div className="parley-prose">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  a({ href, children }) {
                    if (!href || !/^https?:\/\//i.test(href)) return <span>{children}</span>;
                    return <a className="citation-chip" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
                  },
                  pre({ children }) {
                    // Markdown renders fenced blocks as pre > code. Render the
                    // card at the pre level rather than nesting a div inside pre.
                    if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
                      const codeText = String(children.props.children ?? '');
                      const codeKey = `${message.id}:${codeText.slice(0, 48)}`;
                      return <CodeCard className={children.props.className} persistKey={codeKey}>{children.props.children}</CodeCard>;
                    }
                    return <pre>{children}</pre>;
                  },
                  code({ className, children, ...props }) {
                    return <code className={className} {...props}>{children}</code>;
                  },
                  table({ children }) {
                    return <div className="response-table-wrap"><table>{children}</table></div>;
                  },
                }}
              >
                {displayContent}
              </ReactMarkdown>
            </div>
          ) : isStreaming ? (
            <span role="status" style={{ color: 'var(--fg-2)' }}>Generating…</span>
          ) : null}
        </div>

        {/* The reading line: what this answer cost, in one monospaced sentence. */}
        {!isStreaming && displayContent && (usage || message.tokensPerSec !== null) && (
          <p className="reading-line">
            {typeof message.tokenCount === 'number' && message.tokenCount > 0 && (
              <span>{formatTokens(message.tokenCount)} tok</span>
            )}
            {message.tokensPerSec !== null && (
              <span>{message.tokensPerSec.toFixed(1)} tok/s</span>
            )}
            {usage?.costUsd != null && <span>{formatUsd(usage.costUsd)}</span>}
            {usage && usage.costUsd === null && <span>no list price</span>}
            {message.workDurationMs != null && (
              <span>{Math.max(1, Math.round(message.workDurationMs / 1000))}s</span>
            )}
          </p>
        )}

        {/* Message Actions */}
        {!isStreaming && displayContent && (
          <div className="flex items-center gap-1 pt-0.5">
            <button
              onClick={() => {
                navigator.clipboard.writeText(displayContent).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] hover:bg-[var(--sunk)] cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3" style={{ color: 'var(--ok)' }} />
                  <span style={{ color: 'var(--ok)' }}>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </>
              )}
            </button>

            {onSpeak && <button
              onClick={() =>
                isSpeaking ? onStopSpeak?.() : onSpeak(displayContent)
              }
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] hover:bg-[var(--sunk)] cursor-pointer"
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
            </button>}

            {onShowActivity && (message.toolEvents?.length ?? 0) > 0 && (
              <button onClick={onShowActivity} className="px-2 py-1 rounded-lg text-[11px]" style={{ color: 'var(--text-secondary)' }}>View activity</button>
            )}
            {onRegenerate && (
              <button
                onClick={onRegenerate}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] hover:bg-[var(--sunk)] cursor-pointer"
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

/**
 * Chat messages are expensive to re-render: every one parses Markdown and
 * highlights code. Typing in the composer must not re-parse the whole
 * transcript on each keystroke, so identical messages are skipped.
 */
function sameMessage(a: ChatMessage, b: ChatMessage): boolean {
  return a.id === b.id
    && a.content === b.content
    && a.thinking === b.thinking
    && a.modelId === b.modelId
    && a.tokenCount === b.tokenCount
    && a.tokensPerSec === b.tokensPerSec
    && a.images.length === b.images.length
    && (a.toolEvents?.length ?? 0) === (b.toolEvents?.length ?? 0);
}

export const MessageBubble = memo(MessageBubbleImpl, (prev, next) =>
  prev.isStreaming === next.isStreaming
  && prev.isSpeaking === next.isSpeaking
  && prev.assistantLabel === next.assistantLabel
  && prev.usage?.totalTokens === next.usage?.totalTokens
  && prev.usage?.costUsd === next.usage?.costUsd
  && prev.usage?.approximate === next.usage?.approximate
  && Boolean(prev.onRegenerate) === Boolean(next.onRegenerate)
  && sameMessage(prev.message, next.message)
);

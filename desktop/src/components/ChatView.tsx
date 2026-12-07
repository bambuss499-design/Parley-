import { ProviderModelPicker } from './ProviderModelPicker';
import { mechanicalKeysEnabled, playMechanicalKey, setMechanicalKeys, subscribeMechanicalKeys } from '../mechanicalKeys';
import { getDefaultChatKind } from '../chatDefaults';
import { DevTeamPanel } from './DevTeamPanel';
import { useEffect, useMemo, useRef, useState } from 'react';
import { save } from '@tauri-apps/plugin-dialog';
import {
  ArrowDown,
  Brain,
  Code2,
  Cpu,
  Download,
  Eye,
  FlaskConical,
  FolderLock,
  FolderOpen,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Terminal,
  Loader2,
  Sparkles,
  Zap,
  PanelRight,
  X,
} from 'lucide-react';
import {
  formatBytes,
  api as desktopApi,
} from '../api';
import type {
  AppSettings,
  BridgeStatus,
  ChatMessage,
  Conversation,
  EngineStatus,
  HardwareProfile,
  LocalModelEntry,
  NavTab,
  PersonalityPreset,
} from '../types';
import { Composer } from './Composer';
import { MessageBubble } from './MessageBubble';
import { WorkspacePanel } from './WorkspacePanel';
import { CiTerminal } from './CiTerminal';
import { formatCooldown } from '../chatBudget';
import { chatSpend, formatSpend } from '../spend';

interface ChatViewProps {
  arenaModel: string;
  cloudProvider: string;
  onSelectArenaModel: (model: string) => void;
  onSelectCloudProvider: (provider: string) => void;
  devTeamBusy: boolean;
  acquireDevTeam: () => boolean;
  releaseDevTeam: () => void;
  autoRunning: boolean;
  autoStatus: string;
  onStopAutopilot: () => void;
  conversation: Conversation | null;
  messages: ChatMessage[];
  streamingMsgId: string | null;
  personalities: PersonalityPreset[];
  activePersonality: PersonalityPreset | undefined;
  onChangePersonality: (id: string) => void;
  localModels: LocalModelEntry[];
  engineStatus: EngineStatus;
  hardware: HardwareProfile | null;
  settings: AppSettings | null;
  bridgeStatus: BridgeStatus;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onLoadModel: (model: LocalModelEntry) => void;
  onUnloadModel: () => void;
  input: string;
  onChangeInput: (val: string) => void;
  composerImages: string[];
  onAddImages: (imgs: string[]) => void;
  onRemoveImage: (idx: number) => void;
  onSend: (overrideText?: string) => void;
  cooldownMs?: number;
  onDisableCooldown?: () => void;
  onStop: () => void;
  listening: boolean;
  onToggleVoiceMic: () => void;
  enableThinking: boolean;
  onToggleThinking: () => void;
  speakingMsgId: string | null;
  onSpeakMessage: (id: string, text: string) => void;
  onStopSpeak: () => void;
  onRegenerate: (assistantMsg: ChatMessage) => void;
  onEditUser: (userMsg: ChatMessage, newText: string) => void;
  onNavigate: (tab: NavTab) => void;
  onToast: (tone: 'info' | 'success' | 'error', msg: string) => void;
}

const STARTER_PROMPTS = [
  {
    icon: Code2,
    title: 'Debug & Architect Code',
    prompt:
      'Review this algorithm step by step, find subtle edge-case bugs, and write a clean optimized version with complexity notes.',
  },
  {
    icon: Eye,
    title: 'Analyze Screenshot or UI',
    prompt:
      'Paste any screenshot with Ctrl+V or drop an image here — ask me to read text, debug errors, or explain diagrams offline.',
  },
  {
    icon: Brain,
    title: 'Deep First-Principles Reasoning',
    prompt:
      'Think through the architectural tradeoffs between local Vulkan partial offloading vs DDR4 system RAM execution for 4B-12B GGUFs.',
  },
  {
    icon: Sparkles,
    title: 'Creative & Unrestricted Brainstorm',
    prompt:
      'Help me brainstorm a vivid sci-fi short story concept with morally gray characters, sharp dialogue, and an unforgettable twist.',
  },
];

export function ChatView({
  arenaModel,
  cloudProvider,
  onSelectArenaModel,
  onSelectCloudProvider,
  devTeamBusy,
  acquireDevTeam,
  releaseDevTeam,
  autoRunning,
  autoStatus,
  onStopAutopilot,
  conversation,
  messages,
  streamingMsgId,
  personalities,
  activePersonality,
  onChangePersonality,
  localModels,
  engineStatus,
  settings,
  bridgeStatus,
  onUpdateSettings,
  onLoadModel,
  onUnloadModel,
  input,
  onChangeInput,
  composerImages,
  onAddImages,
  onRemoveImage,
  onSend,
  cooldownMs = 0,
  onDisableCooldown,
  onStop,
  listening,
  onToggleVoiceMic,
  enableThinking,
  onToggleThinking,
  speakingMsgId,
  onSpeakMessage,
  onStopSpeak,
  onRegenerate,
  onEditUser,
  onNavigate,
  onToast,
}: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const lastMessageCount = useRef(0);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [keysOn, setKeysOn] = useState(mechanicalKeysEnabled);
  useEffect(() => subscribeMechanicalKeys(() => setKeysOn(mechanicalKeysEnabled())), []);
  useEffect(() => { if (keysOn) playMechanicalKey('type'); }, [input, keysOn]);
  const lastGeneratedRef = useRef(0);
  useEffect(() => {
    if (!keysOn || !streamingMsgId) return;
    const length = messages.find(message => message.id === streamingMsgId)?.content.length ?? 0;
    if (length > lastGeneratedRef.current) playMechanicalKey('ai');
    lastGeneratedRef.current = length;
  }, [messages, streamingMsgId, keysOn]);
  const [teamOpen, setTeamOpen] = useState(false);
  useEffect(() => { setTeamOpen(false); }, [conversation?.id]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [ciOpen, setCiOpen] = useState(false);
  const [activityMessageId, setActivityMessageId] = useState<string | null>(null);
  const activityMessage = messages.find((message) => message.id === activityMessageId) ?? [...messages].reverse().find((message) => message.role === 'assistant');
  useEffect(() => { setActivityMessageId(null); }, [conversation?.id]);
  const chatKind = conversation?.kind ?? getDefaultChatKind();
  const isArenaChat = chatKind === 'arena_agent';
  const isArenaApi = chatKind === 'arena_api';
  const spend = useMemo(
    () => chatSpend(messages, arenaModel, messages.map(message => message.id)),
    [messages, arenaModel],
  );

  const scrollToBottom = (smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottom.current = true;
    setShowScrollBottom(false);
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // A new user message always brings the conversation back to the bottom.
    // Streaming tokens only follow if the reader has not scrolled away, so an
    // expanded code block far above is never yanked out of view.
    const grew = messages.length > lastMessageCount.current;
    const newest = messages[messages.length - 1];
    if (grew && newest?.role === 'user') stickToBottom.current = true;
    lastMessageCount.current = messages.length;
    if (!stickToBottom.current) return;
    scrollToBottom(false);
  }, [messages, streamingMsgId]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottom.current = dist < 120;
    setShowScrollBottom(dist > 200);
  };

  const handleExportMarkdown = async () => {
    if (messages.length === 0) return;
    try {
      const md = [
        `# ${conversation?.title ?? 'Parley Conversation'}`,
        `_Personality: ${activePersonality?.name ?? 'Parley'} · Exported offline from Parley Desktop_\n`,
        ...messages.map((m) => {
          const who = m.role === 'user' ? '## You' : `## ${activePersonality?.name ?? 'Parley'}`;
          const think = m.thinking
            ? `\n<details><summary>Reasoning trace</summary>\n\n${m.thinking}\n\n</details>\n`
            : '';
          return `${who}\n${think}\n${m.content}\n`;
        }),
      ].join('\n---\n\n');

      const dest = await save({
        title: 'Export Conversation as Markdown',
        defaultPath: `${(conversation?.title ?? 'parley-chat').replace(/[^a-z0-9_-]+/gi, '_')}.md`,
        filters: [{ name: 'Markdown', extensions: ['md'] }],
      });
      if (dest) {
        await desktopApi.exportMarkdownFile(dest, md);
        onToast('success', `Saved chat export to ${dest}`);
      }
    } catch {
      onToast('error', 'Failed exporting conversation');
    }
  };

  return (
    <div className="relative flex-1 flex min-w-0 h-full overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0 h-full relative" style={{ background: 'var(--surface)' }}>
        <div className="chat-title-bar"><h1>{conversation?.title ?? 'New chat'}</h1>{spend.totalTokens > 0 && <span className="chat-spend" title={spend.anyEstimate ? 'Estimated from message length; provider usage may differ.' : 'Token usage reported by the model.'}>{formatSpend(spend.totalTokens, spend.totalUsd, spend.priced, spend.anyEstimate)}</span>}<button onClick={() => { setMechanicalKeys(!keysOn); playMechanicalKey('type'); }} aria-pressed={keysOn} title="Mechanical key sounds while typing and generating" className="activity-toggle">⌨ Keys {keysOn ? 'on' : 'off'}</button>{conversation && <button onClick={() => { setTeamOpen(open => !open); setActivityOpen(false); setDrawerOpen(false); }} disabled={devTeamBusy} aria-expanded={teamOpen} className="activity-toggle">Dev Team</button>}<button onClick={() => { setCiOpen(true); setActivityOpen(false); setDrawerOpen(false); setTeamOpen(false); }} className="activity-toggle" title="Run local build and test commands"><Terminal size={16} /> CI</button><button onClick={() => { setActivityOpen((open) => !open); setDrawerOpen(false); if (!devTeamBusy) setTeamOpen(false); }} disabled={devTeamBusy} aria-expanded={activityOpen} className="activity-toggle"><PanelRight size={16} /> Sources and activity</button></div>
        {autoRunning && <div role="status" className="px-4 py-2 border-b flex items-center justify-between text-sm" style={{ borderColor: 'var(--line)', color: 'var(--fg-2)' }}><span>Read-only autopilot: {autoStatus}</span><button className="rounded-lg border px-3 py-1" onClick={onStopAutopilot}>Stop</button></div>}
        {/* Top Chat Toolbar */}
        <div
          className="px-4 py-2.5 border-b flex items-center justify-between gap-3 flex-wrap shrink-0"
          style={{
            borderColor: 'var(--glass-border)',
            background: 'var(--glass-bg-soft)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            {isArenaApi ? (
              <ProviderModelPicker provider={cloudProvider} model={arenaModel} onSelectProvider={onSelectCloudProvider} onSelectModel={onSelectArenaModel} onOpenKeys={() => onNavigate('settings')} contextChars={messages.reduce((total, message) => total + message.content.length, 0) + input.length + 6000} maxOutputTokens={settings?.maxTokens ?? 4096} />
            ) : isArenaChat ? (
              <button
                onClick={() => onNavigate('experimental')}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs border cursor-pointer"
                style={{
                  borderColor: bridgeStatus.agentModeReady
                    ? 'var(--ok)'
                    : 'var(--line)',
                  background: 'var(--glass-bg)',
                  color: bridgeStatus.agentModeReady ? 'var(--ok)' : 'var(--fg-2)',
                }}
              >
                <Zap className="w-3.5 h-3.5" />
                <span className="font-semibold">
                  Experimental · Arena Agent Mode (
                  {bridgeStatus.agentModeReady
                    ? 'Background Tab Ready'
                    : bridgeStatus.extensionConnected
                    ? 'Switch Tab to Agent Mode'
                    : 'Extension Setup Needed'}
                  )
                </span>
              </button>
            ) : (
              <>
                {/* Quick Local Model Switcher */}
                <div
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs"
                  style={{
                    borderColor: 'var(--glass-border)',
                    background: 'var(--glass-bg)',
                  }}
                >
                  <Cpu className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                  <select
                    value={engineStatus.modelPath ?? ''}
                    disabled={engineStatus.phase === 'loading'}
                    onChange={(e) => {
                      const chosen = localModels.find((m) => m.modelPath === e.target.value);
                      if (chosen) {
                        onLoadModel(chosen);
                      } else if (e.target.value === '__unload__') {
                        onUnloadModel();
                      }
                    }}
                    className="bg-transparent outline-none text-xs font-medium cursor-pointer max-w-[210px] truncate"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <option value="" className="bg-slate-900 text-slate-200">
                      {localModels.length === 0
                        ? 'No local models installed…'
                        : 'Select installed model…'}
                    </option>
                    {localModels.map((m) => (
                      <option
                        key={m.modelPath}
                        value={m.modelPath}
                        className="bg-slate-900 text-slate-100"
                      >
                        {m.name} ({formatBytes(m.sizeBytes)}){m.hasVision ? ' · Vision' : ''}
                      </option>
                    ))}
                    {engineStatus.phase === 'ready' && (
                      <option value="__unload__" className="bg-slate-900 text-rose-300">
                        Eject model from VRAM/RAM
                      </option>
                    )}
                  </select>

                  {!isArenaApi && !isArenaChat && engineStatus.phase === 'loading' && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  )}
                </div>

                {/* Personality Quick Selector */}
                <div
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs"
                  style={{
                    borderColor: 'var(--glass-border)',
                    background: 'var(--glass-bg)',
                  }}
                >
                  <select
                    aria-label="Personality"
                    value={activePersonality?.id ?? 'unrestricted'}
                    onChange={(e) => onChangePersonality(e.target.value)}
                    className="bg-transparent outline-none text-xs font-medium cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {personalities.map((p) => (
                      <option
                        key={p.id}
                        value={p.id}
                        className="bg-slate-900 text-slate-100"
                      >
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {!isArenaChat && !isArenaApi && engineStatus.phase === 'ready' && engineStatus.hasVision && (
              <span
                className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium border"
                style={{
                  borderColor: 'var(--glass-border)',
                  color: 'var(--accent-secondary)',
                  background: 'var(--glass-bg-soft)',
                }}
              >
                <ImageIcon className="w-3 h-3" />
                Vision Active
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {!isArenaChat && !isArenaApi && settings && (
              <>
                <button
                  onClick={() =>
                    void onUpdateSettings({
                      ...settings,
                      internetEnabled: !settings.internetEnabled,
                    })
                  }
                  title="Toggle live Internet Search & Webpage Fetch tools for local AI"
                  className="px-2.5 py-1.5 rounded-xl text-xs border transition hover:bg-white/10 cursor-pointer flex items-center gap-1.5"
                  style={{
                    borderColor: settings.internetEnabled
                      ? 'var(--glass-border-strong)'
                      : 'var(--glass-border)',
                    color: settings.internetEnabled
                      ? 'var(--accent-primary)'
                      : 'var(--text-muted)',
                    background: settings.internetEnabled
                      ? 'var(--accent-soft)'
                      : 'var(--glass-bg)',
                  }}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{settings.internetEnabled ? 'Internet On' : 'Offline'}</span>
                </button>

                <button
                  onClick={() => setDrawerOpen((d) => !d)}
                  title={
                    settings.workspaceDir
                      ? `Scoped Folder Access: ${settings.workspaceDir}`
                      : 'Grant single-folder access to PC files'
                  }
                  className="px-2.5 py-1.5 rounded-xl text-xs border transition hover:bg-white/10 cursor-pointer flex items-center gap-1.5"
                  style={{
                    borderColor: settings.workspaceDir
                      ? 'var(--glass-border-strong)'
                      : 'var(--glass-border)',
                    color: settings.workspaceDir
                      ? 'var(--accent-secondary)'
                      : 'var(--text-secondary)',
                    background: drawerOpen
                      ? 'var(--accent-soft)'
                      : 'var(--glass-bg)',
                  }}
                >
                  <FolderLock className="w-3.5 h-3.5" />
                  <span className="max-w-[120px] truncate">
                    {settings.workspaceDir
                      ? settings.workspaceDir.split(/[/\\]/).filter(Boolean).pop() || 'Folder'
                      : 'Grant 1 Folder'}
                  </span>
                </button>
              </>
            )}

            {messages.length > 0 && (
              <button
                onClick={handleExportMarkdown}
                className="px-2.5 py-1.5 rounded-xl text-xs border transition hover:bg-white/10 cursor-pointer"
                style={{
                  borderColor: 'var(--glass-border)',
                  color: 'var(--text-secondary)',
                  background: 'var(--glass-bg)',
                }}
              >
                Export .md
              </button>
            )}
            <button
              onClick={() => onNavigate(isArenaApi ? 'settings' : isArenaChat ? 'experimental' : 'models')}
              className="px-2.5 py-1.5 rounded-xl text-xs border transition hover:bg-white/10 cursor-pointer flex items-center gap-1.5"
              style={{
                borderColor: 'var(--glass-border)',
                color: 'var(--accent-primary)',
                background: 'var(--glass-bg)',
              }}
            >
              {isArenaApi ? <span>API settings</span> : isArenaChat ? (
                <>
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>Extension Setup</span>
                </>
              ) : (
                <>
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Models</span>
                </>
              )}
            </button>
          </div>
        </div>

      {/* Engine Loading / Error Status Banner */}
      {!isArenaApi && !isArenaChat && engineStatus.phase === 'loading' && (
        <div
          className="mx-4 mt-3 px-4 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-xs aero-glass"
          style={{ borderColor: 'var(--glass-border-strong)' }}
        >
          <div className="flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--accent-primary)' }} />
            <div>
              <div className="font-semibold">{engineStatus.message}</div>
              <div className="text-[11px] opacity-75">{engineStatus.strategyLabel}</div>
            </div>
          </div>
        </div>
      )}

      {!isArenaApi && !isArenaChat && engineStatus.phase === 'error' && (
        <div className="mx-4 mt-3 px-4 py-2.5 rounded-xl border border-rose-500/40 bg-rose-500/15 text-xs text-rose-200 flex items-center justify-between gap-3">
          <div className="truncate">{engineStatus.message}</div>
          <button
            onClick={() => onNavigate('settings')}
            className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 shrink-0 cursor-pointer"
          >
            Tune / View Logs
          </button>
        </div>
      )}

      {/* Message Feed or Welcome Stage */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-5"
      >
        {messages.length === 0 ? (
          <div className="max-w-3xl mx-auto h-full flex flex-col justify-center py-6 space-y-6">
            {/* Hero Welcome Card */}
            <div
              className="rounded-3xl p-6 border aero-glass-elevated aero-gloss text-center space-y-3"
              style={{ borderColor: 'var(--glass-border-strong)' }}
            >
              <svg className="w-11 h-11 mx-auto" viewBox="0 0 22 22" aria-hidden="true"><rect width="22" height="22" rx="6" fill="var(--accent)"/><path d="M7 6h5.2a3.7 3.7 0 010 7.4H10.2V17L7 14.2V6z" fill="var(--on-accent)"/></svg>
              <div className="space-y-1">
                <h1 className="text-2xl font-bold tracking-tight">
                  Start a conversation
                </h1>
                <p className="text-sm max-w-xl mx-auto" style={{ color: 'var(--text-secondary)' }}>
                  {isArenaApi ? 'Your messages are sent to Arena.' : isArenaChat ? 'Messages are sent through your Arena browser tab.' : 'Choose a local model to chat on this PC.'}
                </p>
              </div>

              {/* Action Strip depending on conversation type or model availability */}
              {isArenaApi ? (
                <p className="text-sm">Messages, attachments and requested workspace file contents are sent to Arena. Choose a model and save your key in API settings.</p>
              ) : isArenaChat ? (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={() => onNavigate('experimental')}
                    className="px-4 py-2.5 rounded-xl text-sm aero-btn-primary flex items-center gap-2 cursor-pointer"
                  >
                    <FlaskConical className="w-4 h-4" />
                    <span>
                      {bridgeStatus.agentModeReady
                        ? 'Arena Agent Tab Linked — Type Below!'
                        : 'Get Browser Extension & Setup Arena Agent Tab'}
                    </span>
                  </button>
                </div>
              ) : localModels.length === 0 ? (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={() => onNavigate('models')}
                    className="px-4 py-2.5 rounded-xl text-sm aero-btn-primary flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Pick Storage Folder & Download Model</span>
                  </button>
                  <button
                    onClick={() => onNavigate('settings')}
                    className="px-3.5 py-2.5 rounded-xl text-xs border hover:bg-white/10 transition flex items-center gap-1.5 cursor-pointer"
                    style={{
                      borderColor: 'var(--glass-border)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    <span>Inspect GTX 1050 Tuner</span>
                  </button>
                </div>
              ) : engineStatus.phase === 'unloaded' ? (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                  {localModels.slice(0, 3).map((m) => (
                    <button
                      key={m.modelPath}
                      onClick={() => onLoadModel(m)}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold aero-btn-primary flex items-center gap-2 cursor-pointer"
                    >
                      <Cpu className="w-3.5 h-3.5" />
                      <span>Load {m.name}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="pt-1 text-xs font-medium" style={{ color: 'var(--accent-secondary)' }}>
                  {engineStatus.message}
                </div>
              )}
            </div>

            {/* Starter Prompt Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STARTER_PROMPTS.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.title}
                    onClick={() => {
                      onChangeInput(card.prompt);
                    }}
                    className="text-left p-4 rounded-2xl border aero-glass aero-gloss transition hover:brightness-110 hover:-translate-y-0.5 cursor-pointer space-y-1.5"
                    style={{ borderColor: 'var(--glass-border)' }}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Icon className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                      <span>{card.title}</span>
                    </div>
                    <p
                      className="text-xs leading-relaxed line-clamp-2"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {card.prompt}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="max-w-[760px] mx-auto space-y-7 pb-2">
            {messages.map((msg, idx) => {
              const isLastAssistant =
                msg.role === 'assistant' && idx === messages.length - 1;
              return (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  isStreaming={msg.id === streamingMsgId}
                  isSpeaking={msg.id === speakingMsgId}
                  onSpeak={(text) => onSpeakMessage(msg.id, text)}
                  onStopSpeak={onStopSpeak}
                  onRegenerate={
                    isLastAssistant && !streamingMsgId
                      ? () => onRegenerate(msg)
                      : undefined
                  }
                  onEditUser={!streamingMsgId ? onEditUser : undefined}
                  onShowActivity={() => { setActivityMessageId(msg.id); setActivityOpen(true); setDrawerOpen(false); }}
                  usage={spend.perMessage.get(msg.id)}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Scroll-to-bottom Floating Button */}
      {showScrollBottom && (
        <button
          onClick={() => scrollToBottom(true)}
          className="absolute bottom-36 right-8 w-9 h-9 rounded-full border aero-glass-elevated flex items-center justify-center shadow-lg hover:scale-105 transition cursor-pointer z-20"
          style={{ borderColor: 'var(--glass-border-strong)' }}
        >
          <ArrowDown className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
        </button>
      )}

      {ciOpen && <CiTerminal onClose={() => setCiOpen(false)} />}

      {/* Composer */}
      {cooldownMs > 0 && (
        <div role="status" className="mx-4 mb-2 rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-3" style={{ borderColor: 'var(--accent-line)', background: 'var(--accent-soft)', color: 'var(--fg)' }}>
          <span>Money-saving cooldown: {formatCooldown(cooldownMs)} left. New messages are paused until it ends.</span>
          <button type="button" onClick={onDisableCooldown} className="rounded-lg border px-2.5 py-1 font-semibold" style={{ borderColor: 'var(--accent-line)' }}>Turn off cooldown</button>
        </div>
      )}
      <Composer
        input={input}
        onChangeInput={onChangeInput}
        images={composerImages}
        onAddImages={onAddImages}
        onRemoveImage={onRemoveImage}
        onSend={() => onSend()}
        blocked={cooldownMs > 0}
        blockedHint={cooldownMs > 0 ? 'Money-saving cooldown is active.' : undefined}
        onStop={onStop}
        isStreaming={Boolean(streamingMsgId)}
        listening={listening}
        onToggleVoiceMic={onToggleVoiceMic}
        enableThinking={enableThinking}
        onToggleThinking={onToggleThinking}
        engineStatus={engineStatus}
        conversationKind={chatKind}
        activePersonality={activePersonality}
        onToast={onToast}
      />
      </div>

      {teamOpen && conversation && settings && (conversation.kind === 'arena_api' ? <DevTeamPanel key={conversation.id} conversationId={conversation.id} provider={cloudProvider} messages={messages} settings={settings} busyElsewhere={!!streamingMsgId || autoRunning} acquire={acquireDevTeam} release={releaseDevTeam} onClose={() => setTeamOpen(false)} /> : <aside className="dev-team-panel"><div className="dev-team-heading"><strong>Dev Team</strong><button aria-label="Close Dev Team" onClick={() => setTeamOpen(false)}><X size={18}/></button></div><p className="dev-team-note">Dev Team currently works in Arena API chats. Create one using New chat after selecting Arena API in Settings.</p></aside>)}
      {activityOpen && (
        <aside className="activity-panel" aria-label="Sources and activity">
          <div className="activity-heading"><h2>Sources and activity</h2><button aria-label="Close sources and activity" onClick={() => setActivityOpen(false)}><X size={18} /></button></div>
          <p className="activity-caption">{activityMessage ? 'Activity for the selected answer' : 'No answer selected'}</p>
          {activityMessage?.toolEvents?.length ? activityMessage.toolEvents.map((record) => (
            <details key={record.id} className="activity-record">
              <summary>{record.summary}</summary>
              <p>{record.targetPath || record.toolName}</p>
              {record.outputPreview && <pre>{record.outputPreview}</pre>}
            </details>
          )) : <p className="activity-caption">No sources or tool activity recorded for this answer.</p>}
        </aside>
      )}
      {/* Collapsible Scoped Single-Folder Side Drawer */}
      {drawerOpen && settings && (
        <WorkspacePanel
          settings={settings}
          compact
          onCloseDrawer={() => setDrawerOpen(false)}
          onUpdateSettings={onUpdateSettings}
          onInsertReference={(txt) => onChangeInput(`${input}${txt}`)}
          onToast={onToast}
        />
      )}
    </div>
  );
}

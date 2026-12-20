import { open, save } from '@tauri-apps/plugin-dialog';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderArchive,
  FlaskConical,
  Keyboard,
  Puzzle,
  RefreshCw,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { RobloxStudioPanel } from './RobloxStudioPanel';
import type { BridgeStatus } from '../types';

interface ExperimentalViewProps {
  bridgeStatus: BridgeStatus;
  parleyBotEnabled: boolean;
  onToggleParleyBot: (enabled: boolean) => void;
  onRefreshBridge: () => Promise<void>;
  onStartArenaChat: () => void;
  onToast: (tone: 'info' | 'success' | 'error', msg: string) => void;
}

export function ExperimentalView({
  bridgeStatus,
  parleyBotEnabled,
  onToggleParleyBot,
  onRefreshBridge,
  onStartArenaChat,
  onToast,
}: ExperimentalViewProps) {
  const handleDownloadZip = async () => {
    try {
      const dest = await save({
        title: 'Save Parley Arena Agent Browser Extension (.zip)',
        defaultPath: 'Parley-Bridge.zip',
        filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
      });
      if (!dest) return;
      const saved = await api.exportArenaExtensionZip(dest);
      onToast(
        'success',
        `Saved extension ZIP to ${saved}. Extract it and load unpacked in your browser!`
      );
    } catch (e) {
      onToast('error', String(e));
    }
  };

  const handleExtractFolder = async () => {
    try {
      const parent = await open({
        directory: true,
        multiple: false,
        title: 'Choose where to extract Parley-Bridge folder',
      });
      if (!parent || Array.isArray(parent)) return;
      const folder = await api.exportArenaExtensionFolder(parent);
      onToast(
        'success',
        `Extension ready at ${folder}. Load it via Developer Mode -> Load unpacked!`
      );
    } catch (e) {
      onToast('error', String(e));
    }
  };

  const checks = [
    {
      label: 'Local Desktop Bridge (127.0.0.1:47821)',
      ok: bridgeStatus.running,
      hint: bridgeStatus.running ? 'Listening' : 'Starting…',
    },
    {
      label: 'Browser Extension Installed & Connected',
      ok: bridgeStatus.extensionConnected,
      hint: bridgeStatus.extensionConnected ? 'Heartbeat Active' : 'Waiting for extension',
    },
    {
      label: 'Open arena.ai Tab (Signed In)',
      ok: bridgeStatus.arenaTabOpen && bridgeStatus.signedInHint,
      hint: bridgeStatus.arenaTabOpen
        ? bridgeStatus.signedInHint
          ? 'Tab Detected'
          : 'Sign in on arena.ai'
        : 'Open arena.ai in browser',
    },
    {
      // Informational only. Direct mode works, so this is not a requirement:
      // folding it into `fullyReady` told people their setup was incomplete on a
      // tab where every message sends fine.
      label: 'Agent Mode Detected (optional)',
      ok: bridgeStatus.agentModeReady,
      hint: bridgeStatus.agentModeReady
        ? 'Agent Mode Verified'
        : 'Direct mode - sending works',
    },
  ];

  const fullyReady = checks.slice(0, -1).every((c) => c.ok);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 pb-10">
      {/* Roblox Studio used to be a panel here. It is now a mode on a chat, so
          the panel moved: a Roblox chat is the same chat window with the same
          model picker, and the Studio connection is managed from its toolbar.
          The old panel is kept as the place to connect Studio before you start
          a Roblox chat, because connecting requires a place to already be open
          and that is what someone comes here to set up. */}
      <RobloxStudioPanel onToast={onToast} compact />
      {/* Header Banner */}
      <section
        className="rounded-xl p-6 border aero-glass-elevated aero-gloss space-y-4"
        style={{ borderColor: 'var(--glass-border-strong)' }}
      >
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-2 py-1 rounded-md text-[11px] font-semibold bg-transparent border border-[var(--accent-line)] text-[var(--accent)]">
              <FlaskConical className="w-3.5 h-3.5" />
              <span>Experimental · Arena.ai Agent Mode Bridge</span>
            </div>
            <h1 className="text-xl font-semibold tracking-tight">
              Use Parley as an Alternate GUI for Arena.ai Agent Mode
            </h1>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Install our lightweight Manifest V3 browser extension in Chrome, Edge, Brave, Opera, or any Chromium/Firefox browser where you are signed in to{' '}
              <strong style={{ color: 'var(--text-primary)' }}>arena.ai</strong>. Leave an{' '}
              <strong style={{ color: 'var(--accent-primary)' }}>Agent Mode</strong> tab open in the background, and every prompt you send inside an Arena chat in Parley will automatically forward there and stream right back into Parley.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => void onRefreshBridge()}
              className="px-3 py-2 rounded-lg text-xs border hover:bg-[var(--sunk)] flex items-center gap-1.5 cursor-pointer"
              style={{ borderColor: 'var(--glass-border)' }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            <button
              onClick={onStartArenaChat}
              className="px-4 py-2 rounded-lg text-xs font-semibold aero-btn-primary flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>New Arena Agent Chat</span>
            </button>
          </div>
        </div>

        {/* Strict Agent-Mode-Only Notice */}
        <div className="rounded-xl p-3.5 border border-[var(--accent-line)] bg-[var(--sunk)] flex items-start gap-2.5 text-xs text-[var(--fg-2)]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent)]" />
          <div>
            <strong>Agent Mode is optional:</strong> The bridge sends on your open signed-in{' '}
            <code className="px-1 rounded bg-[var(--sunk)]">arena.ai</code> tab in <strong>Direct mode</strong> as well as{' '}
            <strong>Agent Mode</strong>. Nothing is auto-switched away from the mode you chose - an earlier build refused to
            send unless the tab was in Agent Mode, which meant no send at all on a Direct tab.
          </div>
        </div>
      </section>

      {/* Live Connection Status Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {checks.map((c) => (
          <div
            key={c.label}
            className="rounded-xl p-4 border aero-glass space-y-2"
            style={{
              borderColor: c.ok
                ? 'var(--ok)'
                : 'var(--glass-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <CheckCircle2
                className={`w-4 h-4 ${c.ok ? 'text-[var(--ok)]' : 'text-[var(--fg-3)]'}`}
              />
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-sm ${
                  c.ok
                    ? 'bg-[var(--sunk)] text-[var(--ok)]'
                    : 'bg-[var(--sunk)] text-[var(--accent)]'
                }`}
              >
                {c.hint}
              </span>
            </div>
            <div className="text-xs font-semibold leading-snug">{c.label}</div>
          </div>
        ))}
      </section>

      {/* Parley Bot is a feature, not a standing preset. */}
      <section
        className="rounded-xl p-4 border aero-glass space-y-3"
        style={{ borderColor: parleyBotEnabled ? 'var(--accent-line)' : 'var(--glass-border)' }}
      >
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="space-y-1 max-w-xl">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[10px] font-semibold bg-[var(--sunk)] text-[var(--accent)]">
                PB
              </span>
              <h2 className="text-sm font-semibold">Parley Bot</h2>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-sm bg-[var(--sunk)] text-[var(--fg-3)]">
                {parleyBotEnabled ? 'On' : 'Feature'}
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              A warm, concise persona that works the machine alongside you: it answers
              first, says one line when a task needs tools, reports at milestones, and
              ends with every result. Off by default so your persona list stays the
              seven you already know. Turn it on to add it to Personalities.
            </p>
          </div>
          <button
            onClick={() => onToggleParleyBot(!parleyBotEnabled)}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
              parleyBotEnabled ? 'aero-btn-primary' : 'hover:bg-[var(--sunk)]'
            }`}
            style={!parleyBotEnabled ? { borderColor: 'var(--glass-border)' } : undefined}
          >
            {parleyBotEnabled ? 'On · show Parley Bot' : 'Turn on Parley Bot'}
          </button>
        </div>
      </section>

      {/* Step-by-Step Extension Download & Setup */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section
          className="rounded-xl p-5 border aero-glass space-y-4"
          style={{ borderColor: 'var(--glass-border)' }}
        >
          <div className="flex items-center gap-2">
            <Puzzle className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-sm font-semibold">Step 1 · Get & Install the Browser Extension</h2>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={handleExtractFolder}
              className="flex-1 min-w-[200px] py-2.5 px-4 rounded-lg text-xs font-semibold aero-btn-primary flex items-center justify-center gap-2 cursor-pointer"
            >
              <FolderArchive className="w-4 h-4" />
              <span>Extract Extension Folder (Recommended)…</span>
            </button>
            <button
              onClick={handleDownloadZip}
              className="py-2.5 px-4 rounded-lg text-xs font-semibold border hover:bg-[var(--sunk)] flex items-center justify-center gap-2 cursor-pointer"
              style={{ borderColor: 'var(--glass-border)' }}
            >
              <Download className="w-4 h-4" />
              <span>Save .zip…</span>
            </button>
          </div>

          <ol className="text-xs space-y-2 leading-relaxed list-decimal list-inside" style={{ color: 'var(--text-secondary)' }}>
            <li>
              Click <strong style={{ color: 'var(--text-primary)' }}>Extract Extension Folder</strong> (for example onto your Desktop or Downloads).
            </li>
            <li>
              Open <code className="px-1.5 py-0.5 rounded-sm bg-[var(--sunk)] text-[var(--accent)]">chrome://extensions</code> (or <code className="px-1.5 py-0.5 rounded-sm bg-[var(--sunk)] text-[var(--accent)]">edge://extensions</code> / <code className="px-1.5 py-0.5 rounded-sm bg-[var(--sunk)] text-[var(--accent)]">brave://extensions</code>).
            </li>
            <li>
              Turn on <strong style={{ color: 'var(--text-primary)' }}>Developer mode</strong>, click <strong style={{ color: 'var(--text-primary)' }}>Load unpacked</strong>, and select the <code className="px-1.5 py-0.5 rounded-sm bg-[var(--sunk)]">Parley-Bridge</code> folder.
            </li>
            <li>
              <em>Firefox:</em> open <code className="px-1.5 py-0.5 rounded-sm bg-[var(--sunk)] text-[var(--accent)]">about:debugging#/runtime/this-firefox</code> then <strong>Load Temporary Add-on</strong> then pick <code className="px-1.5 py-0.5 rounded-sm bg-[var(--sunk)]">manifest.json</code>.
            </li>
          </ol>
        </section>

        <section
          className="rounded-xl p-5 border aero-glass space-y-4"
          style={{ borderColor: 'var(--glass-border)' }}
        >
          <div className="flex items-center gap-2">
            <Keyboard className="w-5 h-5" style={{ color: 'var(--accent-secondary)' }} />
            <h2 className="text-sm font-semibold">Step 2 · Launch Arena Agent Chats Anywhere</h2>
          </div>

          <div className="space-y-2.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            <div
              className="p-3 rounded-xl border space-y-1"
              style={{
                borderColor: 'var(--glass-border)',
                background: 'var(--glass-bg-soft)',
              }}
            >
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                Hold <kbd className="px-1.5 py-0.5 rounded-sm bg-[var(--sunk)] border border-[var(--line)] text-[11px]">A</kbd> + Click "New Private Chat" (or press <kbd className="px-1.5 py-0.5 rounded-sm bg-[var(--sunk)] border border-[var(--line)] text-[11px]">Ctrl+Shift+A</kbd>)
              </div>
              <p>
                Holding the <strong>A</strong> key while creating a new chat switches the button into <strong>New Arena Agent Chat</strong> which routes messages automatically to your background <code className="px-1 rounded bg-[var(--sunk)]">arena.ai</code> Agent tab!
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                onClick={() => void api.openArenaWebsite().catch(() => {})}
                className="px-3.5 py-2 rounded-lg text-xs border hover:bg-[var(--sunk)] flex items-center gap-1.5 cursor-pointer"
                style={{ borderColor: 'var(--glass-border)' }}
              >
                <ExternalLink className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                <span>Open arena.ai in Browser</span>
              </button>

              {fullyReady && (
                <button
                  onClick={onStartArenaChat}
                  className="px-4 py-2 rounded-lg text-xs font-semibold aero-btn-primary flex items-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Bridge Ready — Start Chatting!</span>
                </button>
              )}
            </div>

            {bridgeStatus.tabUrl && (
              <div className="text-[11px] truncate opacity-75 pt-1">
                Linked background tab: {bridgeStatus.tabTitle || bridgeStatus.tabUrl}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

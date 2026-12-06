import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  Cpu,
  FlaskConical,
  FolderLock,
  Globe,
  HardDrive,
  Maximize2,
  Minimize2,
  Minus,
  Palette,
  PanelLeft,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  BridgeStatus,
  EngineStatus,
  HardwareProfile,
  NavTab,
  ThemeId,
} from '../types';
import { AERO_THEMES } from '../types';

interface TitleBarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  engineStatus: EngineStatus;
  hardware: HardwareProfile | null;
  workspaceDir: string | null;
  internetEnabled: boolean;
  bridgeStatus: BridgeStatus;
  themeId: ThemeId;
  onCycleTheme: () => void;
  onNavigate: (tab: NavTab) => void;
}

export function TitleBar({
  sidebarOpen,
  onToggleSidebar,
  engineStatus,
  hardware,
  workspaceDir,
  internetEnabled,
  bridgeStatus,
  themeId,
  onCycleTheme,
  onNavigate,
}: TitleBarProps) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let active = true;
    const win = getCurrentWindow();
    win.isMaximized().then((m) => {
      if (active) setMaximized(m);
    }).catch(() => {});

    const unlistenPromise = win.onResized(() => {
      win.isMaximized().then((m) => {
        if (active) setMaximized(m);
      }).catch(() => {});
    });

    return () => {
      active = false;
      unlistenPromise.then((u) => u()).catch(() => {});
    };
  }, []);

  const appWindow = getCurrentWindow();
  const themeMeta = AERO_THEMES.find((t) => t.id === themeId) ?? AERO_THEMES[0];

  const statusColor =
    engineStatus.phase === 'ready'
      ? 'bg-emerald-400 shadow-[0_0_10px_#34d399]'
      : engineStatus.phase === 'loading'
      ? 'bg-amber-400 animate-pulse shadow-[0_0_10px_#fbbf24]'
      : engineStatus.phase === 'error'
      ? 'bg-rose-400 shadow-[0_0_10px_#fb7185]'
      : 'bg-slate-400/70';

  const gpuShort = hardware?.gpuName
    ? hardware.gpuName
        .replace('NVIDIA GeForce ', '')
        .replace('AMD Radeon ', '')
    : 'CPU Mode';

  return (
    <header
      data-tauri-drag-region
      className="h-11 shrink-0 flex items-center justify-between px-3 border-b select-none z-30"
      style={{
        borderColor: 'var(--glass-border)',
        background: 'var(--glass-bg)',
        backdropFilter: 'blur(var(--glass-blur))',
      }}
    >
      {/* Left: Sidebar Toggle + Aero Prism Brand */}
      <div className="flex items-center gap-2.5" data-tauri-drag-region>
        <button
          onClick={onToggleSidebar}
          title={sidebarOpen ? 'Hide Sidebar (Ctrl+B)' : 'Show Sidebar (Ctrl+B)'}
          className="p-1.5 rounded-lg transition hover:bg-white/10 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 pointer-events-none">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center aero-gloss shadow-md"
            style={{ background: 'var(--accent-gradient)' }}
          >
            <Sparkles className="w-3.5 h-3.5 text-slate-950" />
          </div>
          <span className="font-bold tracking-tight text-sm" style={{ color: 'var(--text-primary)' }}>
            Luai
          </span>
          <span
            className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md border"
            style={{
              borderColor: 'var(--glass-border)',
              color: 'var(--accent-primary)',
              background: 'var(--glass-bg-soft)',
            }}
          >
            PC Studio
          </span>
        </div>
      </div>

      {/* Center: Live Engine Pill & Hardware Badge */}
      <div className="flex items-center gap-2" data-tauri-drag-region>
        <button
          onClick={() => onNavigate('models')}
          title="Click to switch or configure local models"
          className="flex items-center gap-2 px-3 py-1 rounded-full text-xs border transition hover:brightness-110 cursor-pointer aero-gloss"
          style={{
            borderColor: 'var(--glass-border)',
            background: 'var(--glass-bg-soft)',
            color: 'var(--text-primary)',
          }}
        >
          <span className={`w-2 h-2 rounded-full ${statusColor}`} />
          <span className="font-medium max-w-[230px] truncate">
            {engineStatus.modelName
              ? `${engineStatus.modelName}`
              : 'No model loaded · Pick model'}
          </span>
          {engineStatus.phase === 'ready' && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
              style={{
                background: 'var(--glass-bg)',
                color: 'var(--accent-secondary)',
              }}
            >
              {engineStatus.backendLabel}
            </span>
          )}
        </button>

        {hardware && (
          <button
            onClick={() => onNavigate('settings')}
            title={hardware.summary}
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] border transition hover:brightness-110 cursor-pointer"
            style={{
              borderColor: 'var(--glass-border)',
              background: 'var(--glass-bg-soft)',
              color: 'var(--text-secondary)',
            }}
          >
            <Cpu className="w-3 h-3" style={{ color: 'var(--accent-primary)' }} />
            <span className="max-w-[140px] truncate">{gpuShort}</span>
            {hardware.gpuVramTotalMb && (
              <span className="opacity-70">
                {(hardware.gpuVramTotalMb / 1024).toFixed(0)}G
              </span>
            )}
            <span className="opacity-40">·</span>
            <HardDrive className="w-3 h-3" style={{ color: 'var(--accent-secondary)' }} />
            <span>{Math.round(hardware.totalRamMb / 1024)}G RAM</span>
          </button>
        )}

        <button
          onClick={() => onNavigate('workspace')}
          title={
            workspaceDir
              ? `Strictly scoped to: ${workspaceDir}`
              : 'No folder access granted yet — click to pick 1 folder'
          }
          className="hidden lg:flex items-center gap-1 px-2 py-1 rounded-full text-[11px] border transition hover:brightness-110 cursor-pointer"
          style={{
            borderColor: 'var(--glass-border)',
            background: 'var(--glass-bg-soft)',
            color: workspaceDir ? 'var(--accent-secondary)' : 'var(--text-muted)',
          }}
        >
          <FolderLock className="w-3 h-3" />
          <span className="max-w-[110px] truncate">
            {workspaceDir
              ? workspaceDir.split(/[/\\]/).filter(Boolean).pop() || 'Folder'
              : 'No Folder'}
          </span>
        </button>

        <span
          title={internetEnabled ? 'Live Internet tools enabled' : 'Offline only'}
          className="hidden xl:flex items-center gap-1 px-2 py-1 rounded-full text-[11px] border pointer-events-none"
          style={{
            borderColor: 'var(--glass-border)',
            background: 'var(--glass-bg-soft)',
            color: internetEnabled ? 'var(--accent-primary)' : 'var(--text-muted)',
          }}
        >
          <Globe className="w-3 h-3" />
          <span>{internetEnabled ? 'Web' : 'Offline'}</span>
        </span>

        {bridgeStatus.extensionConnected && (
          <button
            onClick={() => onNavigate('experimental')}
            title={bridgeStatus.note}
            className="hidden lg:flex items-center gap-1 px-2 py-1 rounded-full text-[11px] border cursor-pointer"
            style={{
              borderColor: 'rgba(251, 191, 36, 0.45)',
              background: 'rgba(251, 191, 36, 0.12)',
              color: bridgeStatus.agentModeReady ? '#6ee7b7' : '#fcd34d',
            }}
          >
            <FlaskConical className="w-3 h-3" />
            <span>{bridgeStatus.agentModeReady ? 'Arena Agent' : 'Arena Tab'}</span>
          </button>
        )}
      </div>

      {/* Right: Theme Quick Switch + Windows Controls */}
      <div className="flex items-center gap-1">
        <button
          onClick={onCycleTheme}
          title={`Theme: ${themeMeta.name} (Click to switch)`}
          className="flex items-center gap-1.5 px-2.5 py-1 mr-1.5 rounded-lg text-xs transition hover:bg-white/10 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Palette className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
          <span className="hidden lg:inline text-[11px]">{themeMeta.name}</span>
        </button>

        <button
          onClick={() => appWindow.minimize().catch(() => {})}
          aria-label="Minimize"
          className="w-8 h-8 rounded-lg flex items-center justify-center transition hover:bg-white/10 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => appWindow.toggleMaximize().catch(() => {})}
          aria-label={maximized ? 'Restore' : 'Maximize'}
          className="w-8 h-8 rounded-lg flex items-center justify-center transition hover:bg-white/10 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          {maximized ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          onClick={() => appWindow.close().catch(() => {})}
          aria-label="Close"
          className="w-8 h-8 rounded-lg flex items-center justify-center transition hover:bg-rose-500/85 hover:text-white cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}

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
import { isClaudeTheme } from '../brand';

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
  onCloseError: (message: string) => void;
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
  onCloseError,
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
  const claude = isClaudeTheme(themeId);

  const statusColor =
    engineStatus.phase === 'ready'
      ? 'bg-[var(--ok)]'
      : engineStatus.phase === 'loading'
      ? 'bg-[var(--accent)]'
      : engineStatus.phase === 'error'
      ? 'bg-[var(--bad)]'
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

        <div className="flex items-center gap-2 pointer-events-none" aria-label={claude ? 'Claude' : 'Parley'}>
          {claude ? (
            <svg className="claude-mark" width="25" height="25" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2.6v18.8M2.6 12h18.8M5.35 5.35l13.3 13.3M18.65 5.35l-13.3 13.3M8.2 3.8l7.6 16.4M3.8 8.2l16.4 7.6M20.2 8.2L3.8 15.8M15.8 3.8L8.2 20.2" stroke="var(--accent)" strokeWidth="1.55" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="24" height="24" viewBox="0 0 22 22" aria-hidden="true">
              <rect width="22" height="22" rx="6" fill="var(--accent-primary)" />
              <path d="M7 6h5.2a3.7 3.7 0 010 7.4H10.2V17L7 14.2V6z" fill="var(--on-accent)" />
            </svg>
          )}
          <span className="parley-wordmark" style={{ color: 'var(--text-primary)' }}>{claude ? 'Claude' : 'Parley'}</span>
        </div>
      </div>

      {/* Center: Live Engine Pill & Hardware Badge */}
      <div className="flex items-center gap-2" data-tauri-drag-region>
        <button
          onClick={() => onNavigate('models')}
          title="Click to switch or configure local models"
          className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs border transition hover:brightness-110 cursor-pointer aero-gloss ${claude ? 'claude-titlebar-hide' : ''}`}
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
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] border transition hover:brightness-110 cursor-pointer ${claude ? 'claude-titlebar-hide' : ''}`}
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
          className={`hidden lg:flex items-center gap-1 px-2 py-1 rounded-full text-[11px] border transition hover:brightness-110 cursor-pointer ${claude ? 'claude-titlebar-hide' : ''}`}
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
          className={`hidden xl:flex items-center gap-1 px-2 py-1 rounded-full text-[11px] border pointer-events-none ${claude ? 'claude-titlebar-hide' : ''}`}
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
            className={`hidden lg:flex items-center gap-1 px-2 py-1 rounded-full text-[11px] border cursor-pointer ${claude ? 'claude-titlebar-hide' : ''}`}
            style={{
              borderColor: 'var(--line)',
              background: 'var(--sunk)',
              color: bridgeStatus.agentModeReady ? 'var(--ok)' : 'var(--fg-2)',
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
          onClick={() => appWindow.close().catch(() => onCloseError('Could not close the window. Save your work and try again.'))}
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

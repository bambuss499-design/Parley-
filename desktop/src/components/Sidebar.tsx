import { useMemo, useState } from 'react';
import {
  Check,
  Cpu,
  FlaskConical,
  FolderLock,
  HardDriveDownload,
  MessageSquare,
  BarChart3,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type {
  BridgeStatus,
  Conversation,
  DownloadProgressEvent,
  EngineStatus,
  LocalModelEntry,
  NavTab,
  PersonalityPreset,
} from '../types';

interface SidebarProps {
  open: boolean;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onNewArenaChat: () => void;
  onRenameConversation: (id: string, newTitle: string) => void;
  onDeleteConversation: (id: string) => void;
  personalities: PersonalityPreset[];
  activePersonality: PersonalityPreset | undefined;
  localModels: LocalModelEntry[];
  workspaceDir: string | null;
  bridgeStatus: BridgeStatus;
  engineStatus: EngineStatus;
  downloads: Record<string, DownloadProgressEvent>;
  brand?: 'Claude' | 'Parley';
}

function groupConversations(items: Conversation[]) {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startLastWeek = startToday - 7 * 86_400_000;

  const groups: { label: string; items: Conversation[] }[] = [
    { label: 'Today', items: [] },
    { label: 'Last week', items: [] },
    { label: 'Earlier', items: [] },
  ];

  for (const c of items) {
    if (c.updatedAt >= startToday) {
      groups[0].items.push(c);
    } else if (c.updatedAt >= startLastWeek) {
      groups[1].items.push(c);
    } else {
      groups[2].items.push(c);
    }
  }
  return groups.filter((g) => g.items.length > 0);
}

export function Sidebar({
  open,
  activeTab,
  onSelectTab,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onNewArenaChat,
  onRenameConversation,
  onDeleteConversation,
  personalities,
  localModels,
  workspaceDir,
  bridgeStatus,
  engineStatus,
  downloads,
  brand = 'Parley',
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastPreview.toLowerCase().includes(q)
    );
  }, [conversations, query]);

  const groups = useMemo(() => groupConversations(filtered), [filtered]);
  const activeDownload = Object.values(downloads).find(
    (d) => d.stage === 'downloading'
  );

  if (!open) return null;

  const navItems: {
    id: NavTab;
    label: string;
    icon: typeof MessageSquare;
    badge?: string;
  }[] = [
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'stats', label: 'Statistics', icon: BarChart3 },
    {
      id: 'models',
      label: 'Models & Folder',
      icon: HardDriveDownload,
      badge: localModels.length > 0 ? String(localModels.length) : undefined,
    },
    {
      id: 'workspace',
      label: 'Folder Access',
      icon: FolderLock,
      badge: workspaceDir ? 'Scoped' : undefined,
    },
    { id: 'personalities', label: 'Personalities', icon: Sparkles },
    {
      id: 'experimental',
      label: brand === 'Claude' ? 'Experimental' : 'Experimental · Arena',
      icon: FlaskConical,
      badge: bridgeStatus.agentModeReady ? 'Ready' : bridgeStatus.extensionConnected ? 'Tab' : 'Beta',
    },
    { id: 'settings', label: 'Hardware & Settings', icon: SlidersHorizontal },
  ];

  return (
    <aside
      className="parley-sidebar w-[272px] shrink-0 h-full flex flex-col border-r z-20"
      style={{
        borderColor: 'var(--glass-border)',
        background: 'var(--bg)',
      }}
    >
      {/* Top Action + Search */}
      <div className="p-3 space-y-2.5">
        <div className="flex items-center gap-1.5">
          <button onClick={onNewChat} title="Create a chat using your default provider in Settings" className="flex-1 h-9 px-3 rounded-[9px] flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer aero-btn-primary">
            <Plus className="w-4 h-4 stroke-[2.4]" /> <span>New chat</span>
          </button>

          <button
            onClick={onNewArenaChat}
            title={brand === 'Claude' ? 'New experimental browser Agent chat' : 'New experimental Arena browser Agent chat'}
            className="p-2.5 rounded-md border hover:bg-transparent transition cursor-pointer shrink-0"
            style={{
              borderColor: 'var(--line)',
              background: 'var(--glass-bg-soft)',
              color: 'var(--fg-2)',
            }}
          >
            <Zap className="w-4 h-4" />
          </button>
        </div>

        <div
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs"
          style={{
            borderColor: 'var(--glass-border)',
            background: 'var(--glass-bg-soft)',
          }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations…"
            className="bg-transparent outline-none w-full text-xs placeholder:opacity-60"
            style={{ color: 'var(--text-primary)' }}
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto px-2.5 space-y-3 pb-2">
        {groups.length === 0 ? (
          <div className="text-center py-8 px-3 text-xs" style={{ color: 'var(--text-muted)' }}>
            {query
              ? 'No matching chats'
              : 'Your local offline chats live privately on this PC.'}
          </div>
        ) : (
          groups.map((grp) => (
            <div key={grp.label} className="space-y-1">
              <div
                className="px-2 pt-1 text-xs font-semibold"
                style={{ color: 'var(--text-muted)' }}
              >
                {grp.label}
              </div>
              {grp.items.map((conv) => {
                const isActive =
                  activeTab === 'chat' && conv.id === activeConversationId;
                const persona = personalities.find(
                  (p) => p.id === conv.personalityId
                );

                return (
                  <div
                    key={conv.id}
                    role="button"
                    tabIndex={0}
                    aria-current={isActive ? 'page' : undefined}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault();
                        if (editingId !== conv.id) onSelectConversation(conv.id);
                      }
                    }}
                    onClick={() => {
                      if (editingId !== conv.id) onSelectConversation(conv.id);
                    }}
                    className={`group rounded-md px-2.5 py-1.5 flex items-center gap-2 cursor-pointer transition border ${
                      isActive ? 'aero-gloss' : 'border-transparent hover:bg-transparent'
                    }`}
                    style={
                      isActive
                        ? {
                            background: 'var(--glass-bg-elevated)',
                            borderColor: 'var(--line)',
                          }
                        : undefined
                    }
                  >
                    <span className="shrink-0" title={conv.kind === 'arena_agent' ? 'Experimental Arena chat' : persona?.name}>
                      {conv.kind === 'arena_agent' ? <Zap size={16} /> : <MessageSquare size={16} />}
                    </span>

                    <div className="min-w-0 flex-1">
                      {editingId === conv.id ? (
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            autoFocus
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                onRenameConversation(conv.id, editDraft);
                                setEditingId(null);
                              } else if (e.key === 'Escape') {
                                setEditingId(null);
                              }
                            }}
                            className="w-full bg-[var(--sunk)] rounded px-1.5 py-0.5 text-xs outline-none border"
                            style={{
                              borderColor: 'var(--accent-primary)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <button
                            onClick={() => {
                              onRenameConversation(conv.id, editDraft);
                              setEditingId(null);
                            }}
                            className="p-0.5 cursor-pointer hover:opacity-80"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div
                            className="text-xs font-medium truncate flex items-center gap-1.5"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <span className="truncate">{conv.title}</span>
                            {conv.kind !== 'local' && (
                              <span className="shrink-0 text-[10px]" style={{ color: 'var(--fg-2)' }}>{brand === 'Claude' ? 'Cloud' : conv.kind === 'arena_api' ? 'Cloud API' : 'Arena bridge'}</span>
                            )}
                          </div>
                          {conv.lastPreview && (
                            <div
                              className="text-[11px] truncate opacity-70"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {conv.lastPreview}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {editingId !== conv.id && (
                      <div
                        className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0 transition"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => {
                            setEditingId(conv.id);
                            setEditDraft(conv.title);
                          }}
                          title="Rename"
                          className="p-1 rounded-md hover:bg-[var(--sunk)] cursor-pointer"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => onDeleteConversation(conv.id)}
                          title="Delete"
                          className="p-1 rounded-md hover:bg-[var(--sunk)] hover:text-[var(--bad)] cursor-pointer"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Active Download / Engine Mini-Status */}
      {(activeDownload || engineStatus.phase === 'loading') && (
        <div
          onClick={() => onSelectTab('models')}
          className="mx-2.5 mb-2 p-2.5 rounded-lg border text-xs cursor-pointer"
          style={{
            borderColor: 'var(--glass-border-strong)',
            background: 'var(--glass-bg-elevated)',
          }}
        >
          {activeDownload ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                  {activeDownload.filename}
                </span>
                <span className="font-semibold shrink-0" style={{ color: 'var(--accent-primary)' }}>
                  {Math.round(activeDownload.progress * 100)}%
                </span>
              </div>
              <div className="h-1 overflow-hidden bg-[var(--sunk)]">
                <div
                  className="h-full transition-[width] duration-200"
                  style={{
                    width: `${Math.max(4, activeDownload.progress * 100)}%`,
                    background: 'var(--accent-gradient)',
                  }}
                />
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                {activeDownload.speedMbps.toFixed(1)} MB/s · Offline HuggingFace download
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 animate-spin" style={{ color: 'var(--accent-primary)' }} />
              <div className="min-w-0">
                <div className="font-medium truncate">{engineStatus.modelName}</div>
                <div className="text-[10px] opacity-75 truncate">{engineStatus.strategyLabel}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Navigation Rail */}
      <nav
        className="p-2 border-t space-y-1"
        style={{ borderColor: 'var(--glass-border)' }}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`nav-row w-full px-2.5 py-1.5 rounded-md flex items-center justify-between text-xs font-medium transition cursor-pointer ${
                active ? 'border' : 'hover:bg-transparent border border-transparent'
              }`}
              style={
                active
                  ? {
                      background: 'var(--glass-bg-elevated)',
                      borderColor: 'var(--glass-border)',
                      borderLeft: '2px solid var(--accent)',
                      color: 'var(--text-primary)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className="w-4 h-4"
                  style={{ color: active ? 'var(--accent-primary)' : undefined }}
                />
                <span>{item.label}</span>
              </span>
              {item.badge && (
                <span
                  className="px-1.5 py-0.5 rounded-sm text-[10px] font-semibold tabular"
                  style={{
                    background: 'var(--glass-bg-soft)',
                    color: 'var(--accent-secondary)',
                  }}
                >
                  {item.badge}
                </span>
              )}

            </button>
          );
        })}
      </nav>
    </aside>
  );
}

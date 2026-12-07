import { useCallback, useEffect, useRef, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ArrowLeft,
  Edit3,
  ExternalLink,
  FileCode2,
  FilePlus2,
  Folder,
  FolderLock,
  FolderOpen,
  FolderPlus,
  Lock,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { api, events, formatBytes } from '../api';
import type { AppSettings, WorkspaceEntry } from '../types';

interface WorkspacePanelProps {
  settings: AppSettings;
  compact?: boolean;
  onCloseDrawer?: () => void;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onInsertReference?: (refText: string) => void;
  onToast: (tone: 'info' | 'success' | 'error', msg: string) => void;
}

export function WorkspacePanel({
  settings,
  compact = false,
  onCloseDrawer,
  onUpdateSettings,
  onInsertReference,
  onToast,
}: WorkspacePanelProps) {
  const [relPath, setRelPath] = useState('.');
  const [entries, setEntries] = useState<WorkspaceEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [recovery, setRecovery] = useState<{ workspace: string; backups: { id: string; path: string; createdAtMs: number }[] } | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [searchOutput, setSearchOutput] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [editDraft, setEditDraft] = useState('');
  const [editOriginal, setEditOriginal] = useState('');
  const [editWorkspace, setEditWorkspace] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  // Only the most recent editor save is retained, in memory, until this panel closes.
  const [editorUndo, setEditorUndo] = useState<{ workspace: string; path: string; before: string; after: string } | null>(null);
  const fileOpenRequest = useRef(0);
  const currentSelection = useRef({ file: selectedFile, workspace: settings.workspaceDir });
  currentSelection.current = { file: selectedFile, workspace: settings.workspaceDir };
  const editorStatus = useRef({ dirty: false, saving: false });
  editorStatus.current = { dirty: editing && editDraft !== editOriginal, saving };

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    getCurrentWindow().onCloseRequested((event) => {
      if (editorStatus.current.saving) {
        event.preventDefault();
        onToast('info', 'Wait for the workspace save to finish before closing.');
      } else if (editorStatus.current.dirty && !window.confirm('Discard unsaved workspace edits and close Parley?')) {
        event.preventDefault();
      }
    }).then((release) => {
      if (disposed) release(); else unlisten = release;
    }).catch(() => { if (!disposed) onToast('error', 'Could not protect unsaved drafts on window close. Save your work before exiting.'); });
    return () => { disposed = true; unlisten?.(); };
  }, [onToast]);

  const [creatingKind, setCreatingKind] = useState<'file' | 'dir' | null>(null);
  const [newItemName, setNewItemName] = useState('');

  const isReadOnly = settings.workspaceMode !== 'full';
  const canLeaveEditor = () => !saving && (!editing || editDraft === editOriginal || window.confirm('Discard unsaved edits?'));

  const refreshDir = useCallback(
    async (target = relPath) => {
      if (!settings.workspaceDir) {
        setEntries([]);
        return;
      }
      setLoading(true);
      try {
        const list = await api.wsListDir(target, false);
        setEntries(list);
      } catch (e) {
        onToast('error', String(e));
      } finally {
        setLoading(false);
      }
    },
    [settings.workspaceDir, relPath, onToast]
  );

  useEffect(() => {
    void refreshDir(relPath);
  }, [settings.workspaceDir, relPath, refreshDir]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    events.onWorkspaceChanged(() => {
      void refreshDir(relPath);
    }).then((u) => {
      unlisten = u;
    });
    return () => {
      unlisten?.();
    };
  }, [refreshDir, relPath]);

  const handleOpenSnapshots = async () => {
    try {
      await api.wsOpenSnapshots();
      onToast('info', 'Snapshots are unencrypted, may include failed actions and never expire automatically. Manual folder changes are not covered; back up files before restoring.');
    } catch (e) {
      onToast('error', String(e));
    }
  };

  const showDeletedBackups = async () => {
    if (!settings.workspaceDir || recovering) return;
    const workspace = settings.workspaceDir;
    setRecovering(true);
    try {
      const backups = await api.wsListDeletedBackups();
      if (currentSelection.current.workspace === workspace) setRecovery({ workspace, backups });
    } catch (error) { onToast('error', String(error)); }
    finally { setRecovering(false); }
  };
  const restoreDeletedBackup = async (id: string, path: string) => {
    if (!recovery || recovery.workspace !== settings.workspaceDir || isReadOnly || recovering || !canLeaveEditor()) return;
    if (!window.confirm(`Restore backup to ${path}? Only an absent file can be restored. Snapshots may be from failed actions; verify the contents afterward.`)) return;
    setRecovering(true);
    try {
      await api.wsRestoreDeletedBackup(recovery.workspace, id);
      onToast('success', `Restored ${path}. Verify the file contents.`);
      setRecovery(null);
      await refreshDir();
    } catch (error) { onToast('error', String(error)); }
    finally { setRecovering(false); }
  };

  const handlePickFolder = async () => {
    if (!canLeaveEditor()) return;
    try {
      const picked = await open({
        directory: true,
        multiple: false,
        title: 'Choose a workspace folder',
      });
      if (!picked || Array.isArray(picked)) return;
      const clean = await api.setWorkspaceDirectory(picked);
      await onUpdateSettings({ ...settings, workspaceDir: clean });
      fileOpenRequest.current += 1;
      setRelPath('.');
      setSelectedFile(null);
      setEditing(false);
      setSearchOutput(null);
      onToast('success', `Workspace folder granted: ${clean}`);
    } catch (e) {
      onToast('error', String(e));
    }
  };

  const handleRevokeFolder = async () => {
    if (!canLeaveEditor()) return;
    try {
      await api.clearWorkspaceDirectory();
      await onUpdateSettings({ ...settings, workspaceDir: null });
      setEntries([]);
      fileOpenRequest.current += 1;
      setRelPath('.');
      setSelectedFile(null);
      setEditing(false);
      setSearchOutput(null);
      onToast('info', 'Workspace folder permission revoked.');
    } catch (e) {
      onToast('error', String(e));
    }
  };

  const handleOpenFile = async (entry: WorkspaceEntry) => {
    if (!canLeaveEditor()) return;
    const request = ++fileOpenRequest.current;
    const workspace = settings.workspaceDir;
    if (entry.isDir) {
      setRelPath(entry.relPath);
      setSearchOutput(null);
      return;
    }
    try {
      const text = await api.wsReadFile(entry.relPath, 1, 350);
      if (request !== fileOpenRequest.current || currentSelection.current.workspace !== workspace) return;
      setSelectedFile(entry.relPath);
      setFileContent(text);
      setEditDraft(text);
      setEditing(false);
    } catch (e) {
      onToast('error', String(e));
    }
  };

  const handleStartEdit = async () => {
    if (!selectedFile || isReadOnly) return;
    try {
      const workspace = settings.workspaceDir;
      const original = await api.wsReadEditorFile(selectedFile);
      if (currentSelection.current.file !== selectedFile || currentSelection.current.workspace !== workspace) return;
      setEditOriginal(original);
      setEditWorkspace(workspace);
      setEditDraft(original);
      setEditing(true);
    } catch (e) {
      onToast('error', String(e));
    }
  };

  const handleSaveEdit = async () => {
    if (!selectedFile || isReadOnly || !settings.workspaceDir || saving) return;
    const workspace = settings.workspaceDir;
    if (workspace !== editWorkspace) {
      onToast('error', 'The workspace changed. Copy your draft and reopen the file before saving.');
      return;
    }
    setSaving(true);
    try {
      await api.wsSaveEditorFile(workspace, selectedFile, editOriginal, editDraft);
      if (editOriginal !== editDraft) setEditorUndo({ workspace, path: selectedFile, before: editOriginal, after: editDraft });
      if (currentSelection.current.file !== selectedFile || currentSelection.current.workspace !== workspace) return;
      setEditing(false);
      onToast('success', `Saved ${selectedFile}`);
      try {
        const reloaded = await api.wsReadFile(selectedFile, 1, 350);
        if (currentSelection.current.file === selectedFile && currentSelection.current.workspace === workspace) setFileContent(reloaded);
      } catch (e) {
        onToast('error', `Saved, but could not refresh the preview: ${String(e)}`);
      }
      void refreshDir(relPath);
    } catch (e) {
      onToast('error', String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleUndoEditorSave = async () => {
    const undo = editorUndo;
    if (!undo || saving || editing || isReadOnly || settings.workspaceDir !== undo.workspace || selectedFile !== undo.path) return;
    if (!window.confirm(`Undo the last editor save to ${undo.path}? Parley checks that the current contents still match that save. This check cannot prevent all concurrent filesystem changes; keep separate backups.`)) return;
    setSaving(true);
    try {
      await api.wsSaveEditorFile(undo.workspace, undo.path, undo.after, undo.before);
      setEditorUndo(null);
      onToast('success', `Undid the editor save to ${undo.path}.`);
      try {
        const reloaded = await api.wsReadFile(undo.path, 1, 350);
        if (currentSelection.current.file === undo.path && currentSelection.current.workspace === undo.workspace) setFileContent(reloaded);
      } catch (error) { onToast('error', `Undo succeeded, but the preview could not be refreshed: ${String(error)}`); }
      void refreshDir(relPath);
    } catch (error) { onToast('error', `Could not undo: ${String(error)}`); }
    finally { setSaving(false); }
  };

  const handleCreateItem = async () => {
    const cleanName = newItemName.trim();
    if (!cleanName || isReadOnly) return;
    const target = relPath === '.' ? cleanName : `${relPath}/${cleanName}`;
    try {
      if (creatingKind === 'dir') {
        await api.wsCreateDir(target);
      } else {
        await api.wsCreateFile(target, '');
      }
      setCreatingKind(null);
      setNewItemName('');
      await refreshDir(relPath);
      onToast('success', `Created ${target}`);
    } catch (e) {
      onToast('error', String(e));
    }
  };

  const handleDeleteEntry = async (entry: WorkspaceEntry) => {
    if (isReadOnly || !canLeaveEditor()) return;
    const description = entry.isDir ? 'folder and all of its contents' : 'file';
    if (!window.confirm(`Permanently delete this ${description}?\n\n${entry.relPath}\n\nThis cannot be undone in Parley.`)) return;
    try {
      await api.wsDeleteEntry(entry.relPath);
      if (selectedFile === entry.relPath) setSelectedFile(null);
      await refreshDir(relPath);
      onToast('info', `Deleted ${entry.relPath}`);
    } catch (e) {
      onToast('error', String(e));
    }
  };

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchOutput(null);
      return;
    }
    try {
      const out = await api.wsSearchFiles(q, '.');
      setSearchOutput(out);
    } catch (e) {
      onToast('error', String(e));
    }
  };

  const goParent = () => {
    if (!canLeaveEditor()) return;
    if (relPath === '.' || !relPath.includes('/')) {
      setRelPath('.');
    } else {
      setRelPath(relPath.split('/').slice(0, -1).join('/'));
    }
  };

  if (!settings.workspaceDir) {
    return (
      <div className={`${compact ? 'w-80 border-l' : 'flex-1'} h-full flex flex-col p-5 justify-center overflow-y-auto`}
        style={{
          borderColor: 'var(--glass-border)',
          background: compact ? 'var(--glass-bg)' : undefined,
        }}
      >
        <div
          className="max-w-lg mx-auto rounded-3xl p-6 border aero-glass-elevated aero-gloss text-center space-y-4"
          style={{ borderColor: 'var(--glass-border-strong)' }}
        >
          <div
            className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center shadow-lg"
            style={{ background: 'var(--accent-gradient)' }}
          >
            <FolderLock className="w-7 h-7 text-slate-950" />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-center gap-2">
              <h2 className="text-lg font-bold">Single-Folder PC Access</h2>
              {compact && onCloseDrawer && (
                <button
                  onClick={() => { if (canLeaveEditor()) onCloseDrawer(); }}
                  aria-label="Close workspace"
                  className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              No workspace folder is currently granted to file tools. For Arena API chats, connecting a folder allows the model to request files; requested contents are sent to Arena. Pick <strong style={{ color: 'var(--accent-primary)' }}>one folder</strong> to enable workspace operations. Choose read-only or full access; keep backups, since undo is not yet available.
            </p>
          </div>

          <button
            onClick={handlePickFolder}
            className="w-full py-2.5 px-4 rounded-xl text-xs font-bold aero-btn-primary flex items-center justify-center gap-2 cursor-pointer"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Grant Access to 1 Folder…</span>
          </button>

          <button
            onClick={() => void handleOpenSnapshots()}
            className="w-full py-2 px-4 rounded-xl text-xs border cursor-pointer"
            style={{ borderColor: 'var(--glass-border)' }}
          >
            Open snapshots
          </button>

          <div
            className="text-[11px] flex items-center justify-center gap-1.5 pt-1"
            style={{ color: 'var(--text-muted)' }}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Paths are checked against the selected folder; concurrent filesystem changes can affect safety.</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${
        compact ? 'w-[328px] border-l shrink-0' : 'flex-1 px-6 py-5'
      } h-full flex flex-col min-h-0 overflow-hidden`}
      style={{
        borderColor: 'var(--glass-border)',
        background: compact ? 'var(--glass-bg)' : undefined,
      }}
    >
      {/* Header */}
      <div
        className={`rounded-2xl border p-3.5 aero-glass-elevated space-y-2.5 shrink-0 ${
          compact ? 'mb-2.5' : 'mb-4'
        }`}
        style={{ borderColor: 'var(--glass-border-strong)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FolderLock className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-secondary)' }} />
            <div className="min-w-0">
              <div className="text-xs font-bold truncate" title={settings.workspaceDir}>
                {settings.workspaceDir.split(/[/\\]/).filter(Boolean).pop() || settings.workspaceDir}
              </div>
              <div className="text-[10px] truncate opacity-75" title={settings.workspaceDir}>
                {settings.workspaceDir}
              </div>
            </div>
          </div>
          {compact && onCloseDrawer && (
            <button
              onClick={() => { if (canLeaveEditor()) onCloseDrawer(); }}
              aria-label="Close workspace"
              className="p-1 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={handlePickFolder}
            className="px-2.5 py-1 rounded-lg text-[11px] border hover:bg-white/10 cursor-pointer"
            style={{ borderColor: 'var(--glass-border)' }}
          >
            Switch Folder
          </button>

          <button
            onClick={() =>
              void onUpdateSettings({
                ...settings,
                workspaceMode: isReadOnly ? 'full' : 'read_only',
              })
            }
            className="px-2.5 py-1 rounded-lg text-[11px] border hover:bg-white/10 cursor-pointer flex items-center gap-1"
            style={{
              borderColor: 'var(--glass-border)',
              color: isReadOnly ? 'var(--fg-2)' : 'var(--ok)',
            }}
            title="Switch between Full Access (inside this folder only) and Read-Only"
          >
            {isReadOnly ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            <span>{isReadOnly ? 'Read-Only' : 'Full Access'}</span>
          </button>

          <button
            onClick={() => void api.wsOpenInExplorer().catch(() => {})}
            title="Open chosen folder in File Explorer"
            className="p-1.5 rounded-lg border hover:bg-white/10 cursor-pointer"
            style={{ borderColor: 'var(--glass-border)' }}
          >
            <ExternalLink className="w-3 h-3" />
          </button>

          <button
            onClick={() => void handleOpenSnapshots()}
            className="px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer"
            style={{ borderColor: 'var(--glass-border)' }}
          >
            Open snapshots
          </button>

          <button onClick={() => void showDeletedBackups()} disabled={recovering} className="px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer" style={{ borderColor: 'var(--glass-border)' }}>
            Recover deleted file
          </button>

          <button
            onClick={handleRevokeFolder}
            className="px-2.5 py-1 rounded-lg text-[11px] border border-rose-500/35 text-rose-300 hover:bg-rose-500/15 cursor-pointer ml-auto"
          >
            Revoke
          </button>
        </div>

        {recovery && recovery.workspace === settings.workspaceDir && (
          <div className="space-y-2 text-xs" role="region" aria-label="Deleted file backups">
            <p>Backup candidates may include failed actions. Only an absent file can be restored; this is not general undo. Snapshots are unencrypted.</p>
            {recovery.backups.length === 0 && <p>No deleted-file backups found for this folder.</p>}
            <div className="max-h-36 overflow-y-auto space-y-1">
              {recovery.backups.map(backup => <div key={backup.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 break-all">{backup.path} · {backup.createdAtMs ? new Date(backup.createdAtMs).toLocaleString() : 'Unknown time'}</span>
                <button disabled={isReadOnly || recovering} onClick={() => void restoreDeletedBackup(backup.id, backup.path)} className="px-2 py-1 border rounded">Restore</button>
              </div>)}
            </div>
            {isReadOnly && <p>Switch to Full Access to restore.</p>}
            <button onClick={() => setRecovery(null)} className="underline">Close recovery</button>
          </div>
        )}

        {/* Search + Actions */}
        <div className="flex items-center gap-1.5">
          <div
            className="flex-1 flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs"
            style={{
              borderColor: 'var(--glass-border)',
              background: 'var(--glass-bg-soft)',
            }}
          >
            <Search className="w-3.5 h-3.5 shrink-0 opacity-65" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSearch();
              }}
              placeholder="Search inside folder…"
              className="bg-transparent outline-none w-full text-xs"
            />
            {searchOutput !== null && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setSearchOutput(null);
                }}
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            onClick={() => void refreshDir(relPath)}
            title="Refresh"
            className="p-1.5 rounded-xl border hover:bg-white/10 cursor-pointer"
            style={{ borderColor: 'var(--glass-border)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {!isReadOnly && (
            <>
              <button
                onClick={() => {
                  setCreatingKind('file');
                  setNewItemName('');
                }}
                title="New File inside current subfolder"
                className="p-1.5 rounded-xl border hover:bg-white/10 cursor-pointer"
                style={{ borderColor: 'var(--glass-border)' }}
              >
                <FilePlus2 className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
              </button>
              <button
                onClick={() => {
                  setCreatingKind('dir');
                  setNewItemName('');
                }}
                title="New Folder inside current subfolder"
                className="p-1.5 rounded-xl border hover:bg-white/10 cursor-pointer"
                style={{ borderColor: 'var(--glass-border)' }}
              >
                <FolderPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent-secondary)' }} />
              </button>
            </>
          )}
        </div>

        {creatingKind && (
          <div className="flex items-center gap-1.5 pt-1">
            <input
              autoFocus
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCreateItem();
                if (e.key === 'Escape') setCreatingKind(null);
              }}
              placeholder={creatingKind === 'dir' ? 'New folder name…' : 'New filename (e.g. notes.md)…'}
              className="flex-1 px-2.5 py-1 rounded-lg border bg-black/25 text-xs outline-none"
              style={{ borderColor: 'var(--accent-primary)' }}
            />
            <button
              onClick={() => void handleCreateItem()}
              className="px-2.5 py-1 rounded-lg text-xs aero-btn-primary cursor-pointer"
            >
              Create
            </button>
            <button
              onClick={() => setCreatingKind(null)}
              className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Main Content Area: Split Tree & File Viewer */}
      <div className={`flex-1 min-h-0 flex ${compact ? 'flex-col gap-2.5' : 'gap-4'}`}>
        {/* Directory List or Search Output */}
        <div
          className={`${compact ? 'max-h-[46%]' : 'w-80 shrink-0'} rounded-2xl border aero-glass overflow-y-auto p-2 space-y-0.5`}
          style={{ borderColor: 'var(--glass-border)' }}
        >
          {searchOutput !== null ? (
            <pre className="text-[11px] font-mono whitespace-pre-wrap p-2 leading-relaxed opacity-90">
              {searchOutput}
            </pre>
          ) : (
            <>
              <p className="px-2 py-1 text-xs" style={{ color: 'var(--text-secondary)' }}>Folder listings are limited and may be incomplete.</p>
              <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold opacity-75">
                {relPath !== '.' && (
                  <button
                    onClick={goParent}
                    className="p-0.5 rounded hover:bg-white/10 cursor-pointer"
                    title="Up one folder"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                )}
                <span className="truncate font-mono">/{relPath === '.' ? '' : relPath}</span>
              </div>

              {entries.length === 0 ? (
                <div className="text-center py-8 text-xs opacity-65">Empty folder</div>
              ) : (
                entries.map((entry) => (
                  <div
                    key={entry.relPath}
                    onClick={() => void handleOpenFile(entry)}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition ${
                      selectedFile === entry.relPath
                        ? 'bg-white/12 font-semibold'
                        : 'hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {entry.isDir ? (
                        <Folder className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                      ) : (
                        <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      )}
                      <span className="truncate">{entry.name}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!entry.isDir && (
                        <span className="text-[10px] opacity-60">
                          {formatBytes(entry.sizeBytes)}
                        </span>
                      )}
                      {onInsertReference && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onInsertReference(`\`${entry.relPath}\` `);
                          }}
                          title="Insert relative path into chat prompt"
                          className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded bg-white/10 text-[10px] cursor-pointer"
                        >
                          @
                        </button>
                      )}
                      {!isReadOnly && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteEntry(entry);
                          }}
                          title="Delete inside folder"
                          className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-500/25 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>

        {/* File Preview / Editor */}
        <div
          className="flex-1 min-h-0 rounded-2xl border aero-glass flex flex-col overflow-hidden"
          style={{ borderColor: 'var(--glass-border)' }}
        >
          {selectedFile ? (
            <>
              <div
                className="px-3 py-2 border-b flex items-center justify-between gap-2 text-xs shrink-0"
                style={{ borderColor: 'var(--glass-border)' }}
              >
                <span className="font-mono truncate font-semibold">{selectedFile}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onInsertReference && (
                    <button
                      onClick={() =>
                        onInsertReference(`Inspect and help with \`${selectedFile}\`: `)
                      }
                      className="px-2 py-1 rounded-lg text-[11px] border hover:bg-white/10 cursor-pointer"
                      style={{ borderColor: 'var(--glass-border)' }}
                    >
                      Ask AI
                    </button>
                  )}
                  {!isReadOnly && !editing && editorUndo?.workspace === settings.workspaceDir && editorUndo.path === selectedFile && (
                    <button onClick={() => void handleUndoEditorSave()} disabled={saving} className="px-2 py-1 rounded-lg text-[11px] border cursor-pointer" style={{ borderColor: 'var(--glass-border)' }} title="Only the last editor save in this panel can be undone">
                      Undo editor save
                    </button>
                  )}
                  {!isReadOnly && !editing && (
                    <button
                      onClick={() => void handleStartEdit()}
                      className="px-2 py-1 rounded-lg text-[11px] border hover:bg-white/10 flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--glass-border)' }}
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  )}
                  {editing && (
                    <button
                      onClick={() => {
                        if (editDraft === editOriginal || window.confirm('Discard unsaved edits?')) setEditing(false);
                      }}
                      disabled={saving}
                      className="px-2 py-1 rounded-lg text-[11px] border cursor-pointer"
                      style={{ borderColor: 'var(--glass-border)' }}
                    >
                      Cancel
                    </button>
                  )}
                  {editing && (
                    <button
                      onClick={() => void handleSaveEdit()}
                      disabled={saving}
                      className="px-2.5 py-1 rounded-lg text-[11px] aero-btn-primary flex items-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3 h-3" />
                      <span>{saving ? 'Saving…' : 'Save'}</span>
                    </button>
                  )}
                </div>
              </div>
              {editing ? (
                <>
                  <p className="px-3 pt-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Saving replaces the file and may not preserve all filesystem metadata. Keep a separate backup for important files.
                  </p>
                  <textarea
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    className="flex-1 w-full p-3 bg-transparent outline-none font-mono text-xs leading-relaxed resize-none"
                    style={{ color: 'var(--text-primary)' }}
                    aria-label="File contents"
                  />
                </>
              ) : (
                <pre
                  className="flex-1 p-3 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {fileContent}
                </pre>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-6 text-center text-xs opacity-65">
              Select any file inside your chosen folder to view or edit it, or ask the AI in Chat to search, read, create, or edit files inside this folder.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

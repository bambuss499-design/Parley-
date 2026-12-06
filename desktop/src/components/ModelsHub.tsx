import { useMemo, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  Brain,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  FolderOpen,
  HardDrive,
  Pause,
  Play,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { formatBytes, formatEta, formatMb } from '../api';
import type {
  CuratedModel,
  DiskSpaceInfo,
  DownloadProgressEvent,
  EngineStatus,
  HardwareProfile,
  LocalModelEntry,
} from '../types';

interface ModelsHubProps {
  modelDir: string;
  diskInfo: DiskSpaceInfo | null;
  curated: CuratedModel[];
  localModels: LocalModelEntry[];
  downloads: Record<string, DownloadProgressEvent>;
  engineStatus: EngineStatus;
  hardware: HardwareProfile | null;
  onChangeModelDir: (newDir: string) => Promise<void>;
  onOpenFolder: () => Promise<void>;
  onImportGguf: (
    modelPath: string,
    mmprojPath: string | null,
    copyIntoDir: boolean
  ) => Promise<void>;
  onStartDownload: (m: CuratedModel) => Promise<void>;
  onCancelDownload: (modelId: string) => Promise<void>;
  onLoadModel: (m: LocalModelEntry) => Promise<void>;
  onUnloadModel: () => Promise<void>;
  onDeleteModel: (m: LocalModelEntry) => Promise<void>;
}

type CatalogFilter = 'all' | 'vision' | 'thinking' | '4b' | 'heavy';

export function ModelsHub({
  modelDir,
  diskInfo,
  curated,
  localModels,
  downloads,
  engineStatus,
  hardware,
  onChangeModelDir,
  onOpenFolder,
  onImportGguf,
  onStartDownload,
  onCancelDownload,
  onLoadModel,
  onUnloadModel,
  onDeleteModel,
}: ModelsHubProps) {
  const [filter, setFilter] = useState<CatalogFilter>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copyOnImport, setCopyOnImport] = useState(false);

  const filteredCatalog = useMemo(() => {
    return curated.filter((m) => {
      if (filter === 'vision') return m.supportsVision;
      if (filter === 'thinking') return m.supportsThinking;
      if (filter === '4b')
        return m.paramsLabel === '4B' || m.paramsLabel === '2B';
      if (filter === 'heavy')
        return m.paramsLabel === '8B' || m.paramsLabel === '12B';
      return true;
    });
  }, [curated, filter]);

  const handleBrowseFolder = async () => {
    const selected = await open({
      directory: true,
      multiple: false,
      defaultPath: modelDir || undefined,
      title: 'Choose Folder Where Parley Stores & Downloads GGUF Models',
    });
    if (typeof selected === 'string' && selected.trim()) {
      await onChangeModelDir(selected);
    }
  };

  const handlePickExternalGguf = async () => {
    const picked = await open({
      multiple: false,
      title: 'Select Local .gguf Model File',
      filters: [{ name: 'GGUF Model', extensions: ['gguf'] }],
    });
    if (typeof picked !== 'string' || !picked) return;

    let mmproj: string | null = null;
    if (/vl|vision|gemma-3/i.test(picked)) {
      const pickedMm = await open({
        multiple: false,
        title: 'Optional: Select Matching mmproj .gguf Vision Projector (or Cancel to skip)',
        filters: [{ name: 'GGUF Vision Projector', extensions: ['gguf'] }],
      });
      if (typeof pickedMm === 'string' && pickedMm) {
        mmproj = pickedMm;
      }
    }
    await onImportGguf(picked, mmproj, copyOnImport);
  };

  const freePct =
    diskInfo && diskInfo.totalBytes > 0
      ? Math.round(
          ((diskInfo.totalBytes - diskInfo.availableBytes) /
            diskInfo.totalBytes) *
            100
        )
      : 0;

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
      {/* Header & Storage Folder Banner */}
      <div
        className="rounded-3xl p-5 border aero-glass-elevated aero-gloss space-y-4"
        style={{ borderColor: 'var(--glass-border-strong)' }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <HardDrive className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
              <h1 className="text-lg font-bold tracking-tight">
                Model Install Folder & Storage Control
              </h1>
            </div>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Choose any drive or directory on your PC (like a secondary SSD or D:\AI\Models). All downloaded GGUFs go directly here — pause & resume anytime.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleBrowseFolder}
              className="px-3.5 py-2 rounded-xl text-xs aero-btn-primary flex items-center gap-2 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Change Install Folder…</span>
            </button>

            <button
              onClick={onOpenFolder}
              className="px-3 py-2 rounded-xl text-xs border hover:bg-white/10 transition flex items-center gap-1.5 cursor-pointer"
              style={{
                borderColor: 'var(--glass-border)',
                color: 'var(--text-primary)',
                background: 'var(--glass-bg-soft)',
              }}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Folder</span>
            </button>

            <button
              onClick={handlePickExternalGguf}
              className="px-3 py-2 rounded-xl text-xs border hover:bg-white/10 transition flex items-center gap-1.5 cursor-pointer"
              style={{
                borderColor: 'var(--glass-border)',
                color: 'var(--accent-secondary)',
                background: 'var(--glass-bg-soft)',
              }}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Import Existing .gguf…</span>
            </button>
          </div>
        </div>

        {/* Current Path + Disk Space Bar */}
        <div
          className="p-3.5 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-4"
          style={{
            borderColor: 'var(--glass-border)',
            background: 'var(--glass-bg-soft)',
          }}
        >
          <div className="min-w-0 space-y-1">
            <div className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: 'var(--text-muted)' }}>
              Active Model Directory
            </div>
            <div
              className="text-xs font-mono truncate select-text"
              style={{ color: 'var(--text-primary)' }}
              title={modelDir}
            >
              {modelDir}
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] pt-1 cursor-pointer select-none" style={{ color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={copyOnImport}
                onChange={(e) => setCopyOnImport(e.target.checked)}
                className="accent-cyan-400"
              />
              <span>Copy imported .gguf files into this folder (unchecked = link in-place)</span>
            </label>
          </div>

          {diskInfo && diskInfo.totalBytes > 0 && (
            <div className="w-full md:w-64 shrink-0 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold" style={{ color: 'var(--accent-secondary)' }}>
                  {formatBytes(diskInfo.availableBytes)} free
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  of {formatBytes(diskInfo.totalBytes)} ({diskInfo.mountPoint})
                </span>
              </div>
              <div className="h-2 rounded-full overflow-hidden bg-black/30">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(4, freePct))}%`,
                    background: 'var(--accent-gradient)',
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Installed Models Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
            <Cpu className="w-4 h-4" style={{ color: 'var(--accent-secondary)' }} />
            <span>Installed in Active Folder ({localModels.length})</span>
          </h2>
          {hardware && (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {hardware.summary}
            </span>
          )}
        </div>

        {localModels.length === 0 ? (
          <div
            className="rounded-2xl p-6 border text-center text-xs space-y-1 aero-glass"
            style={{
              borderColor: 'var(--glass-border)',
              color: 'var(--text-secondary)',
            }}
          >
            <div className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
              No .gguf models detected in this folder yet
            </div>
            <div>
              Download one of the curated unrestricted PC models below, or click{' '}
              <span className="font-semibold">Change Install Folder…</span> to point Parley at your existing GGUF library.
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {localModels.map((m) => {
              const isLoaded =
                engineStatus.modelPath === m.modelPath &&
                engineStatus.phase === 'ready';
              const isLoading =
                engineStatus.modelPath === m.modelPath &&
                engineStatus.phase === 'loading';

              return (
                <div
                  key={m.id}
                  className="rounded-2xl p-4 border aero-glass aero-gloss flex flex-col justify-between gap-3"
                  style={{
                    borderColor: isLoaded
                      ? 'var(--glass-border-strong)'
                      : 'var(--glass-border)',
                  }}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate flex items-center gap-1.5">
                          <span>{m.name}</span>
                          {isLoaded && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          )}
                        </div>
                        <div
                          className="text-[11px] font-mono truncate opacity-70"
                          title={m.modelPath}
                        >
                          {m.modelPath.split(/[\\/]/).pop()}
                        </div>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 border"
                        style={{
                          borderColor: 'var(--glass-border)',
                          background: 'var(--glass-bg-soft)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        {formatBytes(m.sizeBytes + m.mmprojSizeBytes)}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {m.hasVision && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
                          <Eye className="w-3 h-3" /> Vision Ready
                        </span>
                      )}
                      {m.supportsThinking && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                          <Brain className="w-3 h-3" /> Deep Think
                        </span>
                      )}
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px]"
                        style={{
                          background: 'var(--glass-bg-soft)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {m.fitNote}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {isLoaded ? (
                      <button
                        onClick={onUnloadModel}
                        className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 transition cursor-pointer"
                      >
                        Active · Click to Eject
                      </button>
                    ) : (
                      <button
                        onClick={() => onLoadModel(m)}
                        disabled={isLoading}
                        className="flex-1 py-2 px-3 rounded-xl text-xs aero-btn-primary flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{isLoading ? 'Loading…' : 'Load Model'}</span>
                      </button>
                    )}

                    {confirmDeleteId === m.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={async () => {
                            setConfirmDeleteId(null);
                            await onDeleteModel(m);
                          }}
                          className="px-2.5 py-2 rounded-xl text-xs bg-rose-500 text-white font-semibold cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-2 rounded-xl text-xs hover:bg-white/10 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(m.id)}
                        title="Delete GGUF from disk"
                        className="p-2 rounded-xl border hover:bg-rose-500/20 hover:text-rose-300 transition cursor-pointer"
                        style={{
                          borderColor: 'var(--glass-border)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Curated Desktop Abliterated Catalog */}
      <section className="space-y-3 pb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2
            className="text-sm font-bold uppercase tracking-wider flex items-center gap-2"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Sparkles className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <span>Curated Abliterated PC Catalog (Tuned for GTX 1050 2GB + 16GB RAM)</span>
          </h2>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All (7)'],
                ['4b', 'Sweet Spot 2B–4B'],
                ['heavy', 'Heavy 8B–12B'],
                ['vision', 'Vision'],
                ['thinking', 'Thinking'],
              ] as [CatalogFilter, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setFilter(id)}
                className={`px-2.5 py-1 rounded-full text-xs border transition cursor-pointer ${
                  filter === id ? 'aero-btn-primary border-transparent' : 'hover:bg-white/10'
                }`}
                style={
                  filter === id
                    ? undefined
                    : {
                        borderColor: 'var(--glass-border)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredCatalog.map((m) => {
            const installed = localModels.find(
              (lm) =>
                lm.curatedId === m.id ||
                lm.modelPath.toLowerCase().endsWith(m.modelFilename.toLowerCase())
            );
            const dl = downloads[m.id];
            const isDownloading = dl?.stage === 'downloading';
            const totalSizeMb = m.modelSizeMb + m.mmprojSizeMb;
            const notEnoughDisk =
              diskInfo &&
              diskInfo.availableBytes > 0 &&
              totalSizeMb * 1024 * 1024 > diskInfo.availableBytes;

            return (
              <div
                key={m.id}
                className="rounded-2xl p-4 border aero-glass aero-gloss flex flex-col justify-between gap-3.5"
                style={{ borderColor: 'var(--glass-border)' }}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-base">{m.name}</span>
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                          style={{
                            borderColor: 'var(--glass-border-strong)',
                            background: 'var(--glass-bg-soft)',
                            color: 'var(--accent-primary)',
                          }}
                        >
                          {m.badge}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {m.tagline}
                      </p>
                    </div>
                  </div>

                  {/* Specs Chips */}
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span
                      className="px-2 py-0.5 rounded-md font-semibold"
                      style={{ background: 'var(--glass-bg-soft)' }}
                    >
                      {m.paramsLabel} · {m.quant}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded-md"
                      style={{
                        background: 'var(--glass-bg-soft)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Disk: {formatMb(totalSizeMb)}
                      {m.mmprojSizeMb > 0 ? ' (incl. Vision)' : ''}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded-md"
                      style={{
                        background: 'var(--glass-bg-soft)',
                        color: 'var(--accent-secondary)',
                      }}
                    >
                      ~{m.ramEstimateGb.toFixed(1)} GB RAM
                    </span>
                    {m.supportsVision && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300">
                        <Eye className="w-3 h-3" /> Vision
                      </span>
                    )}
                    {m.supportsThinking && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300">
                        <Brain className="w-3 h-3" /> Reasoning
                      </span>
                    )}
                  </div>

                  {/* GTX 1050 Optimization Explanation */}
                  <div
                    className="px-3 py-2 rounded-xl border text-[11px] flex items-center gap-2"
                    style={{
                      borderColor: 'var(--glass-border)',
                      background: 'var(--glass-bg-soft)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Zap className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    <span>{m.gtx1050Fit}</span>
                  </div>
                </div>

                {/* Progress Bar or Action Button */}
                {isDownloading && dl ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-medium">
                        {dl.filename}
                      </span>
                      <span className="font-semibold shrink-0" style={{ color: 'var(--accent-primary)' }}>
                        {Math.round(dl.progress * 100)}% · {dl.speedMbps.toFixed(1)} MB/s · ETA{' '}
                        {formatEta(dl.etaSeconds)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full overflow-hidden bg-black/35">
                      <div
                        className="h-full rounded-full transition-all duration-150"
                        style={{
                          width: `${Math.max(3, dl.progress * 100)}%`,
                          background: 'var(--accent-gradient)',
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      <span>
                        {formatBytes(dl.downloadedBytes)} /{' '}
                        {dl.totalBytes > 0 ? formatBytes(dl.totalBytes) : '…'}
                      </span>
                      <button
                        onClick={() => onCancelDownload(m.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                      >
                        <Pause className="w-3 h-3" /> Pause Download
                      </button>
                    </div>
                  </div>
                ) : installed ? (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onLoadModel(installed)}
                      className="flex-1 py-2 px-3 rounded-xl text-xs aero-btn-primary flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>
                        {engineStatus.modelPath === installed.modelPath &&
                        engineStatus.phase === 'ready'
                          ? 'Currently Loaded · Ready'
                          : 'Load Downloaded Model'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    {dl?.stage === 'error' && (
                      <div className="text-[11px] text-rose-300 truncate">
                        {dl.message}
                      </div>
                    )}
                    {dl?.stage === 'cancelled' && (
                      <div className="text-[11px] text-amber-300">
                        Paused — click Download to resume cleanly from where you left off.
                      </div>
                    )}
                    <button
                      onClick={() => onStartDownload(m)}
                      disabled={Boolean(notEnoughDisk)}
                      className="w-full py-2.5 px-3 rounded-xl text-xs aero-btn-primary flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {notEnoughDisk
                          ? `Need ${formatMb(totalSizeMb)} free in folder`
                          : dl?.stage === 'cancelled'
                          ? `Resume Download (${formatMb(totalSizeMb)})`
                          : `Download to Folder (${formatMb(totalSizeMb)})`}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

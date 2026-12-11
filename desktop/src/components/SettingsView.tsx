import { DEFAULT_CHAT_KEY, getDefaultChatKind, type ChatKind } from '../chatDefaults';
import { useEffect, useState } from 'react';
import {
  Cpu,
  FolderLock,
  Gauge,
  Globe,
  HardDrive,
  Palette,
  RefreshCw,
  RotateCcw,
  Terminal,
  Volume2,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { DEFAULT_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS, MIN_OUTPUT_TOKENS } from '../outputBudget';
import { API_PERSONALITY_KEY, BEHAVIOR_GLOBAL, behaviorOverrideKey, composeApiSystemPrompt, personalityEnabled } from '../behavior';
import { DEFAULT_AUTOPILOT_LIMITS, type AutopilotLimits } from '../autopilot';
import { CallsPairingPanel } from './CallsPairingPanel';
import { mechanicalKeysEnabled, setMechanicalKeys, subscribeMechanicalKeys } from '../mechanicalKeys';
import { particlesLevel, setParticles, setThemeSong, themeSongEnabled, type ParticleLevel } from '../spaceSettings';
import { BUDGET_EVENT, loadBudget, saveBudget, type ChatBudget } from '../chatBudget';
import { saveRouting, type RoutingConfig, type RouteTier } from '../smartRouting';
import { CLOUD_PROVIDERS, cloudProvider as getCloudProvider } from '../cloudProviders';
import {
  AERO_THEMES,
  type AppSettings,
  type Conversation,
  type EngineStatus,
  type HardwareProfile,
} from '../types';

interface SettingsViewProps {
  arenaModel: string;
  cloudProvider: string;
  onSelectCloudProvider: (provider: string) => void;
  onSelectArenaModel: (model: string) => void;
  onNewArenaApiChat: () => void;
  awayInviteStatus: string;
  onArmAwayInvitation: () => void;
  onDisarmAwayInvitation: () => void;
  autoRunning: boolean;
  autoStatus: string;
  onStartAutopilot: (prompt: string, limits: AutopilotLimits, away: boolean) => void;
  onStopAutopilot: () => void;
  conversation: Conversation | null;
  personalityPrompt: string;
  settings: AppSettings;
  hardware: HardwareProfile | null;
  engineStatus: EngineStatus;
  ttsVoices: string[];
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  routingConfig: RoutingConfig;
  onUpdateRouting: (config: RoutingConfig) => void;
  onRefreshHardware: () => Promise<void>;
  onReloadActiveModel: () => Promise<void>;
  onTestVoice: (text: string, rate: number, pitch: number) => void;
}

const PROFILES: {
  id: AppSettings['performanceProfile'];
  title: string;
  desc: string;
}[] = [
  {
    id: 'auto',
    title: 'Smart Hybrid Auto (Recommended)',
    desc: 'Fits max layers in GTX 1050 2GB VRAM (--fit-target 320) + puts KV cache & overflow cleanly in 16 GB DDR4.',
  },
  {
    id: 'max_vram',
    title: 'Max VRAM Speed',
    desc: 'Tighter 220 MiB VRAM headroom — squeezes extra GPU layers for maximum tokens/sec when few apps are open.',
  },
  {
    id: 'ram_hybrid',
    title: '16 GB RAM Safe Hybrid',
    desc: 'Reserves 440 MiB VRAM for games/browsers/multi-monitor while running stable GPU+DDR4 hybrid.',
  },
  {
    id: 'cpu_only',
    title: 'Pure AVX2 CPU Mode',
    desc: 'Bypasses VRAM completely (-ngl 0) and runs purely on CPU threads + 16 GB DDR4 RAM.',
  },
];

export function SettingsView({
  arenaModel,
  cloudProvider,
  onSelectCloudProvider,
  onSelectArenaModel,
  onNewArenaApiChat,
  awayInviteStatus,
  onArmAwayInvitation,
  onDisarmAwayInvitation,
  autoRunning,
  autoStatus,
  onStartAutopilot,
  onStopAutopilot,
  conversation,
  personalityPrompt,
  settings,
  hardware,
  engineStatus,
  ttsVoices,
  onUpdateSettings,
  onRefreshHardware,
  onReloadActiveModel,
  onTestVoice,
  routingConfig,
  onUpdateRouting,
}: SettingsViewProps) {
  const [category, setCategory] = useState<'general' | 'workspace' | 'hardware' | 'appearance' | 'calls' | 'automation'>('general');
  const [defaultChat, setDefaultChat] = useState<ChatKind>(getDefaultChatKind);
  const [autoAway, setAutoAway] = useState(false);
  const [autoPrompt, setAutoPrompt] = useState('Continue the previous task. If it is complete, say what remains or state that it is complete.');
  const [autoLimits, setAutoLimits] = useState<AutopilotLimits>({ ...DEFAULT_AUTOPILOT_LIMITS });
  const [apiPersonality, setApiPersonality] = useState(personalityEnabled);
  const [behavior, setBehavior] = useState(() => localStorage.getItem(BEHAVIOR_GLOBAL) ?? '');
  const [override, setOverride] = useState<string | null>(null);
  useEffect(() => { setOverride(conversation ? localStorage.getItem(behaviorOverrideKey(conversation.id)) : null); }, [conversation?.id]);
  const [commandReference, setCommandReference] = useState('');
  const [cloudKey, setCloudKey] = useState('');
  const [cloudModels, setCloudModels] = useState<string[]>([]);
  const [cloudNotice, setCloudNotice] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);
  const [providerId, setProviderId] = useState(cloudProvider);
  const [providerStatuses, setProviderStatuses] = useState<{ id: string; configured: boolean }[]>([]);
  const [keysOn, setKeysOn] = useState(mechanicalKeysEnabled);
  const [spaceMusicOn, setSpaceMusicOn] = useState(themeSongEnabled);
  const [particles, setParticleLevel] = useState<ParticleLevel>(particlesLevel);
  const [budget, setBudgetState] = useState<ChatBudget>(loadBudget);
  useEffect(() => {
    const sync = () => setBudgetState(loadBudget());
    window.addEventListener(BUDGET_EVENT, sync);
    return () => window.removeEventListener(BUDGET_EVENT, sync);
  }, []);
  const patchBudget = (next: Partial<ChatBudget>) => {
    const merged = { ...budget, ...next };
    saveBudget(merged);
    setBudgetState(loadBudget());
  };
  const cloudMeta = getCloudProvider(providerId);
  useEffect(() => subscribeMechanicalKeys(() => setKeysOn(mechanicalKeysEnabled())), []);
  useEffect(() => { if (category === 'general') void api.providerStatus().then(setProviderStatuses).catch(() => setProviderStatuses([])); }, [category, cloudNotice]);
  useEffect(() => { setProviderId(cloudProvider); }, [cloudProvider]);
  useEffect(() => { setCloudModels([]); setCloudNotice(''); }, [providerId]);
  const [logs, setLogs] = useState<string[]>([]);
  const [showLogs, setShowLogs] = useState(false);

  const loadLogs = async () => {
    try {
      const l = await api.getEngineLogs();
      setLogs(l);
    } catch {
      // ignore
    }
  };

  useEffect(() => { void api.getCommandReference().then(setCommandReference).catch(() => setCommandReference('Command reference unavailable. Restart the app.')); }, []);

  useEffect(() => {
    if (showLogs) {
      loadLogs();
    }
  }, [showLogs]);

  const patch = (partial: Partial<AppSettings>) => {
    void onUpdateSettings({ ...settings, ...partial });
  };

  const vramTotal = hardware?.gpuVramTotalMb ?? 0;
  const vramUsed =
    hardware?.gpuVramTotalMb && hardware?.gpuVramFreeMb !== null
      ? hardware.gpuVramTotalMb - hardware.gpuVramFreeMb
      : 0;

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 pb-10">
      <header className="settings-header"><p>PARLEY PREFERENCES</p><h1>Settings</h1><span>Choose what to configure, without losing your place.</span></header>
      <nav className="settings-categories" aria-label="Settings categories">{([['general','General & AI'],['workspace','Workspace'],['hardware','Local model'],['appearance','Appearance & voice'],['calls','Phone pairing'],['automation','Automation']] as const).map(([id, label]) => <button key={id} aria-pressed={category === id} onClick={() => setCategory(id)}>{label}</button>)}</nav>
      <div hidden={category !== 'calls'} className="space-y-6">
      <CallsPairingPanel />
      <div className="space-y-2 rounded-lg border p-4" style={{borderColor:'var(--glass-border)'}}>
        <h3 className="font-semibold">Ten-minute away invitation (experimental)</h3>
        <p className="text-xs">Arm for the current chat. After ten minutes of Windows inactivity, send one invitation to the connected phone. Enable background listening on the phone for a notification; accepting opens a speech conversation, not a cellular call. Idle detection is approximate and delivery is not guaranteed.</p>
        <p className="text-xs" role="status">{awayInviteStatus}</p>
        <div className="flex gap-2"><button className="rounded-lg border px-3 py-2" onClick={onArmAwayInvitation}>Arm for this chat</button><button className="rounded-lg border px-3 py-2" onClick={onDisarmAwayInvitation}>Disarm</button></div>
      </div>
      </div><div hidden={category !== 'automation'} className="space-y-6">
      <section className="rounded-xl p-5 border space-y-3" style={{borderColor:'var(--line)', background:'var(--surface)'}}>
        <h2 className="text-lg font-semibold">Read-only autopilot</h2>
        <p className="text-sm" style={{color:'var(--fg-2)'}}>Explicitly start repeated prompts in the current local or Arena API chat, at most once a minute. Folder tools are forced read-only for these turns. The app must remain open; API usage may incur charges. This does not provide background calls or undo.</p>
        <label htmlFor="auto-instructions" className="block text-sm">Instructions for each turn</label>
        <textarea id="auto-instructions" maxLength={4000} disabled={autoRunning} value={autoPrompt} onChange={event => setAutoPrompt(event.target.value)} rows={3} className="w-full rounded-lg border p-2" style={{borderColor:'var(--line)', background:'var(--sunk)', color:'var(--fg)'}} />
        <div className="flex flex-wrap gap-3">
          {([['maxTurns', 'Turns', 40], ['maxMinutes', 'Minutes', 120], ['maxErrors', 'Errors', 3]] as const).map(([key, label, max]) => <label key={key} className="text-sm">{label}<input type="number" min={1} max={max} disabled={autoRunning} value={autoLimits[key]} onChange={event => setAutoLimits(prev => ({ ...prev, [key]: Number(event.target.value) }))} className="ml-2 w-20 rounded-lg border p-2" style={{borderColor:'var(--line)', background:'var(--sunk)', color:'var(--fg)'}} /></label>)}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={autoAway} disabled={autoRunning} onChange={event => setAutoAway(event.target.checked)} /> Wait for one minute of Windows inactivity; stop when activity resumes</label>
        <p className="text-xs" style={{color:'var(--fg-3)'}}>Idle detection is approximate and checked every ten seconds. It does not make or receive calls.</p>
        {autoRunning ? <button onClick={onStopAutopilot} className="rounded-lg border px-3 py-2">Stop autopilot</button> : <button onClick={() => onStartAutopilot(autoPrompt, autoLimits, autoAway)} className="rounded-lg border px-3 py-2">Start autopilot</button>}
        <p role="status" className="text-sm">{autoStatus}</p>
      </section>
      </div><div hidden={category !== 'general'} className="space-y-6">
      <section
        className="rounded-xl p-5 border aero-glass space-y-4"
        style={{ borderColor: 'var(--glass-border)' }}
      >
        <h2 className="text-lg font-semibold">Answer length</h2>
          <label className="space-y-1.5">
            <div className="flex justify-between items-center gap-3">
              <span>Max output tokens</span>
              <input
                type="number"
                min={MIN_OUTPUT_TOKENS}
                max={MAX_OUTPUT_TOKENS}
                step={128}
                value={settings.maxTokens}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (Number.isFinite(next)) patch({ maxTokens: Math.min(MAX_OUTPUT_TOKENS, Math.max(MIN_OUTPUT_TOKENS, Math.round(next))) });
                }}
                aria-label="Exact maximum generation tokens"
                className="w-28 px-2 py-1 rounded-lg border bg-[var(--sunk)] text-right font-semibold"
                style={{ borderColor: 'var(--glass-border)', color: 'var(--accent-primary)' }}
              />
            </div>
            <input
              type="range"
              min={MIN_OUTPUT_TOKENS}
              max={MAX_OUTPUT_TOKENS}
              step={128}
              value={settings.maxTokens}
              onChange={(e) => patch({ maxTokens: Number(e.target.value) })}
              className="w-full accent-[var(--accent)]"
            />
            <span className="block text-xs" style={{ color: 'var(--fg-2)' }}>
              Type any exact limit (1,024–131,072) or drag. This is the ceiling on one reply, and it applies to every chat, cloud or local. Your provider may cap it lower, and bills per token actually generated. Parley keeps asking the model to continue a cut-off reply, so a long answer finishes instead of stopping. Raise it if long answers are being cut off.
            </span>
            {settings.maxTokens < DEFAULT_OUTPUT_TOKENS && (
              <button
                type="button"
                onClick={() => patch({ maxTokens: DEFAULT_OUTPUT_TOKENS })}
                className="text-xs px-2 py-1 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--glass-border)', color: 'var(--accent-primary)' }}
              >
                Raise to {DEFAULT_OUTPUT_TOKENS.toLocaleString()} (recommended for building)
              </button>
            )}
          </label>
      </section>

      <section className="rounded-xl p-5 border space-y-3" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}>
        <h2 className="text-lg font-semibold">New chats</h2>
        <p className="text-sm" style={{color:'var(--fg-2)'}}>The New chat button and Ctrl+N use this provider. Existing chats keep their current provider.</p>
        <label className="block text-sm">Default provider <select value={defaultChat} onChange={event => { const kind = event.target.value as ChatKind; setDefaultChat(kind); localStorage.setItem(DEFAULT_CHAT_KEY, kind); }} className="block w-full rounded-lg border p-2 mt-2" style={{borderColor:'var(--line)', background:'var(--sunk)', color:'var(--fg)'}}><option value="arena_api">Cloud API (Arena, OpenAI, Anthropic, …)</option><option value="local">Local model</option><option value="arena_agent">Arena browser Agent bridge</option></select></label>
      </section>
      <section className="rounded-xl p-5 border space-y-3" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}>
        <h2 className="text-lg font-semibold">AI providers</h2>
        <p className="text-sm" style={{ color: 'var(--fg-2)' }}>Arena is the default. You can also use your own OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, DeepSeek, xAI, Mistral or Together key. Each provider has its own key, models and billing; Parley never shares one key with another provider. Keys are stored in Windows Credential Manager and never in the database.</p>
        <label className="block text-sm">Provider
          <select value={providerId} onChange={event => { setProviderId(event.target.value); onSelectCloudProvider(event.target.value); }} className="block w-full rounded-lg border p-2 mt-2" style={{ borderColor: 'var(--line)', background: 'var(--sunk)', color: 'var(--fg)' }}>
            {CLOUD_PROVIDERS.map(provider => <option value={provider.id} key={provider.id}>{provider.label}{providerStatuses.find(status => status.id === provider.id)?.configured ? ' — key saved' : ''}</option>)}
          </select>
        </label>
        <p className="text-xs" style={{ color: 'var(--fg-3)' }}>{cloudMeta.hint} <a href={cloudMeta.keyUrl} target="_blank" rel="noopener noreferrer" className="underline">Get a key</a></p>
        <label className="block text-sm" htmlFor="cloud-model">Model ID</label>
        <input id="cloud-model" list="cloud-models" value={arenaModel} onChange={event => onSelectArenaModel(event.target.value)} placeholder={cloudMeta.fallbackModels[0]} className="w-full rounded-lg border p-2" style={{ borderColor: 'var(--line)', background: 'var(--sunk)', color: 'var(--fg)' }} />
        <datalist id="cloud-models">{cloudModels.map(id => <option key={id} value={id} />)}</datalist>
        <label className="block text-sm" htmlFor="cloud-api-key">{cloudMeta.keyHint}</label>
        <input id="cloud-api-key" type="password" autoComplete="off" value={cloudKey} onChange={event => setCloudKey(event.target.value)} className="w-full rounded-lg border p-2" style={{ borderColor: 'var(--line)', background: 'var(--sunk)', color: 'var(--fg)' }} />
        <div className="flex flex-wrap gap-2">
          <button disabled={cloudBusy || !cloudKey.trim()} onClick={async () => { setCloudBusy(true); try { await api.saveProviderKey(providerId, cloudKey); setCloudKey(''); setCloudNotice('Key saved for ' + cloudMeta.label + '.'); } catch (error) { setCloudNotice(String(error)); } finally { setCloudBusy(false); } }} className="rounded-lg border px-3 py-2">Save key</button>
          <button disabled={cloudBusy} onClick={async () => { setCloudBusy(true); try { setCloudModels(await api.listProviderModels(providerId)); setCloudNotice('Key accepted. Choose a model below.'); } catch (error) { setCloudModels(cloudMeta.fallbackModels); setCloudNotice(String(error)); } finally { setCloudBusy(false); } }} className="rounded-lg border px-3 py-2">Test connection</button>
          <button disabled={cloudBusy || !arenaModel.trim()} onClick={async () => { setCloudBusy(true); setCloudNotice('Sending a short test message to ' + cloudMeta.label + '…'); try { setCloudNotice(await api.testProviderChat(providerId, arenaModel)); } catch (error) { setCloudNotice(String(error)); } finally { setCloudBusy(false); } }} className="rounded-lg border px-3 py-2">Test chat request</button>
          <button disabled={cloudBusy} onClick={async () => { setCloudBusy(true); try { await api.deleteProviderKey(providerId); setCloudKey(''); setCloudModels([]); setCloudNotice('Key removed for ' + cloudMeta.label + '.'); } catch (error) { setCloudNotice(String(error)); } finally { setCloudBusy(false); } }} className="rounded-lg border px-3 py-2">Remove key</button>
        </div>
        {cloudNotice && <p role="status" className="text-sm">{cloudNotice}</p>}
        {cloudModels.length > 0 && <label className="block text-sm">Available models
          <select value={cloudModels.includes(arenaModel) ? arenaModel : ''} onChange={event => onSelectArenaModel(event.target.value)} className="w-full rounded-lg border p-2 mt-1" style={{ borderColor: 'var(--line)', background: 'var(--sunk)', color: 'var(--fg)' }}>
            <option value="" disabled>Select an available model</option>
            {cloudModels.map(id => <option key={id} value={id}>{id}</option>)}
          </select></label>}
        <p className="text-xs" style={{ color: 'var(--fg-3)' }}>Test chat sends a fixed two-word prompt and may incur charges. Cloud requests send messages, attachments and requested workspace files to the selected provider.</p>
        <button onClick={onNewArenaApiChat} className="rounded-lg px-4 py-2 text-sm aero-btn-primary">Open new cloud chat</button>
      </section>
      <section className="rounded-xl p-5 border space-y-3" style={{borderColor:'var(--line)', background:'var(--surface)'}}>
        <h2 className="text-lg font-semibold">Smart routing</h2>
        <p className="text-sm" style={{color:'var(--fg-2)'}}>Off by default. Parley can send easy requests to a cheap model and hard work to a stronger one. The choice is made locally from message length, code, images, keywords and Team use; when a task is ambiguous, that single new message may be sent to your Cheap provider for a one-digit difficulty score. No history, files, personality, keys or Team context are included. A routed chat stays on its model until you pick another one.</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={routingConfig.enabled} onChange={event => { const next = { ...routingConfig, enabled: event.target.checked }; onUpdateRouting(next); saveRouting(next); }} /> Enable smart routing</label>
        <div className="space-y-2">
          {(['cheap', 'standard', 'strong'] as RouteTier[]).map(tier => {
            const target = routingConfig.tiers[tier];
            const meta = CLOUD_PROVIDERS.find(item => item.id === target.provider);
            return <div key={tier} className="grid grid-cols-1 sm:grid-cols-[90px_1fr_1fr] gap-2 items-center text-xs">
              <strong className="capitalize">{tier}</strong>
              <select aria-label={`${tier} routing provider`} value={target.provider} onChange={event => { const provider = event.target.value; const fallback = CLOUD_PROVIDERS.find(item => item.id === provider)?.fallbackModels[0] ?? ''; const next = { ...routingConfig, tiers: { ...routingConfig.tiers, [tier]: { provider, model: fallback } } }; onUpdateRouting(next); saveRouting(next); }} className="rounded-lg border p-2" style={{ borderColor: 'var(--line)', background: 'var(--sunk)', color: 'var(--fg)' }}>
                <option value="">Choose provider</option>
                {CLOUD_PROVIDERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <input aria-label={`${tier} routing model`} list={`route-models-${tier}`} value={target.model} placeholder={meta?.fallbackModels[0] ?? 'Model ID'} onChange={event => { const next = { ...routingConfig, tiers: { ...routingConfig.tiers, [tier]: { ...target, model: event.target.value } } }; onUpdateRouting(next); saveRouting(next); }} className="rounded-lg border p-2" style={{ borderColor: 'var(--line)', background: 'var(--sunk)', color: 'var(--fg)' }} />
              <datalist id={`route-models-${tier}`}>{(meta?.fallbackModels ?? []).map(id => <option key={id} value={id} />)}</datalist>
            </div>;
          })}
        </div>
        <p className="text-xs" style={{color:'var(--fg-3)'}}>Routing is only used for cloud chats. Local-only chats never send a classifier request. Prices are estimates from the model picker; your provider invoice is authoritative.</p>
      </section>
      <section className="rounded-xl p-5 border space-y-3" style={{borderColor:'var(--line)', background:'var(--surface)'}}>
        <h2 className="text-lg font-semibold">Behavior instructions</h2>
        <p className="text-sm" style={{color:'var(--fg-2)'}}>These instructions are sent to local and Arena API models and can be repeated. Do not put secrets here. Arena API chats do not use the local personality prompt unless you explicitly enable it below. The browser bridge does not support hidden instructions.</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={apiPersonality} onChange={event => { setApiPersonality(event.target.checked); localStorage.setItem(API_PERSONALITY_KEY, String(event.target.checked)); }} /> Use the selected personality prompt in cloud chats</label>
        <p className="text-xs" style={{color:'var(--fg-3)'}}>On by default. Turning this off keeps Parley's accurate model-identity instruction but removes the personality text from cloud requests. Existing chat history and custom instructions can still influence answers.</p>
        <label htmlFor="behavior-global" className="block text-sm">Default for local and API chats</label>
        <textarea id="behavior-global" maxLength={8000} value={behavior} onChange={event => { setBehavior(event.target.value); localStorage.setItem(BEHAVIOR_GLOBAL, event.target.value); }} rows={4} className="w-full rounded-lg border p-2" style={{borderColor:'var(--line)', background:'var(--sunk)', color:'var(--fg)'}} />
        {conversation && <>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={override !== null} onChange={event => { const value = event.target.checked ? behavior : null; setOverride(value); if (value === null) localStorage.removeItem(behaviorOverrideKey(conversation.id)); else localStorage.setItem(behaviorOverrideKey(conversation.id), value); }} /> Override for {conversation.title}</label>
          {override !== null && <textarea aria-label="Current chat behavior instructions" maxLength={8000} value={override} onChange={event => { setOverride(event.target.value); localStorage.setItem(behaviorOverrideKey(conversation.id), event.target.value); }} rows={4} className="w-full rounded-lg border p-2" style={{borderColor:'var(--line)', background:'var(--sunk)', color:'var(--fg)'}} />}
        </>}
        <details><summary>Preview for the current chat</summary><p className="text-xs" style={{color:'var(--fg-3)'}}>Additional tool instructions may be added by Parley when enabled.</p><pre className="whitespace-pre-wrap text-sm mt-2">{conversation?.kind === 'arena_api' ? composeApiSystemPrompt(personalityPrompt, conversation.id, apiPersonality) : [personalityPrompt.trim(), (override ?? behavior).trim()].filter(Boolean).join('\n\n') || 'No additional instructions.'}</pre></details>
      </section>
      </div><div hidden={category !== 'workspace'} className="space-y-6">
      <section className="rounded-xl p-5 border space-y-3" style={{borderColor:'var(--line)', background:'var(--surface)'}}>
        <h2 className="text-lg font-semibold">Text commands</h2>
        <p className="text-sm" style={{color:'var(--fg-2)'}}>Experimental. The model may request actions in the folder you chose. Read-only mode prevents changes. Results from files and the web can contain misleading instructions; review activity and confirm further actions in a new message.</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.commandProtocolEnabled} onChange={(e) => patch({commandProtocolEnabled:e.target.checked})} /> Enable text commands</label>
        <p className="text-xs" style={{color:'var(--fg-3)'}}>Arena API uses file commands automatically when a folder is connected; this switch controls the optional text protocol for local models. It does not disable native local model tools. Pre-change snapshots have no automatic undo, and filesystem checks can race other processes. Keep an independent backup.</p>
        <details><summary className="text-sm cursor-pointer">Command reference</summary><pre className="whitespace-pre-wrap text-xs mt-2" style={{color:'var(--fg-2)'}}>{commandReference}</pre></details>
      </section>
      </div><div hidden={category !== 'hardware'} className="space-y-6">
      {/* Hardware Telemetry */}
      <section
        className="rounded-xl p-5 border aero-glass-elevated aero-gloss space-y-4"
        style={{ borderColor: 'var(--glass-border-strong)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight flex items-center gap-2">
              <Cpu className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
              <span>Hardware Detection & GTX 1050 2GB Hybrid Tuner</span>
            </h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Real-time telemetry from your PC — automatically prevents Vulkan VRAM OOM while unlocking 4B–12B models via DDR4 RAM.
            </p>
          </div>
          <button
            onClick={onRefreshHardware}
            className="px-3 py-1.5 rounded-lg text-xs border hover:bg-[var(--sunk)] flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--glass-border)' }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Re-probe</span>
          </button>
        </div>

        {hardware && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div
              className="p-3.5 rounded-xl border space-y-1"
              style={{
                borderColor: 'var(--glass-border)',
                background: 'var(--glass-bg-soft)',
              }}
            >
              <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                Processor
              </div>
              <div className="font-semibold text-xs truncate" title={hardware.cpuBrand}>
                {hardware.cpuBrand}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--accent-secondary)' }}>
                {hardware.physicalCores} physical / {hardware.logicalCores} logical threads
              </div>
            </div>

            <div
              className="p-3.5 rounded-xl border space-y-1.5"
              style={{
                borderColor: 'var(--glass-border)',
                background: 'var(--glass-bg-soft)',
              }}
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
                  System Memory
                </span>
                <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>
                  {(hardware.availableRamMb / 1024).toFixed(1)} GB free
                </span>
              </div>
              <div className="font-semibold text-xs">
                {(hardware.totalRamMb / 1024).toFixed(1)} GB Total RAM
              </div>
              <div className="h-1 bg-[var(--sunk)] overflow-hidden">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.round(
                      ((hardware.totalRamMb - hardware.availableRamMb) /
                        Math.max(1, hardware.totalRamMb)) *
                        100
                    )}%`,
                    background: 'var(--accent-gradient)',
                  }}
                />
              </div>
            </div>

            <div
              className="p-3.5 rounded-xl border space-y-1.5"
              style={{
                borderColor: 'var(--glass-border)',
                background: 'var(--glass-bg-soft)',
              }}
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
                  Vulkan GPU
                </span>
                {hardware.gpuVramFreeMb !== null && (
                  <span className="font-semibold" style={{ color: 'var(--accent-secondary)' }}>
                    {hardware.gpuVramFreeMb} MB free
                  </span>
                )}
              </div>
              <div className="font-semibold text-xs truncate">
                {hardware.gpuName ?? 'No discrete GPU detected (CPU fallback)'}
              </div>
              {vramTotal > 0 ? (
                <div className="h-1 bg-[var(--sunk)] overflow-hidden">
                  <div
                    className="h-full"
                    style={{
                      width: `${Math.round((vramUsed / vramTotal) * 100)}%`,
                      background: 'var(--accent-gradient)',
                    }}
                  />
                </div>
              ) : (
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {hardware.vulkanAvailable ? 'Vulkan ready' : 'CPU AVX2 path'}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Performance Presets */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
            <Zap className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <span>Performance Profile</span>
          </h2>
          {engineStatus.modelPath && (
            <button
              onClick={onReloadActiveModel}
              className="px-3.5 py-1.5 rounded-lg text-xs aero-btn-primary flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Apply & Reload Active Model</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {PROFILES.map((p) => {
            const selected = settings.performanceProfile === p.id;
            return (
              <button
                key={p.id}
                onClick={() => patch({ performanceProfile: p.id })}
                className="text-left p-4 rounded-xl border aero-glass aero-gloss transition cursor-pointer space-y-1"
                style={{
                  borderColor: selected
                    ? 'var(--glass-border-strong)'
                    : 'var(--glass-border)',
                  background: selected
                    ? 'var(--glass-bg-elevated)'
                    : undefined,
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs">{p.title}</span>
                  {selected && (
                    <span
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded-sm"
                      style={{
                        background: 'var(--glass-bg-soft)',
                        color: 'var(--accent-primary)',
                      }}
                    >
                      Active
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {p.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Fine Engine Controls */}
      <section
        className="rounded-xl p-5 border aero-glass space-y-4"
        style={{ borderColor: 'var(--glass-border)' }}
      >
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Gauge className="w-4 h-4" style={{ color: 'var(--accent-secondary)' }} />
          <span>Advanced Engine Tuning</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span>GPU Offload Layers</span>
              <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>
                {settings.gpuLayers < 0 ? 'Auto-Fit (--fit on)' : `${settings.gpuLayers} layers`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => patch({ gpuLayers: -1 })}
                className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                  settings.gpuLayers < 0 ? 'aero-btn-primary border-transparent' : ''
                }`}
                style={{ borderColor: 'var(--glass-border)' }}
              >
                Auto
              </button>
              <input
                type="range"
                min={0}
                max={48}
                step={1}
                value={settings.gpuLayers < 0 ? 16 : settings.gpuLayers}
                onChange={(e) => patch({ gpuLayers: Number(e.target.value) })}
                className="flex-1 accent-[var(--accent)]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span>CPU Threads</span>
              <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>
                {settings.threads <= 0 ? 'Auto (Physical Cores)' : `${settings.threads} threads`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => patch({ threads: 0 })}
                className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                  settings.threads <= 0 ? 'aero-btn-primary border-transparent' : ''
                }`}
                style={{ borderColor: 'var(--glass-border)' }}
              >
                Auto
              </button>
              <input
                type="range"
                min={1}
                max={hardware?.logicalCores ?? 16}
                step={1}
                value={settings.threads <= 0 ? hardware?.physicalCores ?? 4 : settings.threads}
                onChange={(e) => patch({ threads: Number(e.target.value) })}
                className="flex-1 accent-[var(--accent)]"
              />
            </div>
          </div>

          <label className="space-y-1.5">
            <span>Context Window (RAM Budget)</span>
            <select
              value={settings.ctxSize}
              onChange={(e) => patch({ ctxSize: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border bg-[var(--sunk)] outline-none"
              style={{ borderColor: 'var(--glass-border)' }}
            >
              {[2048, 4096, 6144, 8192, 12288, 16384].map((c) => (
                <option key={c} value={c} className="bg-[var(--surface)]">
                  {c.toLocaleString()} tokens {c === 8192 ? '(Recommended for 16GB RAM)' : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5">
            <span>KV Cache Placement</span>
            <select
              value={settings.kvOffload}
              onChange={(e) =>
                patch({ kvOffload: e.target.value as AppSettings['kvOffload'] })
              }
              className="w-full px-3 py-2 rounded-lg border bg-[var(--sunk)] outline-none"
              style={{ borderColor: 'var(--glass-border)' }}
            >
              <option value="auto" className="bg-[var(--surface)]">
                Auto (DDR4 RAM on 2GB GPUs, VRAM on 6GB+ GPUs)
              </option>
              <option value="off" className="bg-[var(--surface)]">
                Force Keep in DDR4 RAM (--no-kv-offload)
              </option>
              <option value="on" className="bg-[var(--surface)]">
                Force Offload KV to GPU VRAM
              </option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span>Flash Attention</span>
            <select
              value={settings.flashAttn}
              onChange={(e) =>
                patch({ flashAttn: e.target.value as AppSettings['flashAttn'] })
              }
              className="w-full px-3 py-2 rounded-lg border bg-[var(--sunk)] outline-none"
              style={{ borderColor: 'var(--glass-border)' }}
            >
              <option value="auto" className="bg-[var(--surface)]">Auto (Recommended)</option>
              <option value="on" className="bg-[var(--surface)]">Always On</option>
              <option value="off" className="bg-[var(--surface)]">Off</option>
            </select>
          </label>


        </div>
      </section>

      </div><div hidden={category !== 'workspace'} className="space-y-6">
      {/* Capabilities: Internet & Single-Folder Access */}
      <section
        className="rounded-xl p-5 border aero-glass space-y-3"
        style={{ borderColor: 'var(--glass-border)' }}
      >
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Globe className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          <span>Internet & Single-Folder Permissions</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div
            className="p-3.5 rounded-xl border flex items-center justify-between gap-3"
            style={{
              borderColor: 'var(--glass-border)',
              background: 'var(--glass-bg-soft)',
            }}
          >
            <div>
              <div className="font-semibold">Live Internet Search & Fetch</div>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Lets local models search DuckDuckGo & fetch public pages safely (SSRF-guarded).
              </div>
            </div>
            <button
              onClick={() => patch({ internetEnabled: !settings.internetEnabled })}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                settings.internetEnabled ? 'aero-btn-primary' : 'border hover:bg-[var(--sunk)]'
              }`}
              style={!settings.internetEnabled ? { borderColor: 'var(--glass-border)' } : undefined}
            >
              {settings.internetEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div
            className="p-3.5 rounded-xl border flex items-center justify-between gap-3"
            style={{
              borderColor: 'var(--glass-border)',
              background: 'var(--glass-bg-soft)',
            }}
          >
            <div className="min-w-0">
              <div className="font-semibold flex items-center gap-1.5">
                <FolderLock className="w-3.5 h-3.5" style={{ color: 'var(--accent-secondary)' }} />
                <span>Chosen PC Folder</span>
              </div>
              <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                {settings.workspaceDir ?? 'No workspace folder selected'}
              </div>
            </div>
            <span
              className="px-2 py-1 rounded-sm text-[10px] font-semibold shrink-0"
              style={{
                background: 'var(--glass-bg)',
                color: settings.workspaceDir ? 'var(--accent-secondary)' : 'var(--text-muted)',
              }}
            >
              {settings.workspaceDir
                ? settings.workspaceMode === 'full'
                  ? 'Scoped Full'
                  : 'Read-Only'
                : 'Locked'}
            </span>
          </div>
        </div>
      </section>

      </div><div hidden={category !== 'appearance'} className="space-y-6">
      {/* Aero Prism Themes & Voice */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section
          className="rounded-xl p-5 border aero-glass space-y-4"
          style={{ borderColor: 'var(--glass-border)' }}
        >
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Palette className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <span>Appearance</span>
          </h2>
          <label className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm" style={{ borderColor: 'var(--line)', background: 'var(--sunk)' }}>
            <span><strong>Mechanical keys</strong><br /><small style={{ color: 'var(--fg-2)' }}>Play a synthesized keycap click while you type and while an answer streams. No sound files are downloaded.</small></span>
            <input type="checkbox" checked={keysOn} onChange={event => { setKeysOn(event.target.checked); setMechanicalKeys(event.target.checked); }} />
          </label>

          <label className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm" style={{ borderColor: 'var(--line)', background: 'var(--sunk)' }}>
            <span><strong>Theme song</strong><br /><small style={{ color: 'var(--fg-2)' }}>Loop an original 32-second NASA-style orbital ambience while Parley is open. Generated on this PC; no audio is downloaded.</small></span>
            <input type="checkbox" checked={spaceMusicOn} onChange={event => { setSpaceMusicOn(event.target.checked); setThemeSong(event.target.checked); }} />
          </label>
          <label className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm" style={{ borderColor: 'var(--line)', background: 'var(--sunk)' }}>
            <span><strong>Background particles</strong><br /><small style={{ color: 'var(--fg-2)' }}>A slow field of drifting stars behind the interface. Off, subtle or full density; motion is skipped when your system asks for reduced motion.</small></span>
            <select value={particles} onChange={event => { const level = event.target.value as ParticleLevel; setParticleLevel(level); setParticles(level); }} className="rounded-lg border px-2 py-1" style={{ borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--fg)' }} aria-label="Background particle density">
              <option value="off">Off</option><option value="low">Subtle</option><option value="high">Full</option>
            </select>
          </label>

          <div className="rounded-lg border p-3 space-y-2 text-sm" style={{ borderColor: 'var(--line)', background: 'var(--sunk)' }}>
            <label className="flex items-start justify-between gap-3">
              <span><strong>Money-saving cooldown</strong><br /><small style={{ color: 'var(--fg-2)' }}>When you send {budget.threshold} messages within 15 minutes, Parley pauses new messages until the cooldown ends. You can always turn this off here, or from the chat banner.</small></span>
              <input type="checkbox" checked={budget.enabled} onChange={event => patchBudget({ enabled: event.target.checked, ...(event.target.checked ? {} : { cooldownUntil: 0, turns: [] }) })} />
            </label>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5">Trigger after
                <input type="number" min={3} max={100} value={budget.threshold} disabled={!budget.enabled} onChange={event => patchBudget({ threshold: Number(event.target.value) })} className="w-16 rounded-lg border px-2 py-1" style={{ borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--fg)' }} aria-label="Messages before cooldown" /> messages
              </label>
              <label className="flex items-center gap-1.5">Cooldown
                <input type="number" min={1} max={1440} value={budget.cooldownMinutes} disabled={!budget.enabled} onChange={event => patchBudget({ cooldownMinutes: Number(event.target.value) })} className="w-20 rounded-lg border px-2 py-1" style={{ borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--fg)' }} aria-label="Cooldown length in minutes" /> minutes
              </label>
            </div>
            {budget.cooldownUntil > Date.now() && <p className="text-xs" style={{ color: 'var(--accent)' }}>Cooldown active until {new Date(budget.cooldownUntil).toLocaleTimeString()}.</p>}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {AERO_THEMES.map((t) => {
              const active = settings.themeId === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => patch({ themeId: t.id })}
                  aria-pressed={active}
                  className="theme-option p-3 rounded-lg border text-left transition cursor-pointer space-y-2.5"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--glass-border)',
                    borderLeft: active ? '2px solid var(--accent)' : '2px solid var(--glass-border)',
                    background: active ? 'var(--glass-bg-elevated)' : 'var(--glass-bg-soft)',
                  }}
                >
                  {/* Three flat fields: ground, ink, signal. No rings, no gradients. */}
                  <div className="flex items-stretch gap-1 h-5" aria-hidden="true">
                    {t.swatches.map((hex, i) => (
                      <span
                        key={`${hex}-${i}`}
                        className="flex-1 rounded-sm border"
                        style={{ background: hex, borderColor: 'var(--glass-border)' }}
                      />
                    ))}
                  </div>
                  <div>
                    <div className="text-xs font-semibold">{t.name}</div>
                    <div className="text-[10px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                      {t.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>


        </section>

        <section
          className="rounded-xl p-5 border aero-glass space-y-4"
          style={{ borderColor: 'var(--glass-border)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Volume2 className="w-4 h-4" style={{ color: 'var(--accent-secondary)' }} />
              <span>Offline Windows Speech & TTS</span>
            </h2>
            <button
              onClick={() =>
                onTestVoice(
                  'Parley Desktop speech synthesis is running offline on your PC.',
                  settings.ttsRate,
                  settings.ttsPitch
                )
              }
              className="px-3 py-1 rounded-lg text-xs border hover:bg-[var(--sunk)] cursor-pointer"
              style={{ borderColor: 'var(--glass-border)' }}
            >
              Test Voice
            </button>
          </div>

          <label className="block space-y-1.5 text-xs">
            <span>Preferred Offline Voice</span>
            <select
              value={settings.ttsVoice}
              onChange={(e) => patch({ ttsVoice: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border bg-[var(--sunk)] outline-none"
              style={{ borderColor: 'var(--glass-border)' }}
            >
              <option value="auto" className="bg-[var(--surface)]">
                System Default Windows Voice
              </option>
              {ttsVoices.map((v) => (
                <option key={v} value={v} className="bg-[var(--surface)]">
                  {v}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <label className="space-y-1">
              <span>Speech Speed ({settings.ttsRate.toFixed(2)}x)</span>
              <input
                type="range"
                min={0.7}
                max={1.6}
                step={0.05}
                value={settings.ttsRate}
                onChange={(e) => patch({ ttsRate: Number(e.target.value) })}
                className="w-full accent-[var(--accent)]"
              />
            </label>
            <label className="space-y-1">
              <span>Speech Pitch ({settings.ttsPitch.toFixed(2)})</span>
              <input
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={settings.ttsPitch}
                onChange={(e) => patch({ ttsPitch: Number(e.target.value) })}
                className="w-full accent-[var(--accent)]"
              />
            </label>
          </div>

          <div className="text-[11px] flex items-center gap-2 pt-1" style={{ color: 'var(--text-muted)' }}>
            <HardDrive className="w-3.5 h-3.5" />
            <span>Both Speech-to-Text (System.Speech) & TTS run locally with zero cloud calls.</span>
          </div>
        </section>
      </div>

      </div><div hidden={category !== 'hardware'} className="space-y-6">
      {/* Diagnostic Engine Log Drawer */}
      <section
        className="rounded-xl border aero-glass overflow-hidden"
        style={{ borderColor: 'var(--glass-border)' }}
      >
        <div className="px-4 py-3 flex items-center justify-between">
          <button
            onClick={() => setShowLogs((s) => !s)}
            className="flex items-center gap-2 text-xs font-semibold cursor-pointer"
          >
            <Terminal className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <span>
              {showLogs ? 'Hide llama-server Engine Logs' : 'Show llama-server Engine Logs (Vulkan Fit Diagnostics)'}
            </span>
          </button>
          {showLogs && (
            <button
              onClick={loadLogs}
              className="text-xs px-2.5 py-1 rounded-lg hover:bg-[var(--sunk)] cursor-pointer"
              style={{ color: 'var(--accent-primary)' }}
            >
              Refresh
            </button>
          )}
        </div>
        {showLogs && (
          <pre
            className="px-4 py-3 border-t text-[11px] font-mono max-h-64 overflow-y-auto whitespace-pre-wrap leading-relaxed"
            style={{
              borderColor: 'var(--glass-border)',
              background: 'var(--code-bg)',
              color: 'var(--fg-2)',
            }}
          >
            {logs.length > 0
              ? logs.join('\n')
              : 'No engine output yet — load a model to view Vulkan layer offload & fit metrics.'}
          </pre>
        )}
      </section>
      </div>
    </div>
  );
}

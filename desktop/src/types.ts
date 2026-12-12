export type NavTab =
  | 'chat'
  | 'stats'
  | 'models'
  | 'workspace'
  | 'personalities'
  | 'experimental'
  | 'settings';

export type ThemeId = 'studio' | 'light' | 'claude' | 'system' | 'classic';
export interface AeroThemeMeta {
  id: ThemeId;
  name: string;
  subtitle: string;
  isLight: boolean;
  swatches: [string, string, string];
}
/**
 * Studio is the default: ink, paper and one signal colour. Classic keeps the
 * original blue and graphite palette for people who prefer it.
 */
export const AERO_THEMES: AeroThemeMeta[] = [
  { id: 'studio', name: 'Studio', subtitle: 'Ink and paper, one signal colour', isLight: false, swatches: ['#111110', '#F2F1EC', '#E2603C'] },
  { id: 'light', name: 'Daylight', subtitle: 'The same two files on white paper', isLight: true, swatches: ['#F7F6F3', '#16150F', '#B23A1A'] },
  { id: 'system', name: 'System', subtitle: 'Follow your device setting', isLight: false, swatches: ['#111110', '#F7F6F3', '#E2603C'] },
  { id: 'claude', name: 'Claude', subtitle: 'Warm cream reading layout with a serif wordmark', isLight: true, swatches: ['#FAF9F5', '#F0EEE6', '#C96442'] },
  { id: 'classic', name: 'Classic', subtitle: 'The original blue and graphite palette', isLight: true, swatches: ['#F1F3F7', '#0E121A', '#3347D9'] },
];

/** Values persisted by older builds, mapped to the theme that matches them. */
export const LEGACY_THEME_ALIASES: Record<string, ThemeId> = {
  dark: 'studio',
  'midnight-prism': 'studio',
  'emerald-aurora': 'studio',
  'amber-sunset': 'studio',
  'aqua-sky': 'classic',
  aero_prism: 'classic',
};

/** Normalises anything persisted by an older build into a theme that exists. */
export function resolveThemeId(value: string | undefined | null): ThemeId {
  if (!value) return 'studio';
  if ((AERO_THEMES as { id: string }[]).some((theme) => theme.id === value)) {
    return value as ThemeId;
  }
  return LEGACY_THEME_ALIASES[value] ?? 'studio';
}

export interface CuratedModel {
  id: string;
  name: string;
  tagline: string;
  badge: string;
  tier: string;
  paramsLabel: string;
  quant: string;
  supportsVision: boolean;
  supportsThinking: boolean;
  modelUrl: string;
  modelFilename: string;
  modelSizeMb: number;
  mmprojUrl: string | null;
  mmprojFilename: string | null;
  mmprojSizeMb: number;
  recommendedCtx: number;
  gtx1050Fit: string;
  ramEstimateGb: number;
  vramEstimateMb: number;
}

export interface LocalModelEntry {
  id: string;
  name: string;
  modelPath: string;
  mmprojPath: string | null;
  sizeBytes: number;
  mmprojSizeBytes: number;
  hasVision: boolean;
  supportsThinking: boolean;
  curatedId: string | null;
  fitNote: string;
}

export interface PersonalityPreset {
  id: string;
  name: string;
  tagline: string;
  emoji: string;
  accentHex: string;
  systemPrompt: string;
  temperature: number;
  topP: number;
  topK: number;
  repeatPenalty: number;
  ttsPitch: number;
  ttsRate: number;
  isBuiltIn: boolean;
}

export interface DiskSpaceInfo {
  path: string;
  mountPoint: string;
  totalBytes: number;
  availableBytes: number;
}

export interface HardwareProfile {
  cpuBrand: string;
  physicalCores: number;
  logicalCores: number;
  totalRamMb: number;
  availableRamMb: number;
  gpuName: string | null;
  gpuVramTotalMb: number | null;
  gpuVramFreeMb: number | null;
  vulkanAvailable: boolean;
  vulkanDevices: string[];
  isLowVramCard: boolean;
  recommendedProfile: string;
  summary: string;
}

export interface AppSettings {
  modelDir: string;
  workspaceDir: string | null;
  workspaceMode: 'full' | 'read_only';
  internetEnabled: boolean;
  experimentalEnabled: boolean;
  /** Parley Bot is a feature: off by default, listed only when on. */
  parleyBotEnabled: boolean;
  commandProtocolEnabled: boolean;
  themeId: ThemeId;
  glassBlur: number;
  bokehIntensity: number;
  performanceProfile: 'auto' | 'max_vram' | 'ram_hybrid' | 'cpu_only';
  gpuLayers: number;
  ctxSize: number;
  threads: number;
  kvOffload: 'auto' | 'on' | 'off';
  flashAttn: 'auto' | 'on' | 'off';
  activeModelPath: string | null;
  activeMmprojPath: string | null;
  activePersonalityId: string;
  enableThinking: boolean;
  maxTokens: number;
  ttsVoice: string;
  ttsRate: number;
  ttsPitch: number;
  apiBridgePort: number;
}

/* ── Statistics ────────────────────────────────────────────────────────────── */

export interface UsageDay {
  startMs: number;
  messages: number;
  tokens: number;
}

export interface UsageModel {
  model: string;
  provider: string;
  replies: number;
  tokens: number;
  /** Billed input/output tokens; zero when no reply reported usage. */
  inputTokens: number;
  outputTokens: number;
  workMs: number;
}

export interface UsageReport {
  days: UsageDay[];
  models: UsageModel[];
  /** Every assistant reply timestamp, oldest first. */
  activeDays: number[];
  totalMessages: number;
  totalTokens: number;
  totalWorkMs: number;
  firstDayMs: number | null;
}

export interface EngineStatus {
  phase: 'unloaded' | 'loading' | 'ready' | 'error';
  modelPath: string | null;
  modelName: string | null;
  hasVision: boolean;
  supportsThinking: boolean;
  port: number | null;
  backendLabel: string;
  strategyLabel: string;
  message: string;
}

export interface WorkspaceEntry {
  name: string;
  relPath: string;
  isDir: boolean;
  sizeBytes: number;
  modifiedMs: number;
}

export interface ToolExecutionRecord {
  id: string;
  toolName: string;
  targetPath: string;
  summary: string;
  ok: boolean;
  outputPreview: string;
}

export interface Conversation {
  id: string;
  title: string;
  personalityId: string;
  kind: 'local' | 'arena_agent' | 'arena_api';
  /** This chat is a Roblox Studio chat: answers may request Studio tools. */
  roblox?: boolean;
  createdAt: number;
  updatedAt: number;
  lastPreview: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  /**
   * `tool` is the result a tool returned, sent back to the model.
   *
   * It is not `user`: the person did not write it and did not ask for it to
   * appear. Sending it as a user turn put a wall of JSON in their own bubble and
   * the model started answering the bubble instead of continuing the work.
   */
  role: 'user' | 'assistant' | 'tool';
  content: string;
  thinking: string;
  images: string[];
  toolEvents?: ToolExecutionRecord[];
  tokensPerSec: number | null;
  tokenCount: number | null;
  workDurationMs?: number | null;
  modelId?: string | null;
  /** Provider-billed tokens, when the provider reported a usage block. */
  inputTokens?: number | null;
  outputTokens?: number | null;
  routingReason?: string;
  /**
   * The Studio tool request this reply carried, when it carried one.
   *
   * A reply that only asks for a tool has its block stripped before it is saved,
   * which leaves an empty message, and an empty message is dropped from the
   * history so it is never replayed. That combination meant the model received
   * the result of a call it could no longer see it had made: it had no idea what
   * the result answered. Keeping the request here lets the history rebuild the
   * question before the answer.
   */
  toolRequest?: { name: string; args: Record<string, unknown> } | null;
  createdAt: number;
}

export interface DownloadProgressEvent {
  modelId: string;
  stage: 'downloading' | 'verifying' | 'done' | 'cancelled' | 'error';
  filename: string;
  downloadedBytes: number;
  totalBytes: number;
  progress: number;
  speedMbps: number;
  etaSeconds: number | null;
  message: string;
}

export interface ChatDeltaEvent {
  streamId: string;
  contentDelta: string;
  thinkingDelta: string;
}

export interface ChatToolEvent {
  streamId: string;
  record: ToolExecutionRecord;
}

export interface BridgeStatus {
  bridgePort: number;
  running: boolean;
  extensionConnected: boolean;
  arenaTabOpen: boolean;
  agentModeReady: boolean;
  signedInHint: boolean;
  tabUrl: string | null;
  tabTitle: string | null;
  lastHeartbeatMs: number;
  busy: boolean;
  activePromptId: string | null;
  note: string;
}

/**
 * A question the Arena page is asking, held open until the person answers.
 *
 * The extension reads the card's real question and option labels; it never
 * assumes the buttons say Yes and No, and it never presses one on its own.
 */
export interface BridgeChoice {
  choiceId: string;
  prompt: string;
  options: string[];
  chosen: string | null;
  note: string;
}

export interface BridgeStreamEvent {
  promptId: string;
  content: string;
  thinking: string;
  statusText: string | null;
}

export interface BridgeCompleteEvent {
  promptId: string;
  content: string;
  thinking: string;
  error: string | null;
}

export interface ChatDoneEvent {
  streamId: string;
  cancelled: boolean;
  tokensPerSec: number | null;
  tokenCount: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  error: string | null;
}

export interface PromptTurn {
  role: string;
  content: string;
  images: string[];
}

export interface SpeechListenResult {
  ok: boolean;
  text: string;
  message: string;
}
/**
 * What a hosted speech model returned.
 *
 * `model` is reported back so the app can show which one transcribed: with three
 * providers that can do this, "it came out wrong" and "it went to the wrong
 * model" are different problems and should look different.
 */
export interface TranscriptionResult {
  ok: boolean;
  text: string;
  model: string;
  provider: string;
  message: string;
}


export interface ToastItem {
  id: string;
  tone: 'info' | 'success' | 'error';
  message: string;
}

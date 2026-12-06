export type NavTab =
  | 'chat'
  | 'models'
  | 'workspace'
  | 'personalities'
  | 'experimental'
  | 'settings';

export type ThemeId =
  | 'midnight-prism'
  | 'aqua-sky'
  | 'emerald-aurora'
  | 'amber-sunset';

export interface AeroThemeMeta {
  id: ThemeId;
  name: string;
  subtitle: string;
  isLight: boolean;
  swatches: [string, string, string];
}

export const AERO_THEMES: AeroThemeMeta[] = [
  {
    id: 'midnight-prism',
    name: 'Midnight Prism',
    subtitle: 'Obsidian glass · Cyan & Mint glow',
    isLight: false,
    swatches: ['#080D1B', '#00D4FF', '#00E5B0'],
  },
  {
    id: 'aqua-sky',
    name: 'Aqua Sky Aero',
    subtitle: 'Daylight frosted glass · Pure Frutiger Aero',
    isLight: true,
    swatches: ['#E7F4FF', '#0078E7', '#00BFA6'],
  },
  {
    id: 'emerald-aurora',
    name: 'Emerald Aurora',
    subtitle: 'Deep pine glass · Bioluminescent teal',
    isLight: false,
    swatches: ['#061311', '#14E6B8', '#8BF5A5'],
  },
  {
    id: 'amber-sunset',
    name: 'Amber Prism',
    subtitle: 'Nocturnal plum · Solar gold & coral',
    isLight: false,
    swatches: ['#130A18', '#FFB347', '#FF5D9E'],
  },
];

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
  kind: 'local' | 'arena_agent';
  createdAt: number;
  updatedAt: number;
  lastPreview: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  thinking: string;
  images: string[];
  toolEvents?: ToolExecutionRecord[];
  tokensPerSec: number | null;
  tokenCount: number | null;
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

export interface ToastItem {
  id: string;
  tone: 'info' | 'success' | 'error';
  message: string;
}

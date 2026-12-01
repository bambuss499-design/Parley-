import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AppSettings,
  ChatDeltaEvent,
  ChatDoneEvent,
  ChatMessage,
  Conversation,
  CuratedModel,
  DiskSpaceInfo,
  DownloadProgressEvent,
  EngineStatus,
  HardwareProfile,
  LocalModelEntry,
  PersonalityPreset,
  PromptTurn,
  SpeechListenResult,
} from './types';

export const api = {
  getCuratedModels: () => invoke<CuratedModel[]>('get_curated_models'),
  getHardwareProfile: () => invoke<HardwareProfile>('get_hardware_profile'),
  getDiskInfo: (path: string) => invoke<DiskSpaceInfo>('get_disk_info', { path }),
  getSettings: () => invoke<AppSettings>('get_settings'),
  saveSettings: (settings: AppSettings) => invoke<void>('save_settings', { settings }),
  setModelDirectory: (dir: string) =>
    invoke<LocalModelEntry[]>('set_model_directory', { dir }),
  scanLocalModels: () => invoke<LocalModelEntry[]>('scan_local_models'),
  openModelsFolder: () => invoke<void>('open_models_folder'),
  deleteLocalModel: (modelPath: string, mmprojPath: string | null) =>
    invoke<void>('delete_local_model', { modelPath, mmprojPath }),
  importExternalGguf: (
    sourceModelPath: string,
    sourceMmprojPath: string | null,
    copyIntoModelDir: boolean
  ) =>
    invoke<LocalModelEntry>('import_external_gguf', {
      sourceModelPath,
      sourceMmprojPath,
      copyIntoModelDir,
    }),
  startModelDownload: (params: {
    modelId: string;
    modelUrl: string;
    modelFilename: string;
    mmprojUrl: string | null;
    mmprojFilename: string | null;
  }) => invoke<void>('start_model_download', params),
  cancelModelDownload: (modelId: string) =>
    invoke<void>('cancel_model_download', { modelId }),
  getEngineStatus: () => invoke<EngineStatus>('get_engine_status'),
  getEngineLogs: () => invoke<string[]>('get_engine_logs'),
  loadModel: (params: {
    modelPath: string;
    mmprojPath: string | null;
    modelName: string;
    supportsThinking: boolean;
  }) => invoke<EngineStatus>('load_model', params),
  unloadModel: () => invoke<void>('unload_model'),
  sendChatStream: (params: {
    streamId: string;
    systemPrompt: string;
    history: PromptTurn[];
    enableThinking: boolean;
    temperature: number;
    topP: number;
    topK: number;
    repeatPenalty: number;
    maxTokens: number;
  }) => invoke<void>('send_chat_stream', params),
  cancelChatStream: (streamId: string) =>
    invoke<void>('cancel_chat_stream', { streamId }),
  listPersonalities: () => invoke<PersonalityPreset[]>('list_personalities'),
  savePersonality: (preset: PersonalityPreset) =>
    invoke<void>('save_personality', { preset }),
  deletePersonality: (id: string) => invoke<void>('delete_personality', { id }),
  listConversations: () => invoke<Conversation[]>('list_conversations'),
  createConversation: (conv: Conversation) =>
    invoke<void>('create_conversation', { conv }),
  updateConversationMeta: (params: {
    id: string;
    title: string | null;
    personalityId: string | null;
    lastPreview: string | null;
    updatedAt: number;
  }) => invoke<void>('update_conversation_meta', params),
  deleteConversation: (id: string) =>
    invoke<void>('delete_conversation', { id }),
  listMessages: (conversationId: string) =>
    invoke<ChatMessage[]>('list_messages', { conversationId }),
  saveMessage: (message: ChatMessage) =>
    invoke<void>('save_message', { message }),
  deleteMessagesFrom: (conversationId: string, createdAtInclusive: number) =>
    invoke<void>('delete_messages_from', {
      conversationId,
      createdAtInclusive,
    }),
  exportMarkdownFile: (path: string, content: string) =>
    invoke<void>('export_markdown_file', { path, content }),
  readImageAsDataUrl: (path: string) =>
    invoke<string>('read_image_as_data_url', { path }),
  listenSpeechOnce: (timeoutSecs = 8) =>
    invoke<SpeechListenResult>('listen_speech_once', { timeoutSecs }),
  getWindowsTtsVoices: () => invoke<string[]>('get_windows_tts_voices'),
};

export const events = {
  onEngineStatus: (cb: (status: EngineStatus) => void): Promise<UnlistenFn> =>
    listen<EngineStatus>('engine-status', (e) => cb(e.payload)),
  onDownloadProgress: (
    cb: (ev: DownloadProgressEvent) => void
  ): Promise<UnlistenFn> =>
    listen<DownloadProgressEvent>('download-progress', (e) => cb(e.payload)),
  onChatDelta: (cb: (ev: ChatDeltaEvent) => void): Promise<UnlistenFn> =>
    listen<ChatDeltaEvent>('chat-delta', (e) => cb(e.payload)),
  onChatDone: (cb: (ev: ChatDoneEvent) => void): Promise<UnlistenFn> =>
    listen<ChatDoneEvent>('chat-done', (e) => cb(e.payload)),
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`;
}

export function formatMb(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb} MB`;
}

export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function isImagePath(path: string): boolean {
  return /\.(png|jpe?g|webp|gif|bmp)$/i.test(path);
}

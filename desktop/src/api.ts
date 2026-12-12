import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AppSettings,
  BridgeCompleteEvent,
  BridgeStatus,
  BridgeStreamEvent,
  BridgeChoice,
  ChatDeltaEvent,
  ChatDoneEvent,
  ChatMessage,
  ChatToolEvent,
  Conversation,
  CuratedModel,
  DiskSpaceInfo,
  DownloadProgressEvent,
  EngineStatus,
  HardwareProfile,
  LocalModelEntry,
  PersonalityPreset,
  PromptTurn,
  UsageReport,
  SpeechListenResult,
  TranscriptionResult,
  WorkspaceEntry,
} from './types';

export const api = {
  getCommandReference: () => invoke<string>('get_command_reference'),
  providerStatus: () => invoke<{ id: string; label: string; configured: boolean; keyUrl: string; fallbackModels: string[] }[]>('cloud_provider_status'),
  ciPlan: () => invoke<{ workspace: string; commands: string[] }>('ci_plan'),
  ciRun: (command: string) => invoke<{ ok: boolean; command: string; code: number | null; output: string }>('ci_run', { command }),
  robloxStatus: () => invoke<{ available: boolean; connected: boolean; server: string; tools: { name: string; description: string; inputSchema: unknown; requiresApproval: boolean }[]; note: string }>('roblox_mcp_status'),
  robloxConnect: () => invoke<{ available: boolean; connected: boolean; server: string; tools: { name: string; description: string; inputSchema: unknown; requiresApproval: boolean }[]; note: string }>('roblox_mcp_connect'),
  robloxDisconnect: () => invoke<void>('roblox_mcp_disconnect'),
  robloxCallTool: (tool: string, args: Record<string, unknown>, approved: boolean) => invoke<{ tool: string; text: string; isError: boolean }>('roblox_mcp_call_tool', { tool, arguments: args, approved }),
  cloudClassify: (providerId: string, model: string, prompt: string) => invoke<number>('cloud_classify', { providerId, model, prompt }),
  providerBalance: (providerId: string) => invoke<{ available: boolean; currency: string; remaining: number | null; used: number | null; note: string }>('cloud_provider_balance', { providerId }),
  saveProviderKey: (providerId: string, key: string) => invoke<void>('cloud_save_key', { providerId, key }),
  deleteProviderKey: (providerId: string) => invoke<void>('cloud_delete_key', { providerId }),
  listProviderModels: (providerId: string) => invoke<string[]>('cloud_list_models', { providerId }),
  testProviderChat: (providerId: string, model: string) => invoke<string>('cloud_test_chat', { providerId, model }),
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
  getUserIdleSeconds: () => invoke<number>('get_user_idle_seconds'),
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
    forceReadOnly?: boolean;
  }) => invoke<void>('send_chat_stream', params),
  sendArenaApiStream: (params: { streamId: string; provider: string; model: string; systemPrompt: string; history: PromptTurn[]; maxTokens: number; forceReadOnly?: boolean }) => invoke<void>('send_arena_api_stream', params),
  cancelChatStream: (streamId: string) =>
    invoke<void>('cancel_chat_stream', { streamId }),
  listPersonalities: () => invoke<PersonalityPreset[]>('list_personalities'),
  setParleyBot: (enabled: boolean) => invoke<void>('set_parley_bot', { enabled }),
  savePersonality: (preset: PersonalityPreset) =>
    invoke<void>('save_personality', { preset }),
  deletePersonality: (id: string) => invoke<void>('delete_personality', { id }),
  listConversations: () => invoke<Conversation[]>('list_conversations'),
  getUsageReport: (dayStarts: number[]) => invoke<UsageReport>('get_usage_report', { dayStarts }),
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
  editUserAndTruncate: (message: ChatMessage, expected: string) => invoke<void>('edit_user_and_truncate', { message, expected }),
  truncateFromMessage: (conversationId: string, id: string, createdAt: number) => invoke<void>('truncate_from_message', { conversationId, id, createdAt }),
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
  /**
   * Transcribe a recording with a hosted speech model.
   *
   * The microphone used to be Windows SAPI dictation: one 8-second shot with a
   * Windows 7-era acoustic model, which is why the result was poor and could not
   * be improved by trying again. This sends the audio to a real speech model
   * using whichever key is already saved, so quality is the model's rather than
   * the recogniser's.
   */
  transcribeAudio: (provider: string, audioBase64: string, mime: string) =>
    invoke<TranscriptionResult>('transcribe_audio', { provider, audioBase64, mime }),
  getWindowsTtsVoices: () => invoke<string[]>('get_windows_tts_voices'),

  // Strictly scoped single-folder workspace commands
  setWorkspaceDirectory: (dir: string) =>
    invoke<string>('set_workspace_directory', { dir }),
  clearWorkspaceDirectory: () => invoke<void>('clear_workspace_directory'),
  wsListDir: (relPath: string, recursive = false) =>
    invoke<WorkspaceEntry[]>('ws_list_dir', { relPath, recursive }),
  wsSearchFiles: (query: string, relPath = '.') =>
    invoke<string>('ws_search_files', { query, relPath }),
  wsReadFile: (relPath: string, startLine = 1, limit = 250) =>
    invoke<string>('ws_read_file', { relPath, startLine, limit }),
  wsReadEditorFile: (relPath: string) => invoke<string>('ws_read_editor_file', { relPath }),
  wsSaveEditorFile: (workspaceDir: string, relPath: string, expected: string, content: string) =>
    invoke<string>('ws_save_editor_file', { workspaceDir, relPath, expected, content }),
  wsCreateFile: (relPath: string, content: string) => invoke<string>('ws_create_file', { relPath, content }),
  wsWriteFile: (relPath: string, content: string) =>
    invoke<string>('ws_write_file', { relPath, content }),
  wsEditFile: (relPath: string, oldText: string, newText: string) =>
    invoke<string>('ws_edit_file', { relPath, oldText, newText }),
  wsCreateDir: (relPath: string) =>
    invoke<string>('ws_create_dir', { relPath }),
  wsMoveEntry: (fromPath: string, toPath: string) =>
    invoke<string>('ws_move_entry', { fromPath, toPath }),
  wsDeleteEntry: (relPath: string) =>
    invoke<string>('ws_delete_entry', { relPath }),
  wsOpenInExplorer: () => invoke<void>('ws_open_in_explorer'),
  wsOpenSnapshots: () => invoke<void>('ws_open_snapshots'),
  wsListDeletedBackups: () => invoke<{ id: string; path: string; createdAtMs: number }[]>('ws_list_deleted_backups'),
  wsRestoreDeletedBackup: (workspaceDir: string, id: string) => invoke<string>('ws_restore_deleted_backup', { workspaceDir, id }),

  // Experimental Arena.ai Agent Mode Bridge
  setConversationRoblox: (id: string, roblox: boolean) =>
    invoke<void>('set_conversation_roblox', { id, roblox }),
  getBridgeStatus: () => invoke<BridgeStatus>('get_bridge_status'),
  sendArenaBridgePrompt: (params: {
    promptId: string;
    conversationId: string;
    text: string;
    /** Model instructions, kept out of the message the tab shows. */
    instructions?: string | null;
    images: string[];
  }) => invoke<void>('send_arena_bridge_prompt', params),
  cancelArenaBridgePrompt: (promptId: string) =>
    invoke<void>('cancel_arena_bridge_prompt', { promptId }),
  exportArenaExtensionFolder: (targetParentDir: string) =>
    invoke<string>('export_arena_extension_folder', { targetParentDir }),
  exportArenaExtensionZip: (destZipPath: string) =>
    invoke<string>('export_arena_extension_zip', { destZipPath }),
  openArenaWebsite: () => invoke<void>('open_arena_website'),
  // Questions the arena.ai page is asking, answered from here rather than in a
  // background tab. The extension reports the card; these decide it.
  setBridgeChoiceAuto: (enabled: boolean): Promise<boolean> =>
    invoke<boolean>('set_bridge_choice_auto', { enabled }),
  bridgeChoices: (): Promise<BridgeChoice[]> =>
    invoke<BridgeChoice[]>('get_pending_bridge_choices'),
  answerBridgeChoice: (choiceId: string, chosen: string): Promise<boolean> =>
    invoke<boolean>('answer_bridge_choice', { choiceId, chosen }),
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
  onChatTool: (cb: (ev: ChatToolEvent) => void): Promise<UnlistenFn> =>
    listen<ChatToolEvent>('chat-tool', (e) => cb(e.payload)),
  onChatDone: (cb: (ev: ChatDoneEvent) => void): Promise<UnlistenFn> =>
    listen<ChatDoneEvent>('chat-done', (e) => cb(e.payload)),
  // Pairing happens inside this window, so the chat must hear about it rather
  // than reading pairing state once at launch and keeping that answer forever.
  onCallsPairing: (cb: (ev: { state: string; message?: string }) => void): Promise<UnlistenFn> =>
    listen<{ state: string; message?: string }>('calls-pairing', (e) => cb(e.payload)),
  onWorkspaceChanged: (cb: () => void): Promise<UnlistenFn> =>
    listen('workspace-changed', () => cb()),
  onBridgeStatus: (cb: (st: BridgeStatus) => void): Promise<UnlistenFn> =>
    listen<BridgeStatus>('bridge-status', (e) => cb(e.payload)),
  onBridgeChoice: (cb: (ev: BridgeChoice) => void): Promise<UnlistenFn> =>
    listen<BridgeChoice>('bridge-choice', (e) => cb(e.payload)),
  onBridgeStream: (cb: (ev: BridgeStreamEvent) => void): Promise<UnlistenFn> =>
    listen<BridgeStreamEvent>('bridge-stream', (e) => cb(e.payload)),
  onBridgeComplete: (cb: (ev: BridgeCompleteEvent) => void): Promise<UnlistenFn> =>
    listen<BridgeCompleteEvent>('bridge-complete', (e) => cb(e.payload)),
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

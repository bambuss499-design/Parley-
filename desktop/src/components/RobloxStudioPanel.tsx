import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plug, PlugZap, RefreshCw, Send, Wrench } from 'lucide-react';
import { api, events } from '../api';
import { CLOUD_PROVIDERS, cloudProvider, savedModel } from '../cloudProviders';
import { parseRobloxToolCall, type PendingTool, type RobloxTool } from '../robloxToolCall';
import type { EngineStatus } from '../types';

type RobloxStatus = { available: boolean; connected: boolean; server: string; tools: RobloxTool[]; note: string };
type Turn = { role: 'user' | 'assistant'; content: string };

function trimHistory(turns: Turn[]): Turn[] {
  const kept = turns.slice(-16);
  while (kept.length > 2 && kept.reduce((total, turn) => total + turn.content.length, 0) > 42000) kept.shift();
  return kept;
}

function describeTools(tools: RobloxTool[]): string {
  return tools.map(tool => {
    const schema = JSON.stringify(tool.inputSchema).slice(0, 700);
    return `- ${tool.name}${tool.requiresApproval ? ' [changes Studio; user approval required]' : ' [read-only]'}: ${tool.description.slice(0, 260)} Input schema: ${schema}`;
  }).join('\n').slice(0, 12000);
}

/**
 * The Studio panel, kept for connecting and for the standalone test chat.
 *
 * `compact` hides the built-in chat and keeps only the connection controls: in
 * a Roblox chat the conversation is the chat window, so a second chat box here
 * would be two places to type and no way to tell which one the model answers.
 */
export function RobloxStudioPanel({ onToast, compact = false }: {
  onToast: (tone: 'info' | 'success' | 'error', msg: string) => void;
  compact?: boolean;
}) {
  const [status, setStatus] = useState<RobloxStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Turn[]>([]);
  const [input, setInput] = useState('');
  const [provider, setProvider] = useState(localStorage.getItem('parley.cloud.provider') || 'arena');
  const [model, setModel] = useState('');
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [running, setRunning] = useState(false);
  const [pending, setPending] = useState<PendingTool | null>(null);
  const [error, setError] = useState('');
  const [activity, setActivity] = useState<string[]>([]);
  const stream = useRef<string | null>(null);
  const stop = useRef(false);
  const mounted = useRef(true);
  const turns = useRef(0);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    void api.getEngineStatus().then(status => { if (mounted.current) setEngine(status); }).catch(() => {});
    let unlisten: (() => void) | undefined;
    void events.onEngineStatus(status => { if (mounted.current) setEngine(status); }).then(stopListening => { unlisten = stopListening; });
    return () => {
      mounted.current = false; stop.current = true;
      if (stream.current) void api.cancelChatStream(stream.current);
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setModel(provider === 'local' ? '' : savedModel(provider)); }, [provider]);

  async function refresh() {
    try {
      const next = await api.robloxStatus();
      if (mounted.current) setStatus(next);
    } catch (reason) {
      if (mounted.current) setStatus({ available: false, connected: false, server: '', tools: [], note: String(reason) });
    }
  }
  async function connect() {
    setBusy(true); setError('');
    try {
      const next = await api.robloxConnect();
      setStatus(next);
      onToast('success', 'Connected to Roblox Studio. Tool calls still need your approval.');
    } catch (reason) {
      setError(String(reason));
      await refresh();
    } finally { if (mounted.current) setBusy(false); }
  }
  async function disconnect() {
    setBusy(true);
    try { await api.robloxDisconnect(); setStatus(previous => previous ? { ...previous, connected: false, tools: [], note: 'Disconnected.' } : previous); }
    catch (reason) { setError(String(reason)); }
    finally { if (mounted.current) setBusy(false); }
  }
  async function callTool(tool: RobloxTool, args: Record<string, unknown>) {
    setBusy(true); setError('');
    try {
      const result = await api.robloxCallTool(tool.name, args, true);
      setPending(null);
      const text = result.isError ? `Tool error: ${result.text}` : result.text;
      const nextHistory = trimHistory([...history, { role: 'user' as const, content: `Tool result from ${tool.name}:\n${text.slice(0, 20000)}` }]);
      setHistory(nextHistory);
      setActivity(previous => [...previous, `${tool.name} · ${result.isError ? 'error' : 'ok'}`].slice(-20));
      if (!result.isError) onToast('success', `${tool.name} finished.`);
      else onToast('error', `${tool.name} returned an error.`);
      setBusy(false);
      await runConversation(nextHistory);
    } catch (reason) {
      setError(String(reason));
      onToast('error', String(reason));
    } finally { if (mounted.current) setBusy(false); }
  }
  function parseToolCall(answer: string): PendingTool | null {
    return status ? parseRobloxToolCall(answer, status.tools) : null;
  }

  async function runConversation(startHistory: Turn[]) {
    if (!status?.connected) { setError('Connect Roblox Studio first.'); return; }
    const local = provider === 'local';
    if (local && engine?.phase !== 'ready') { setError('Load a local model in a local chat first, or choose a cloud provider.'); return; }
    if (!local && !(model || savedModel(provider)).trim()) { setError('Choose a model first.'); return; }
    setRunning(true); setError(''); stop.current = false; turns.current = 0;
    let localHistory = [...startHistory];
    try {
      while (turns.current < 4 && !stop.current) {
        turns.current++;
        const id = `roblox-${crypto.randomUUID()}`;
        stream.current = id;
        let answer = '';
        let settle!: (result: { error: string | null; cancelled: boolean }) => void;
        const done = new Promise<{ error: string | null; cancelled: boolean }>(resolve => { settle = resolve; });
        const unlisteners: (() => void)[] = [];
        try {
          unlisteners.push(await events.onChatDelta(event => { if (event.streamId === id) answer += event.contentDelta; }));
          unlisteners.push(await events.onChatDone(event => { if (event.streamId === id) settle({ error: event.error, cancelled: event.cancelled }); }));
          const systemPrompt = `You are a careful Roblox Studio assistant. You can call tools on the user's open Studio place through Parley. Use a tool only when it is needed. To call one, reply with one fenced json block and no other text:\n\`\`\`json\n{"tool":"tool_name","arguments":{"studio_id":"...","other":"..."}}\n\`\`\`\nUse the exact tool name and its inputSchema field names.\nGet studio_id from list_roblox_studios when needed; never invent an ID or a tool name. After the tool result arrives, continue the user's request. If no tool is needed, answer normally. Tools can read or modify the place; the user must approve every call. Never claim a change succeeded unless the tool result says so.\n\nAvailable tools:\n${describeTools(status.tools)}`;
          const history = localHistory.map(turn => ({ ...turn, images: [] as string[] }));
          if (local) {
            await api.sendChatStream({
              streamId: id,
              systemPrompt,
              history,
              enableThinking: false,
              temperature: 0.7,
              topP: 0.9,
              topK: 40,
              repeatPenalty: 1.1,
              maxTokens: 1400,
            });
          } else {
            await api.sendArenaApiStream({ streamId: id, provider, model: (model || savedModel(provider)).trim(), systemPrompt, history, maxTokens: 1400 });
          }
          if (stop.current) await api.cancelChatStream(id);
          const result = await done;
          if (result.error) throw new Error(result.error);
          if (result.cancelled || stop.current) { setRunning(false); return; }
          localHistory = trimHistory([...localHistory, { role: 'assistant', content: answer }]);
          setHistory(localHistory);
          const toolCall = parseToolCall(answer);
          if (!toolCall) return;
          setPending(toolCall);
          // Wait for the user to approve/decline through the card; the loop
          // resumes in continueAfterApproval.
          return;
        } finally { unlisteners.forEach(unlisten => unlisten()); stream.current = null; }
      }
      if (turns.current >= 4) setError('Stopped after 4 model turns. Approve or answer manually to continue.');
    } catch (reason) {
      setError(String(reason));
    } finally { if (mounted.current) setRunning(false); }
  }

  async function continueAfterTool(text: string) {
    const next = trimHistory([...history, { role: 'user' as const, content: text }]);
    setHistory(next);
    await runConversation(next);
  }

  const toolSummary = useMemo(() => status?.tools.slice(0, 40) ?? [], [status]);
  const send = () => {
    const text = input.trim();
    if (!text || running || !status?.connected) return;
    const next = trimHistory([...history, { role: 'user' as const, content: text }]);
    setInput('');
    setHistory(next);
    void runConversation(next);
  };

  return (
    <section className="roblox-card" aria-labelledby="roblox-title">
      <header className="roblox-head">
        <div>
          <h2 id="roblox-title"><Wrench size={18} /> Roblox Studio MCP</h2>
          <p>Connect Parley to the MCP server built into Roblox Studio, then let any supported cloud provider or the loaded local model work on your open place. Every tool call is shown and needs your approval.</p>
        </div>
        <div className="roblox-actions">
          <button className="roblox-btn" onClick={() => void refresh()} disabled={busy} title="Refresh connection status"><RefreshCw size={14} /> Status</button>
          {status?.connected
            ? <button className="roblox-btn roblox-danger" onClick={() => void disconnect()} disabled={busy}><PlugZap size={14} /> Disconnect</button>
            : <button className="roblox-btn roblox-primary" onClick={() => void connect()} disabled={busy}>{busy ? 'Connecting…' : <><Plug size={14} /> Connect</>}</button>}
        </div>
      </header>

      <div className={`roblox-status ${status?.connected ? 'ok' : ''}`}>
        {status?.connected ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
        <span>{status?.note ?? 'Checking Roblox Studio…'}</span>
        {status?.connected && <small>{status.tools.length} tools</small>}
      </div>
      {error && <p className="roblox-error" role="alert">{error}</p>}

      <details className="roblox-help">
        <summary>How to enable the Studio MCP server</summary>
        <ol>
          <li>Update Roblox Studio, open it and load the place you want to work on.</li>
          <li>Open <strong>Assistant → … → Manage MCP Servers</strong> and turn on <strong>Enable Studio as MCP server</strong>.</li>
          <li>Return here and click <strong>Connect</strong>. The green indicator in Studio should show one client.</li>
        </ol>
        <p>Studio's server runs locally over stdio. Parley never sends your Studio session to a website and never stores a Roblox password. Roblox agents can read and change your open place, so work on a copy and approve calls you understand.</p>
      </details>

      {status?.connected && (
        <details className="roblox-tools">
          <summary>Available tools ({status.tools.length})</summary>
          <div>{toolSummary.map(tool => <span key={tool.name} title={tool.description} className={tool.requiresApproval ? 'warn' : ''}>{tool.name}</span>)}</div>
        </details>
      )}

      {compact ? (
        <p className="roblox-empty">
          Studio is connected from here. To use it, open or start a chat and turn on
          <strong> Roblox</strong> in the message toolbar: every tool call is shown there and
          still needs your approval.
        </p>
      ) : (
        <>
          <div className="roblox-chat" aria-live="polite">
            {history.length === 0 && <p className="roblox-empty">Connect Studio, choose a model, then ask for something like "List the scripts in this place and explain them." No changes happen until you approve a tool call.</p>}
            {history.map((turn, index) => <div key={index} className={`roblox-turn ${turn.role}`}><strong>{turn.role === 'user' ? 'You' : provider === 'local' ? `Local · ${engine?.modelName ?? 'model'}` : `${provider} · ${model}`}</strong><pre>{turn.content}</pre></div>)}
            {running && <p className="roblox-empty">Model is working…</p>}
          </div>

          {pending && (
            <div className="roblox-approval" role="alertdialog" aria-label="Approve Roblox tool call">
              <strong><AlertTriangle size={15} /> Approve `{pending.tool.name}`</strong>
              <p>{pending.tool.requiresApproval ? 'This tool can change your open place. Read the arguments before running it.' : 'This tool is read-only.'}</p>
              <pre>{JSON.stringify(pending.args, null, 2).slice(0, 4000)}</pre>
              <div>
                <button className="roblox-btn roblox-primary" disabled={busy} onClick={() => void callTool(pending.tool, pending.args)}>Run tool</button>
                <button className="roblox-btn" disabled={busy} onClick={() => { setPending(null); void continueAfterTool('The user declined this tool call. Do not retry it unless they ask.'); }}>Decline</button>
              </div>
            </div>
          )}
        </>
      )}

      {!compact && (
      <div className="roblox-composer">
        <div className="roblox-model-row">
          <label>Provider
            <select value={provider} onChange={event => setProvider(event.target.value)}>
              {CLOUD_PROVIDERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              <option value="local">Local model (loaded)</option>
            </select>
          </label>
          {provider === 'local'
            ? <label>Model<span className="roblox-activity">Loaded: {engine?.modelName ?? 'none loaded'} ({engine?.phase ?? 'unknown'})</span></label>
            : <label>Model<input value={model || cloudProvider(provider).fallbackModels[0] || ''} onChange={event => setModel(event.target.value)} placeholder={cloudProvider(provider).fallbackModels[0]} /></label>}
        </div>
        <div className="roblox-send-row">
          <textarea rows={2} value={input} onChange={event => setInput(event.target.value)} placeholder="Ask the model to inspect, script or playtest your open place…" maxLength={8000} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); } }} />
          {running ? <button className="roblox-btn" onClick={() => { stop.current = true; if (stream.current) void api.cancelChatStream(stream.current); }}>Stop</button> : <button className="roblox-btn roblox-primary" onClick={send} disabled={!status?.connected || !input.trim()}><Send size={14} /> Send</button>}
        </div>
        {activity.length > 0 && <p className="roblox-activity">Recent: {activity.join(' · ')}</p>}
      </div>
      )}
    </section>
  );
}

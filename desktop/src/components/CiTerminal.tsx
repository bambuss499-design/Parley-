import { useEffect, useRef, useState } from 'react';
import { Play, Square, Terminal, X } from 'lucide-react';
import { api } from '../api';

type CiResult = { ok: boolean; command: string; code: number | null; output: string };

/**
 * Local CI terminal. It runs only the build/test commands Parley detected and
 * allow-listed in the connected folder; it is not a hosted CI service and it
 * never uses a shell.
 */
export function CiTerminal({ onClose }: { onClose: () => void }) {
  const [plan, setPlan] = useState<{ workspace: string; commands: string[] } | null>(null);
  const [error, setError] = useState('');
  const [running, setRunning] = useState<string | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const outputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    api.ciPlan().then(value => { if (alive) setPlan(value); }).catch(reason => { if (alive) setError(String(reason)); });
    return () => { alive = false; };
  }, []);
  useEffect(() => { outputRef.current?.scrollTo({ top: outputRef.current.scrollHeight }); }, [lines]);

  const run = async (command: string) => {
    if (running) return;
    setRunning(command);
    setError('');
    setLines(previous => [...previous, `$ ${command}`]);
    try {
      const result: CiResult = await api.ciRun(command);
      setLines(previous => [...previous, result.output.trim() || '(no output)', result.ok ? `ok: ${command} passed` : `failed: ${command} failed${result.code === null ? '' : ` (exit ${result.code})`}`]);
      if (!result.ok) setError(`${command} failed. Read the output above; nothing was changed outside your workspace.`);
    } catch (reason) {
      setLines(previous => [...previous, String(reason)]);
      setError(String(reason));
    } finally { setRunning(null); }
  };

  const runAll = async () => {
    if (!plan) return;
    for (const command of plan.commands) {
      // Sequential by design: one failing step should not race the next.
      // eslint-disable-next-line no-await-in-loop
      await run(command);
    }
  };

  return (
    <div className="ci-backdrop" role="dialog" aria-modal="true" aria-labelledby="ci-title">
      <div className="ci-panel">
        <header className="ci-head">
          <div><h2 id="ci-title"><Terminal size={17} /> Local CI</h2><p>Runs allow-listed build and test commands inside your connected folder. This is not a hosted CI service.</p></div>
          <button className="ci-close" onClick={onClose} aria-label="Close local CI"><X size={18} /></button>
        </header>
        {plan && <p className="ci-workspace">Workspace: <code>{plan.workspace}</code></p>}
        {error && <p className="ci-error" role="alert">{error}</p>}
        {!plan && !error && <p className="ci-muted">Detecting build commands…</p>}
        {plan && plan.commands.length === 0 && <p className="ci-muted">No supported build or test commands were found in this folder. Connect a project with package.json, Cargo.toml or a Gradle wrapper.</p>}
        {plan && plan.commands.length > 0 && (
          <>
            <div className="ci-actions">
              <button className="ci-run-all" disabled={Boolean(running)} onClick={() => void runAll()}><Play size={14} /> {running ? 'Running…' : 'Launch CI'}</button>
              <span className="ci-muted">Runs {plan.commands.length} detected step{plan.commands.length === 1 ? '' : 's'} in order.</span>
            </div>
            <div className="ci-command-list">
              {plan.commands.map(command => <button key={command} disabled={Boolean(running)} onClick={() => void run(command)}><Play size={12} /> {command}</button>)}
            </div>
          </>
        )}
        <div className="ci-output" ref={outputRef} aria-live="polite" aria-label="CI output">
          {lines.length === 0 ? <span className="ci-muted">Output appears here. Commands time out after 10 minutes.</span> : lines.map((line, index) => <pre key={`${index}-${line.slice(0, 20)}`} className={line.startsWith('$ ') ? 'ci-cmd' : line.startsWith('ok:') ? 'ci-ok' : line.startsWith('failed:') ? 'ci-fail' : ''}>{line}</pre>)}
        </div>
        <footer className="ci-foot">
          <span><Square size={11} /> No arbitrary shell · PATH-only environment · output capped</span>
          <button onClick={onClose}>Close</button>
        </footer>
      </div>
    </div>
  );
}

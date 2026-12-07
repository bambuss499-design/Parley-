import { useEffect, useRef, useState } from 'react';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { modelLabel } from '../modelInfo';
import { ModelIcon } from './ModelBadge';

export function ArenaModelPicker({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  async function refresh() {
    const current = ++request.current; setBusy(true); setError('');
    try { const result = await api.listArenaApiModels(); if (current === request.current) setModels([...new Set(result)].sort((a,b) => a.localeCompare(b))); }
    catch (e) { if (current === request.current) setError(String(e)); }
    finally { if (current === request.current) setBusy(false); }
  }
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  useEffect(() => () => { request.current++; }, []);
  const filtered = models.filter(id => id.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="arena-picker" ref={root}>
    <button className="arena-picker-trigger" aria-expanded={open} aria-haspopup="dialog" onClick={() => { const next = !open; setOpen(next); if (next && !busy) void refresh(); }}><ModelIcon id={selected}/><span>{modelLabel(selected)}</span><ChevronDown size={14}/></button>
    {open && <div className="arena-picker-menu" role="dialog" aria-label="Choose Arena model">
      <div className="arena-picker-heading"><div><strong>Choose a model</strong><p>Applies to your next request, even in this chat.</p></div><button aria-label="Refresh models" title="Refresh models" onClick={() => void refresh()} disabled={busy}><RefreshCw size={15}/></button></div>
      <input autoFocus aria-label="Search available Arena models" placeholder="Search models…" value={query} onChange={e => setQuery(e.target.value)} />
      {busy && <p className="arena-picker-note" role="status">Loading models…</p>}
      {error && <p className="arena-picker-note" role="alert">{error} Open Settings to check your key, or refresh to retry.</p>}
      {!busy && !error && models.length === 0 && <p className="arena-picker-note">No models were returned for this key.</p>}
      {!busy && !error && models.length > 0 && filtered.length === 0 && <p className="arena-picker-note">No matching models.</p>}
      <div className="arena-picker-list">{filtered.map(id => <button key={id} aria-pressed={selected === id} onClick={() => { onSelect(id); setOpen(false); setQuery(''); }}><ModelIcon id={id}/><span>{modelLabel(id)}{id !== modelLabel(id) && <small>{id}</small>}</span>{selected === id && <span aria-label="Selected">✓</span>}</button>)}</div>
      <p className="arena-picker-note">Direct model access and pricing depend on your Arena account. Router does not disclose its underlying model.</p>
    </div>}
  </div>;
}

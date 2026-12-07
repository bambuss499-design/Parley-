import { useEffect, useRef, useState } from 'react';
import { ChevronDown, KeyRound, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { modelLabel } from '../modelInfo';
import { CLOUD_PROVIDERS, cloudProvider as getCloudProvider } from '../cloudProviders';
import { ModelIcon } from './ModelBadge';
import { estimateCost, formatUsd, priceForModel, priceLabel } from '../modelPricing';

type Props = { provider: string; model: string; onSelectProvider: (provider: string) => void; onSelectModel: (model: string) => void; onOpenKeys: () => void; contextChars?: number; maxOutputTokens?: number };
export function ProviderModelPicker({ provider, model, onSelectProvider, onSelectModel, onOpenKeys, contextChars = 0, maxOutputTokens = 0 }: Props) {
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [balance, setBalance] = useState<{ available: boolean; currency: string; remaining: number | null; used: number | null; note: string } | null>(null);
  const [balanceBusy, setBalanceBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const meta = getCloudProvider(provider);
  const estimate = estimateCost(model, contextChars, maxOutputTokens);

  async function refresh() {
    const current = ++request.current; setBusy(true); setError('');
    try { const result = await api.listProviderModels(provider); if (current === request.current) setModels([...new Set(result)].sort((a, b) => a.localeCompare(b))); }
    catch (e) { if (current === request.current) { setError(String(e)); setModels(meta.fallbackModels); } }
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
  useEffect(() => { setModels(meta.fallbackModels); setError(''); setBalance(null); }, [provider]);
  const checkBalance = async () => {
    setBalanceBusy(true);
    try { setBalance(await api.providerBalance(provider)); }
    catch (reason) { setBalance({ available: false, currency: 'USD', remaining: null, used: null, note: String(reason) }); }
    finally { setBalanceBusy(false); }
  };
  const filtered = models.filter(id => id.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="arena-picker" ref={root}>
    <button className="arena-picker-trigger" aria-expanded={open} aria-haspopup="dialog" onClick={() => { const next = !open; setOpen(next); if (next) void refresh(); }}>
      <ModelIcon id={model}/><span>{meta.label} · {model ? modelLabel(model) : 'choose model'}</span><ChevronDown size={14}/>
    </button>
    {open && <div className="arena-picker-menu provider-picker-menu" role="dialog" aria-label="Choose provider and model">
      <div className="arena-picker-heading"><div><strong>Provider &amp; model</strong><p>Applies to your next request, even in this chat.</p></div><button aria-label="Refresh models" title="Refresh models" onClick={() => void refresh()} disabled={busy}><RefreshCw size={15}/></button></div>
      {estimate ? (
        <div className="provider-cost-preview" role="note">
          <div><span>This prompt ≈ {estimate.tokensIn.toLocaleString()} input tokens</span><strong>{formatUsd(estimate.inputUsd)}</strong></div>
          <div><span>Max reply {estimate.tokensOut.toLocaleString()} tokens</span><strong>up to {formatUsd(estimate.outputUsd)}</strong></div>
          <p>Estimated at list prices for <code>{model}</code> · up to <strong>{formatUsd(estimate.totalUsd)}</strong> for this request. Your provider&apos;s invoice is authoritative.</p>
        </div>
      ) : (
        <p className="arena-picker-note">No list price on file for “{model || 'this model'}”. Check your provider&apos;s pricing page before sending a long prompt.</p>
      )}
      <label className="provider-picker-label">Provider
        <select value={provider} onChange={event => { onSelectProvider(event.target.value); setQuery(''); }}>
          {CLOUD_PROVIDERS.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}
        </select>
      </label>
      <input aria-label="Search models" placeholder="Search models, or type an exact model ID…" value={query} onChange={e => setQuery(e.target.value)} />
      {busy && <p className="arena-picker-note" role="status">Loading models…</p>}
      {error && <p className="arena-picker-note" role="alert">{error}</p>}
      {!busy && filtered.length === 0 && <p className="arena-picker-note">No matches. You can still use the typed model ID below.</p>}
      <div className="arena-picker-list">{filtered.map(id => <button key={id} aria-pressed={model === id} onClick={() => { onSelectModel(id); setOpen(false); setQuery(''); }}><ModelIcon id={id}/><span>{modelLabel(id)}{id !== modelLabel(id) && <small>{id}</small>}<small className="provider-price">{priceLabel(priceForModel(id))}</small></span>{model === id && <span aria-label="Selected">selected</span>}</button>)}</div>
      {query.trim() && !models.some(id => id === query.trim()) && <button className="provider-custom-model" onClick={() => { onSelectModel(query.trim()); setOpen(false); setQuery(''); }}>Use model ID “{query.trim()}”</button>}
      <div className="provider-balance" role="status">
        {balance ? (balance.available
          ? <><strong>{balance.remaining === null ? 'Balance available' : `${balance.currency === 'USD' ? '$' : ''}${balance.remaining.toFixed(2)} left`}</strong>{balance.used !== null && <span> · used {balance.currency === 'USD' ? '$' : ''}{balance.used.toFixed(2)}</span>}<small>{balance.note} Estimates are approximate; your provider invoice is authoritative.</small></>
          : <><strong>Balance unavailable</strong><small>{balance.note}</small></>) : (
          <button type="button" onClick={() => void checkBalance()} disabled={balanceBusy}>{balanceBusy ? 'Checking balance…' : 'Check remaining balance'}</button>
        )}
      </div>
      <div className="provider-picker-foot"><button onClick={() => { setOpen(false); onOpenKeys(); }}><KeyRound size={14}/> Manage API keys</button><a href={meta.keyUrl} target="_blank" rel="noopener noreferrer">Get a key</a></div>
      <p className="arena-picker-note">{meta.hint} Keys are stored in Windows Credential Manager; messages and requested files are sent to {meta.label}.</p>
    </div>}
  </div>;
}

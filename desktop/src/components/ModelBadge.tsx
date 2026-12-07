import { siClaude, siOpenai, siGooglegemini, siMeta, siMistralai, siNvidia, siPerplexity } from 'simple-icons';
import { modelLabel, modelProvider } from '../modelInfo';
import { Cpu } from 'lucide-react';

const icons = { claude: siClaude, openai: siOpenai, gemini: siGooglegemini, meta: siMeta, mistral: siMistralai, nvidia: siNvidia, perplexity: siPerplexity };
export function ModelIcon({ id }: { id: string }) {
  const provider = modelProvider(id);
  if (provider === 'arena') return <svg viewBox="0 0 22 22" width="16" height="16" aria-hidden="true"><rect width="22" height="22" rx="6" fill="var(--accent)"/><path d="M7 6h5.2a3.7 3.7 0 010 7.4H10.2V17L7 14.2V6z" fill="var(--on-accent)"/></svg>;
  if (provider === 'other') return <Cpu size={16} aria-hidden="true" />;
  const icon = icons[provider];
  return <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor"><path d={icon.path} /></svg>;
}
export function ModelBadge({ id }: { id: string }) {
  const router = modelProvider(id) === 'arena';
  return <span className="model-badge" title={router ? 'Arena Router chooses the underlying model; Arena does not reveal it.' : `Requested Arena model: ${id}`}><ModelIcon id={id}/><span>{modelLabel(id)}</span></span>;
}

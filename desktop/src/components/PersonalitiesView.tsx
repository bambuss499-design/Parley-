import { useState } from 'react';
import { Check, Plus, Save, Sparkles, Trash2, Volume2 } from 'lucide-react';
import { uid } from '../api';
import type { PersonalityPreset } from '../types';

interface PersonalitiesViewProps {
  personalities: PersonalityPreset[];
  activePersonalityId: string;
  onSelectPersonality: (id: string) => void;
  onSavePersonality: (preset: PersonalityPreset) => Promise<void>;
  onDeletePersonality: (id: string) => Promise<void>;
  onTestVoice: (text: string, rate: number, pitch: number) => void;
}

const ACCENT_OPTIONS = [
  '#00D4FF',
  '#00E5B0',
  '#FF7AC6',
  '#FFB347',
  '#7D8BFF',
  '#64F0C8',
];

export function PersonalitiesView({
  personalities,
  activePersonalityId,
  onSelectPersonality,
  onSavePersonality,
  onDeletePersonality,
  onTestVoice,
}: PersonalitiesViewProps) {
  const [editing, setEditing] = useState<PersonalityPreset | null>(null);

  const openCreator = () => {
    setEditing({
      id: uid('persona'),
      name: 'Custom Studio Persona',
      tagline: 'Tailored behavior, tone & sampling dynamics.',
      emoji: '⚡',
      accentHex: '#00D4FF',
      systemPrompt:
        'You are a sharp, candid, deeply knowledgeable assistant running 100% locally on the user PC. Answer clearly and directly without fluff.',
      temperature: 0.72,
      topP: 0.9,
      topK: 40,
      repeatPenalty: 1.1,
      ttsPitch: 1.0,
      ttsRate: 1.0,
      isBuiltIn: false,
    });
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
            <span>AI Personalities & System Prompts</span>
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Switch how Parley thinks, writes, speaks, and samples tokens — or build custom personas stored privately in local SQLite.
          </p>
        </div>
        <button
          onClick={openCreator}
          className="px-4 py-2 rounded-xl text-xs aero-btn-primary flex items-center gap-1.5 self-start cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Custom Personality</span>
        </button>
      </div>

      {/* Editor Drawer/Card */}
      {editing && (
        <div
          className="rounded-3xl p-5 border aero-glass-elevated aero-gloss space-y-4"
          style={{ borderColor: 'var(--glass-border-strong)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm">
              {personalities.some((p) => p.id === editing.id)
                ? `Editing ${editing.name}`
                : 'Create Custom Personality'}
            </h2>
            <button
              onClick={() => setEditing(null)}
              className="text-xs px-2.5 py-1 rounded-lg hover:bg-white/10 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>Name</span>
              <input
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border bg-black/20 outline-none text-xs"
                style={{ borderColor: 'var(--glass-border)' }}
              />
            </label>
            <label className="space-y-1 text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>Emoji</span>
              <input
                value={editing.emoji}
                onChange={(e) => setEditing({ ...editing, emoji: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border bg-black/20 outline-none text-xs"
                style={{ borderColor: 'var(--glass-border)' }}
              />
            </label>
            <div className="space-y-1 text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>Accent Glow</span>
              <div className="flex items-center gap-2 pt-1">
                {ACCENT_OPTIONS.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => setEditing({ ...editing, accentHex: hex })}
                    className={`w-6 h-6 rounded-full cursor-pointer transition ${
                      editing.accentHex === hex ? 'ring-2 ring-white scale-110' : 'opacity-75'
                    }`}
                    style={{ background: hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          <label className="block space-y-1 text-xs">
            <span style={{ color: 'var(--text-secondary)' }}>Short Tagline</span>
            <input
              value={editing.tagline}
              onChange={(e) => setEditing({ ...editing, tagline: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border bg-black/20 outline-none text-xs"
              style={{ borderColor: 'var(--glass-border)' }}
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span style={{ color: 'var(--text-secondary)' }}>System Prompt</span>
            <textarea
              rows={4}
              value={editing.systemPrompt}
              onChange={(e) =>
                setEditing({ ...editing, systemPrompt: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-black/20 outline-none text-xs leading-relaxed"
              style={{ borderColor: 'var(--glass-border)' }}
            />
          </label>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span>Temperature ({editing.temperature.toFixed(2)})</span>
              <input
                type="range"
                min={0.05}
                max={1.5}
                step={0.05}
                value={editing.temperature}
                onChange={(e) =>
                  setEditing({ ...editing, temperature: Number(e.target.value) })
                }
                className="w-full accent-cyan-400"
              />
            </label>
            <label className="space-y-1">
              <span>Top-P ({editing.topP.toFixed(2)})</span>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.02}
                value={editing.topP}
                onChange={(e) =>
                  setEditing({ ...editing, topP: Number(e.target.value) })
                }
                className="w-full accent-cyan-400"
              />
            </label>
            <label className="space-y-1">
              <span>Repeat Penalty ({editing.repeatPenalty.toFixed(2)})</span>
              <input
                type="range"
                min={1.0}
                max={1.4}
                step={0.02}
                value={editing.repeatPenalty}
                onChange={(e) =>
                  setEditing({ ...editing, repeatPenalty: Number(e.target.value) })
                }
                className="w-full accent-cyan-400"
              />
            </label>
            <label className="space-y-1">
              <span>TTS Rate ({editing.ttsRate.toFixed(2)}x)</span>
              <input
                type="range"
                min={0.7}
                max={1.5}
                step={0.05}
                value={editing.ttsRate}
                onChange={(e) =>
                  setEditing({ ...editing, ttsRate: Number(e.target.value) })
                }
                className="w-full accent-cyan-400"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              onClick={() =>
                onTestVoice(
                  `Hello, I am ${editing.name}. Ready to assist offline on your PC.`,
                  editing.ttsRate,
                  editing.ttsPitch
                )
              }
              className="px-3 py-2 rounded-xl text-xs border hover:bg-white/10 flex items-center gap-1.5 cursor-pointer"
              style={{ borderColor: 'var(--glass-border)' }}
            >
              <Volume2 className="w-3.5 h-3.5" /> Test Voice
            </button>
            <button
              onClick={async () => {
                await onSavePersonality(editing);
                onSelectPersonality(editing.id);
                setEditing(null);
              }}
              className="px-4 py-2 rounded-xl text-xs aero-btn-primary flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> Save & Activate
            </button>
          </div>
        </div>
      )}

      {/* Personality Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 pb-6">
        {personalities.map((p) => {
          const active = p.id === activePersonalityId;
          return (
            <div
              key={p.id}
              className="rounded-2xl p-4 border aero-glass aero-gloss flex flex-col justify-between gap-3.5 transition"
              style={{
                borderColor: active ? p.accentHex : 'var(--glass-border)',
                boxShadow: active ? `0 0 24px ${p.accentHex}28` : undefined,
              }}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-xl border"
                      style={{
                        borderColor: `${p.accentHex}55`,
                        background: `${p.accentHex}22`,
                      }}
                    >
                      {p.emoji}
                    </div>
                    <div>
                      <div className="font-bold text-sm flex items-center gap-1.5">
                        <span>{p.name}</span>
                        {active && (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                      </div>
                      <div
                        className="text-[11px]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {p.tagline}
                      </div>
                    </div>
                  </div>
                </div>

                <p
                  className="text-xs leading-relaxed line-clamp-3 p-2.5 rounded-xl border"
                  style={{
                    borderColor: 'var(--glass-border)',
                    background: 'var(--glass-bg-soft)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {p.systemPrompt}
                </p>

                <div className="flex flex-wrap gap-1.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  <span className="px-2 py-0.5 rounded bg-black/20">
                    Temp {p.temperature.toFixed(2)}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-black/20">
                    Top-P {p.topP.toFixed(2)}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-black/20">
                    Top-K {p.topK}
                  </span>
                  {!p.isBuiltIn && (
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                      Custom
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => onSelectPersonality(p.id)}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'border border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                      : 'aero-btn-primary'
                  }`}
                >
                  {active ? 'Active Personality' : 'Activate'}
                </button>

                <button
                  onClick={() => setEditing({ ...p })}
                  className="px-3 py-2 rounded-xl text-xs border hover:bg-white/10 transition cursor-pointer"
                  style={{
                    borderColor: 'var(--glass-border)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Tune
                </button>

                {!p.isBuiltIn && (
                  <button
                    onClick={() => onDeletePersonality(p.id)}
                    title="Delete custom personality"
                    className="p-2 rounded-xl border hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                    style={{
                      borderColor: 'var(--glass-border)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

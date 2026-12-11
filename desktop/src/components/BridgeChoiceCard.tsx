import type { BridgeChoice } from '../types';

/**
 * A question the Arena page is asking, answered from Parley.
 *
 * Arena ends a turn with a "Was this task successful?" card. The extension
 * cannot decide that: the click is attributed to the person, and they may well
 * want to say no. Leaving it in a background tab is also wrong, because the
 * person is working here and should not have to go hunting for the tab.
 *
 * So the card is mirrored. The buttons are the options the page actually
 * offers, read from the page rather than assumed to be Yes and No, and picking
 * one presses that exact button in the tab. Nothing is answered until a button
 * here is pressed, unless the person turned auto-answer on, in which case this
 * says so instead of pretending it was asked.
 */
export default function BridgeChoiceCard({
  choice,
  busy,
  autoAnswer,
  onAnswer,
  onToggleAuto,
}: {
  choice: BridgeChoice;
  busy: boolean;
  autoAnswer: boolean;
  onAnswer: (chosen: string) => void;
  onToggleAuto: (enabled: boolean) => void;
}) {
  return (
    <div
      className="mx-3 mb-2 rounded-xl border px-3 py-2.5"
      style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-elevated)' }}
      role="group"
      aria-label={choice.prompt}
    >
      <div className="flex items-start gap-2">
        <span
          className="mt-0.5 shrink-0 text-[11px]"
          style={{ color: 'var(--text-muted)' }}
        >
          Arena is asking
        </span>
        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
          {choice.prompt}
        </p>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {choice.options.map((option) => (
          <button
            key={option}
            type="button"
            disabled={busy}
            onClick={() => onAnswer(option)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--bg-tertiary)', color: 'var(--text-primary)' }}
          >
            {option}
          </button>
        ))}
        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Answered in the arena.ai tab, as you.
        </span>
      </div>

      <label
        className="mt-2 flex items-center gap-2 text-[11px] cursor-pointer select-none"
        style={{ color: 'var(--text-muted)' }}
      >
        <input
          type="checkbox"
          checked={autoAnswer}
          onChange={(e) => onToggleAuto(e.target.checked)}
          className="cursor-pointer"
        />
        Always answer yes for me
      </label>
    </div>
  );
}

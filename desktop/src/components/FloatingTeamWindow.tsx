import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react';
import { Minus, Square, X } from 'lucide-react';
import { fitWindow, type WindowRect } from '../windowGeometry';

let nextLayer = 30;
type Props = {
  title: string;
  subtitle?: string;
  initial: WindowRect;
  children: ReactNode;
  onClose: () => void;
  disableClose?: boolean;
  storageKey?: string;
};

function savedRect(key?: string, fallback?: WindowRect): WindowRect {
  if (!key || !fallback) return fallback ?? { x: 20, y: 20, width: 420, height: 460 };
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<WindowRect> | null;
    if (value && [value.x, value.y, value.width, value.height].every(number => typeof number === 'number' && Number.isFinite(number))) {
      return { x: Number(value.x), y: Number(value.y), width: Number(value.width), height: Number(value.height) };
    }
  } catch { /* fall through to the suggested position */ }
  return fallback;
}

export function FloatingTeamWindow({ title, subtitle, initial, children, onClose, disableClose, storageKey }: Props) {
  const root = useRef<HTMLElement>(null);
  const [rect, setRect] = useState(() => savedRect(storageKey, initial));
  const [minimized, setMinimized] = useState(false);
  const [layer, setLayer] = useState(30);
  const pointer = useRef<{ kind: 'move' | 'resize'; x: number; y: number; rect: WindowRect } | null>(null);
  const saveTimer = useRef<number | null>(null);
  const bounds = () => ({ width: root.current?.parentElement?.clientWidth ?? initial.width, height: root.current?.parentElement?.clientHeight ?? initial.height });

  useEffect(() => {
    const parent = root.current?.parentElement;
    if (!parent) return;
    const fit = () => {
      // The chat is hidden while another tab is active. Do not collapse the
      // saved geometry to 1px when ResizeObserver reports a hidden parent.
      if (parent.clientWidth > 0 && parent.clientHeight > 0) setRect(current => fitWindow(current, { width: parent.clientWidth, height: parent.clientHeight }));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(parent);
    fit();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!storageKey || minimized) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      try { localStorage.setItem(storageKey, JSON.stringify(rect)); } catch { /* storage is optional */ }
    }, 180);
    return () => { if (saveTimer.current) window.clearTimeout(saveTimer.current); };
  }, [rect, storageKey, minimized]);

  function update(next: WindowRect) {
    setRect(fitWindow(next, bounds()));
  }
  function begin(event: PointerEvent<HTMLElement>, kind: 'move' | 'resize') {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { kind, x: event.clientX, y: event.clientY, rect };
  }
  function move(event: PointerEvent<HTMLElement>) {
    if (!pointer.current) return;
    const { kind, x, y, rect: initialRect } = pointer.current;
    const dx = event.clientX - x, dy = event.clientY - y;
    update(kind === 'move' ? { ...initialRect, x: initialRect.x + dx, y: initialRect.y + dy } : { ...initialRect, width: initialRect.width + dx, height: initialRect.height + dy });
  }
  function finish(event: PointerEvent<HTMLElement>) {
    pointer.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return (
    <section
      ref={root}
      className="team-floating"
      aria-label={title}
      data-team-window={title}
      onPointerDown={() => setLayer(++nextLayer)}
      style={{ left: rect.x, top: rect.y, width: rect.width, height: minimized ? 48 : rect.height, zIndex: layer }}
    >
      <header
        className="team-window-heading"
        onPointerDown={event => { if ((event.target as HTMLElement).closest('button')) return; begin(event, 'move'); }}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <div className="team-window-title">
          {/* Identity is the member's initial on a flat chip, not a coloured
              dot: eight accent hues for eight teammates was decoration. */}
          <span className="team-window-tag" aria-hidden="true">{title.trim().charAt(0).toUpperCase()}</span>
          <strong>{title}</strong>
          {!minimized && subtitle && <span>{subtitle}</span>}
        </div>
        <div className="team-window-controls">
          <button onClick={() => setMinimized(!minimized)} aria-label={minimized ? `Restore ${title}` : `Minimize ${title}`}>{minimized ? <Square size={15} /> : <Minus size={16} />}</button>
          <button disabled={disableClose} onClick={onClose} aria-label={`Close ${title}`}><X size={16} /></button>
        </div>
      </header>
      <div className="team-window-body" hidden={minimized}>{children}</div>
      {!minimized && <div className="team-resize" role="separator" aria-label={`Resize ${title}`} onPointerDown={event => begin(event, 'resize')} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} />}
    </section>
  );
}

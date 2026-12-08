import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../api';
import type { NavTab, UsageReport } from '../types';
import { formatUsd, isLocalModel, isRoutedModel, priceLabel } from '../modelPricing';
import { formatTokens } from '../spend';
import {
  RANGES,
  busiestHour,
  buckets,
  dayStarts,
  formatCompact,
  formatDay,
  formatDuration,
  formatHour,
  peak,
  spend,
  streaks,
  type RangeId,
} from '../stats';

interface StatisticsViewProps {
  onNavigate: (tab: NavTab) => void;
}

/**
 * Statistics: what Parley has actually done, measured from the message table
 * rather than guessed. Three readings — usage, spend, streaks — plus one
 * honest statement of what is an estimate.
 *
 * The only place in the app where colour is allowed to carry meaning, and even
 * here there is one colour: the signal accent marks the chosen range and marks
 * the current streak. Bars are flat, squares, no gradients.
 */
export function StatisticsView({ onNavigate }: StatisticsViewProps) {
  const [range, setRange] = useState<RangeId>('30d');
  const [report, setReport] = useState<UsageReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const days = RANGES.find((r) => r.id === range)?.days ?? 30;
  const starts = useMemo(() => dayStarts(days), [days]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    // Ask for the range on screen. The whole-history totals and the streak days
    // come back regardless, so the strip keeps its 26 weeks while the bars and
    // the spend answer for the days the reader picked.
    api.getUsageReport(starts)
      .then((next) => {
        if (!alive) return;
        setReport(next);
        setError(null);
      })
      .catch((e) => {
        if (!alive) return;
        setError(String(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [starts]);

  const windowBuckets = useMemo(() => buckets(report, starts), [report, starts]);
  const money = useMemo(() => spend(report), [report]);
  const runs = useMemo(() => streaks(report?.activeDays ?? []), [report]);

  const messages = windowBuckets.reduce((sum, d) => sum + d.messages, 0);
  const tokens = windowBuckets.reduce((sum, d) => sum + d.tokens, 0);
  const activeDays = windowBuckets.filter((d) => d.messages > 0).length;
  const messagePeak = peak(windowBuckets, 'messages');
  const hour = busiestHour(report?.activeDays ?? []);

  // The streak strip is the last 26 weeks of real history, not the range.
  const strip = useMemo(() => {
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    start.setDate(start.getDate() - (26 * 7 - 1));
    const cells: { ms: number; replies: number }[] = [];
    for (let i = 0; i < 26 * 7; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      const ms = d.getTime();
      cells.push({ ms, replies: runs.counts.get(ms) ?? 0 });
    }
    // Four steps ranked against this window's own distribution, not against the
    // single busiest day. Scaling by the maximum pushed almost every active day
    // into the palest step, so the strip went washed out and unreadable. Ranking
    // guarantees all four steps are used, whatever the shape of the week.
    const busy = cells.map((c) => c.replies).filter((n) => n > 0).sort((a, b) => a - b);
    const atLeast = (n: number) => busy.find((v) => v >= n) ?? busy[busy.length - 1] ?? 1;
    const steps = [atLeast(1), atLeast(2), atLeast(Math.max(3, Math.round(busy[busy.length - 1] / 3)))];
    return cells.map((cell) => ({
      ...cell,
      level:
        cell.replies === 0
          ? 0
          : cell.replies >= steps[2]
            ? 4
            : cell.replies >= steps[1]
              ? 3
              : cell.replies >= steps[0]
                ? 2
                : 1,
    }));
  }, [runs]);

  const hasHistory = (report?.totalMessages ?? 0) > 0;

  return (
    <div className="stats-view">
      <header className="stats-head">
        <div>
          <h1>Statistics</h1>
          <p>
            Measured from this machine&apos;s message history. Nothing leaves the app.
          </p>
        </div>
        <div className="stats-range" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              aria-pressed={range === r.id}
              className="stats-range-btn"
            >
              {r.label}
            </button>
          ))}
        </div>
      </header>

      {error && <p className="stats-error" role="alert">Could not read history: {error}</p>}

      {loading && !report ? (
        <p className="stats-loading" role="status">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Reading history
        </p>
      ) : !hasHistory ? (
        <Empty onNavigate={onNavigate} />
      ) : (
        <>
          {/* ── Usage ─────────────────────────────────────────────────────── */}
          <section className="stats-section" aria-labelledby="stats-usage">
            <h2 id="stats-usage">Usage</h2>
            <dl className="stats-figures">
              <Figure label={`Answers, last ${days} days`} value={formatCompact(messages)} />
              <Figure label="Tokens generated" value={formatTokens(tokens)} />
              <Figure label="Active days" value={`${activeDays} of ${days}`} />
              <Figure label="Time generating" value={formatDuration(report?.totalWorkMs ?? 0)} />
            </dl>

            <DailyBars buckets={windowBuckets} max={messagePeak} />

            {(hour !== null || report?.firstDayMs) && (
              <p className="stats-note">
                {hour !== null && `Most answers are written around ${formatHour(hour)}. `}
                {report?.firstDayMs && `History starts ${formatDay(report.firstDayMs)}.`}
              </p>
            )}
          </section>

          {/* ── Spend ─────────────────────────────────────────────────────── */}
          <section className="stats-section" aria-labelledby="stats-spend">
            <h2 id="stats-spend">API spend</h2>
            <dl className="stats-figures stats-figures-tight stats-figures-pair">
              <Figure
                label={money.priced ? 'Spend, from billed tokens' : 'Spend'}
                value={money.priced ? formatUsd(money.totalUsd) : 'not priced'}
              />
              {money.unpricedModels > 0 && (
                <Figure label="Without a list price" value={String(money.unpricedModels)} />
              )}
            </dl>
            <p className="stats-lede">
              {money.priced ? (
                money.estimated
                  ? 'Some replies came back without token counts, so part of this is an estimate.'
                  : 'Every figure here comes from tokens the provider reported.'
              ) : money.unpricedModels > 0 ? (
                <>Nothing here has a list price. {unpricedReason(money.byModel)}</>
              ) : (
                'No cloud model has run in this window.'
              )}
            </p>

            {/* A model row already names its provider, so grouping by provider
                above it says the same thing twice and doubles the reading. */}
            <SpendTable
              title="By model"
              rows={money.byModel}
              empty="No model has run in this window."
            />
          </section>

          {/* ── Streaks ───────────────────────────────────────────────────── */}
          <section className="stats-section" aria-labelledby="stats-streak">
            <h2 id="stats-streak">Streaks</h2>
            <dl className="stats-figures stats-figures-tight">
              <Figure
                label="Current streak"
                value={runs.current === 1 ? '1 day' : `${runs.current} days`}
                signal={runs.current > 0}
              />
              <Figure
                label="Longest streak"
                value={runs.longest === 1 ? '1 day' : `${runs.longest} days`}
              />
            </dl>

            <p className="stats-note stats-strip-label">Last 26 weeks</p>
            <div className="streak-strip" role="img" aria-label={`Activity for the last 26 weeks. ${runs.current} day streak.`}>
              {strip.map((cell) => (
                <span
                  key={cell.ms}
                  className="streak-cell"
                  data-level={cell.level}
                  title={
                    cell.replies === 0
                      ? `${formatDay(cell.ms)} — no replies`
                      : `${formatDay(cell.ms)} — ${cell.replies} ${cell.replies === 1 ? 'reply' : 'replies'}`
                  }
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/**
 * Say why a figure is missing, using the same reason that made it missing. A
 * local model has no price by design; a routed model has one that depends on what
 * the router picked; anything else is simply not in the price table.
 */
function unpricedReason(rows: ReturnType<typeof spend>['byModel']): string {
  const unpriced = rows.filter((row) => !row.priced);
  const local = unpriced.filter((row) => isLocalModel(row.label)).length;
  const routed = unpriced.filter((row) => isRoutedModel(row.label)).length;
  const unknown = unpriced.length - local - routed;
  const parts: string[] = [];
  if (local > 0) parts.push(`${local} ran locally, which costs nothing`);
  if (routed > 0) parts.push(`${routed} went through the Arena router, which does not say which model it picked`);
  if (unknown > 0) parts.push(`${unknown} ${unknown === 1 ? 'has' : 'have'} no list price on file`);
  return `${parts.join('; ')}.`;
}

function Figure({ label, value, signal = false }: { label: string; value: string; signal?: boolean }) {
  return (
    <div className="stats-figure">
      <dt>{label}</dt>
      <dd className="stats-value" data-signal={signal ? 'true' : undefined}>{value}</dd>
    </div>
  );
}

/**
 * One flat bar per day. Bars are 4px wide on a 4px rhythm; the tooltip carries
 * the exact number, so nothing has to be read off a height.
 */
function DailyBars({ buckets: rows, max }: { buckets: ReturnType<typeof buckets>; max: number }) {
  const busiest = rows.reduce((best, row) => (row.messages > best.messages ? row : best), rows[0]);
  return (
    <figure className="stats-chart">
      <div className="stats-bars" aria-hidden="true">
        {rows.map((row) => (
          <span
            key={row.startMs}
            className="stats-bar"
            style={{ height: `${Math.max(row.messages > 0 ? 6 : 1, (row.messages / max) * 100)}%` }}
            data-empty={row.messages === 0 ? 'true' : undefined}
          />
        ))}
      </div>
      <figcaption>
        <span>Answers per day</span>
        <span>
          {rows.length} days · busiest {formatDay(busiest.startMs)} at {busiest.messages}
        </span>
      </figcaption>
      <table className="stats-table-sr">
        <caption>Answers per day</caption>
        <tbody>
          {rows.map((row) => (
            <tr key={row.startMs}>
              <th scope="row">{formatDay(row.startMs)}</th>
              <td>{row.messages}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function SpendTable({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: ReturnType<typeof spend>['byProvider'];
  empty: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.usd));
  return (
    <div className="stats-spend">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="stats-note">{empty}</p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={row.key}>
              <span
                className="stats-spend-label"
                title={
                  row.priced
                    ? row.label
                    : `${row.label} — ${priceLabel(null, row.label)}`
                }
              >
                {row.label}
              </span>
              <span className="stats-spend-bar" aria-hidden="true">
                <span style={{ width: `${(row.usd / max) * 100}%` }} />
              </span>
              <span className="stats-spend-value" title={row.priced ? undefined : priceLabel(null, row.label)}>
                {row.priced ? formatUsd(row.usd) : priceLabel(null, row.label)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Empty({ onNavigate }: { onNavigate: (tab: NavTab) => void }) {
  return (
    <div className="stats-empty">
      <h2>Nothing measured yet</h2>
      <p>
        Statistics are built from answers already on this machine. Have one conversation and
        this page fills in.
      </p>
      <button type="button" className="stats-primary" onClick={() => onNavigate('chat')}>
        Start a chat
      </button>
    </div>
  );
}

/** Bounded policy for an explicitly started, foreground, read-only run. */
export interface AutopilotLimits { maxTurns: number; maxMinutes: number; maxErrors: number }
export interface AutopilotRun { startedAt: number; turns: number; errors: number; limits: AutopilotLimits }
export const DEFAULT_AUTOPILOT_LIMITS: AutopilotLimits = { maxTurns: 40, maxMinutes: 120, maxErrors: 3 };
export function validAutopilotLimits(value: AutopilotLimits): boolean {
  return Number.isInteger(value.maxTurns) && value.maxTurns >= 1 && value.maxTurns <= 40 &&
    Number.isInteger(value.maxMinutes) && value.maxMinutes >= 1 && value.maxMinutes <= 120 &&
    Number.isInteger(value.maxErrors) && value.maxErrors >= 1 && value.maxErrors <= 3;
}
export function autopilotStopReason(run: AutopilotRun, now: number): string | null {
  if (!validAutopilotLimits(run.limits)) return 'Invalid limits';
  if (now < run.startedAt || now - run.startedAt >= run.limits.maxMinutes * 60_000) return 'Time limit reached';
  if (run.turns >= run.limits.maxTurns) return 'Turn limit reached';
  if (run.errors >= run.limits.maxErrors) return 'Error limit reached';
  return null;
}
/** A backwards clock is never treated as a reason to launch a turn. */
export function autopilotTurnDue(lastAt: number, now: number): boolean {
  return now >= lastAt && now - lastAt >= 60_000;
}

/** Explicit one-shot invitation: ten minutes both since arming and since the
 * last input, with backwards clocks rejected. The caller must still check that
 * its selected chat and authenticated phone connection remain current. */
export function awayInvitationDue(armedAt: number, now: number, idleSeconds: number): boolean {
  return Number.isFinite(armedAt) && Number.isFinite(now) && Number.isFinite(idleSeconds) &&
    now >= armedAt && now - armedAt >= 600_000 && idleSeconds >= 600;
}

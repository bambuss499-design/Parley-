/**
 * "Approve all in this chat."
 *
 * Approving every tool call one at a time is right the first time and hostile by
 * the twentieth, so a chat can be told to stop asking. The setting is per chat
 * and stored locally, because it is a decision about one conversation's trust,
 * not a global preference: saying "go ahead" in a chat where the person is
 * watching the agent work is not the same as saying it everywhere.
 */

const key = (conversationId: string) => `parley.approveAll.chat.${conversationId}`;

export function approveAllFor(conversationId: string | null | undefined): boolean {
  if (!conversationId) return false;
  try {
    return localStorage.getItem(key(conversationId)) === '1';
  } catch {
    return false;
  }
}

export function setApproveAll(conversationId: string, enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(key(conversationId), '1');
    else localStorage.removeItem(key(conversationId));
  } catch {
    // Storage is optional. The setting still applies to this session in memory
    // through the caller's state; it just will not survive a restart.
  }
}

export function clearApproveAll(conversationId: string): void {
  try {
    localStorage.removeItem(key(conversationId));
  } catch {
    // Nothing to clear.
  }
}

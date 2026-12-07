export type EditorCloseStatus = { dirty: boolean; saving: boolean };
const editors = new Set<() => EditorCloseStatus>();
export function registerEditorCloseGuard(status: () => EditorCloseStatus): () => void {
  editors.add(status);
  return () => { editors.delete(status); };
}
export function closeDecision(confirmDiscard: () => boolean): 'allow' | 'saving' | 'cancel' {
  const statuses = [...editors].map(status => status());
  if (statuses.some(status => status.saving)) return 'saving';
  if (statuses.some(status => status.dirty) && !confirmDiscard()) return 'cancel';
  return 'allow';
}

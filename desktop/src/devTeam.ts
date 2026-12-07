export type TeamMessage = { role: 'user' | 'builder' | 'reviewer'; content: string; activity?: string[]; modelId?: string; createdAt?: number };
export const teamKey = (id: string) => `parley.team.${id}`;
export function loadTeam(id: string): TeamMessage[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(teamKey(id)) ?? '[]');
    if (!Array.isArray(data)) return [];
    return data.filter((m): m is TeamMessage => m && ['user', 'builder', 'reviewer'].includes(m.role) && typeof m.content === 'string').slice(-60);
  } catch { return []; }
}
export function saveTeam(id: string, messages: TeamMessage[]) {
  localStorage.setItem(teamKey(id), JSON.stringify(messages.slice(-60)));
}
export function teamContext(id: string): string {
  const messages = loadTeam(id).filter(m => m.role !== 'user').slice(-4);
  return messages.map(m => `${m.role}: ${m.content.slice(0, 4000)}`).join('\n\n').slice(-12000);
}

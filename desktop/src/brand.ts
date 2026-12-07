import type { ThemeId } from './types';

/** The Claude theme is also a brand takeover, not only a colour change. */
export function brandForTheme(themeId: ThemeId | undefined): 'Claude' | 'Parley' {
  return themeId === 'claude' ? 'Claude' : 'Parley';
}
export function isClaudeTheme(themeId: ThemeId | undefined): boolean {
  return themeId === 'claude';
}

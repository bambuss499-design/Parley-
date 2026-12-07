export type ParticleLevel = 'off' | 'low' | 'high';
export const SPACE_EVENT = 'parley-space-change';
const MUSIC_KEY = 'parley.space.themeSong';
const PARTICLES_KEY = 'parley.space.particles';

export function themeSongEnabled(): boolean {
  return localStorage.getItem(MUSIC_KEY) === 'on';
}
export function particlesLevel(): ParticleLevel {
  const value = localStorage.getItem(PARTICLES_KEY);
  return value === 'low' || value === 'high' ? value : 'off';
}
export function setThemeSong(enabled: boolean): void {
  localStorage.setItem(MUSIC_KEY, enabled ? 'on' : 'off');
  window.dispatchEvent(new CustomEvent(SPACE_EVENT));
}
export function setParticles(level: ParticleLevel): void {
  localStorage.setItem(PARTICLES_KEY, level);
  window.dispatchEvent(new CustomEvent(SPACE_EVENT));
}

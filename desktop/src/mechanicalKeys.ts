/** Synthesised mechanical-keyboard clicks. No audio files or network access. */
let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let last = 0;
const KEY = 'parley.mechanicalKeys';
const EVENT = 'parley-mechanical-keys-change';

export function mechanicalKeysEnabled(): boolean {
  return localStorage.getItem(KEY) === 'true';
}
export function setMechanicalKeys(enabled: boolean) {
  localStorage.setItem(KEY, String(enabled));
  window.dispatchEvent(new CustomEvent(EVENT));
}
export function subscribeMechanicalKeys(callback: () => void): () => void {
  window.addEventListener(EVENT, callback);
  window.addEventListener('storage', callback);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener('storage', callback); };
}
/** Throttled so long generations sound like brisk typing rather than noise. */
export function playMechanicalKey(kind: 'type' | 'ai' = 'type') {
  if (!mechanicalKeysEnabled()) return;
  const now = performance.now();
  if (now - last < (kind === 'ai' ? 52 : 24)) return;
  last = now;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    if (!noise) {
      noise = context.createBuffer(1, Math.floor(context.sampleRate * 0.055), context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 4);
      }
    }
    const source = context.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = 0.85 + Math.random() * 0.4;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1500 + Math.random() * 1700;
    filter.Q.value = 1.4;
    const gain = context.createGain();
    const peak = kind === 'ai' ? 0.055 : 0.09;
    gain.gain.setValueAtTime(peak, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.045);
    source.connect(filter).connect(gain).connect(context.destination);
    source.start();
    source.stop(context.currentTime + 0.06);
  } catch { /* Audio may be unavailable; never interrupt typing. */ }
}

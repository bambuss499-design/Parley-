import { useEffect, useRef, useState } from 'react';
import { particlesLevel, SPACE_EVENT, themeSongEnabled, type ParticleLevel } from '../spaceSettings';

/**
 * Original, locally generated orbital ambience and a quiet particle field.
 * No network requests: the 32-second loop ships with Parley and synthesised
 * stars are drawn on a canvas. Both are opt-in and can be turned off instantly.
 */
export function SpaceAmbience() {
  const [music, setMusic] = useState(themeSongEnabled);
  const [particles, setParticles] = useState<ParticleLevel>(particlesLevel);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const blocked = useRef(false);

  useEffect(() => {
    const sync = () => { setMusic(themeSongEnabled()); setParticles(particlesLevel()); };
    window.addEventListener(SPACE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener(SPACE_EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!music) { audio.pause(); return; }
    audio.volume = 0.32;
    const attempt = () => { void audio.play().then(() => { blocked.current = false; }).catch(() => { blocked.current = true; }); };
    attempt();
    // Webviews may block autoplay until a gesture; retry once on first interaction.
    const unlock = () => { if (blocked.current) attempt(); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, [music]);

  useEffect(() => {
    if (particles === 'off') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const count = particles === 'high' ? 120 : 48;
    let width = 0, height = 0, frame = 0, raf = 0;
    type Star = { x: number; y: number; r: number; speed: number; alpha: number; drift: number };
    let stars: Star[] = [];
    const seed = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = window.innerWidth; height = window.innerHeight;
      canvas.width = Math.floor(width * dpr); canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * width, y: Math.random() * height,
        r: 0.4 + Math.random() * 1.5, speed: 0.02 + Math.random() * 0.12,
        alpha: 0.18 + Math.random() * 0.5, drift: (Math.random() - 0.5) * 0.05,
      }));
    };
    seed();
    const onResize = () => seed();
    window.addEventListener('resize', onResize);
    const draw = () => {
      context.clearRect(0, 0, width, height);
      for (const star of stars) {
        star.y -= star.speed; star.x += star.drift;
        if (star.y < -2) star.y = height + 2;
        if (star.x < -2) star.x = width + 2; else if (star.x > width + 2) star.x = -2;
        const flicker = 0.75 + 0.25 * Math.sin(frame * 0.01 + star.x);
        context.beginPath();
        context.fillStyle = `rgba(206, 196, 255, ${star.alpha * flicker})`;
        context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        context.fill();
      }
      frame += 1;
      raf = window.requestAnimationFrame(draw);
    };
    draw();
    return () => { window.cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  }, [particles]);

  return (
    <>
      <canvas ref={canvasRef} aria-hidden="true" className="space-particles" style={{ display: particles === 'off' ? 'none' : 'block' }} />
      <audio ref={audioRef} src="space-theme.wav" loop preload="none" aria-hidden="true" />
    </>
  );
}

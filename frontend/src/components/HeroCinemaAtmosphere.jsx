'use client';

import { useEffect, useRef } from 'react';

export function HeroCinemaAtmosphere() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 1280;
    let height = 720;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(300, Math.floor(rect.width));
      height = Math.max(300, Math.floor(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Subtle floating champagne-gold stadium floodlight motes
    const motes = Array.from({ length: 42 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 0.9 + (i % 4) * 0.45,
      vx: ((i % 7) - 3) * 0.00004,
      vy: -0.00008 - (i % 5) * 0.000025,
      alpha: 0.14 + (i % 5) * 0.06,
      phase: i * 0.7,
    }));

    function draw(now) {
      const t = now * 0.001;
      ctx.clearRect(0, 0, width, height);

      // Slow sweeping warm champagne floodlight beams
      const sweep1 = Math.sin(t * 0.22) * 0.08;
      const g1 = ctx.createRadialGradient(
        width * (0.24 + sweep1),
        height * 0.02,
        10,
        width * (0.24 + sweep1),
        height * 0.35,
        width * 0.42
      );
      g1.addColorStop(0, 'rgba(212, 175, 55, 0.13)');
      g1.addColorStop(0.55, 'rgba(212, 175, 55, 0.03)');
      g1.addColorStop(1, 'rgba(212, 175, 55, 0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      const sweep2 = Math.cos(t * 0.18) * 0.07;
      const g2 = ctx.createRadialGradient(
        width * (0.78 + sweep2),
        height * 0.05,
        10,
        width * (0.78 + sweep2),
        height * 0.42,
        width * 0.38
      );
      g2.addColorStop(0, 'rgba(245, 240, 230, 0.09)');
      g2.addColorStop(0.5, 'rgba(212, 175, 55, 0.02)');
      g2.addColorStop(1, 'rgba(245, 240, 230, 0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);

      // Drifting golden light motes
      for (const m of motes) {
        m.x += m.vx;
        m.y += m.vy;
        if (m.y < -0.05) {
          m.y = 1.05;
          m.x = (m.x + 0.37) % 1;
        }
        if (m.x < -0.05) m.x = 1.05;
        if (m.x > 1.05) m.x = -0.05;

        const twinkle = 0.65 + 0.35 * Math.sin(t * 1.4 + m.phase);
        ctx.beginPath();
        ctx.arc(m.x * width, m.y * height, m.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(232, 200, 108, ${(m.alpha * twinkle).toFixed(3)})`;
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    }

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}

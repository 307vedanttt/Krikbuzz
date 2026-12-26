'use client';

import { useEffect, useRef } from 'react';

function getOutcomeAccent(ball) {
  if (!ball) return { color: '#10B981', label: 'READY' };
  if (ball.wicket) return { color: '#DC2626', label: 'WICKET' };
  if (ball.runs === 6) return { color: '#DC2626', label: 'SIX' };
  if (ball.runs === 4) return { color: '#38BDF8', label: 'FOUR' };
  if (ball.runs > 0) return { color: '#10B981', label: `${ball.runs} RUN${ball.runs > 1 ? 'S' : ''}` };
  return { color: '#94A39B', label: 'DOT' };
}

export function LivePitchCanvas({ latestBall }) {
  const canvasRef = useRef(null);
  const ballRef = useRef(latestBall);
  const startRef = useRef(0);

  useEffect(() => {
    ballRef.current = latestBall;
    startRef.current = performance.now();
  }, [latestBall?.seq]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let width = 380;
    let height = 220;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(260, Math.floor(rect.width));
      height = Math.max(180, Math.floor(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    function draw(now) {
      if (!startRef.current) startRef.current = now;
      const b = ballRef.current;
      const accent = getOutcomeAccent(b);
      const elapsed = (now - startRef.current) * 0.001;
      const duration = 1.35;
      const t = reducedMotion ? 1 : Math.max(0, Math.min(1, elapsed / duration));

      ctx.clearRect(0, 0, width, height);

      // Pitch background plate
      ctx.fillStyle = '#0D1713';
      ctx.fillRect(0, 0, width, height);

      // Subtle horizontal mowed-turf bands
      for (let i = 0; i < 8; i += 2) {
        ctx.fillStyle = 'rgba(255,255,255,0.02)';
        ctx.fillRect((width / 8) * i, 0, width / 8, height);
      }

      // 22-yard pitch strip
      const px = width * 0.1;
      const pw = width * 0.8;
      const ph = Math.max(46, height * 0.34);
      const py = height * 0.54 - ph / 2;

      ctx.fillStyle = 'rgba(226, 214, 184, 0.10)';
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = 'rgba(244, 246, 244, 0.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, pw, ph);

      // Popping creases
      const creaseL = px + pw * 0.12;
      const creaseR = px + pw * 0.88;
      ctx.strokeStyle = 'rgba(244, 246, 244, 0.35)';
      ctx.beginPath();
      ctx.moveTo(creaseL, py - 6);
      ctx.lineTo(creaseL, py + ph + 6);
      ctx.moveTo(creaseR, py - 6);
      ctx.lineTo(creaseR, py + ph + 6);
      ctx.stroke();

      // Stumps (bowler left, batter right)
      ctx.strokeStyle = '#F4F6F4';
      ctx.lineWidth = 2;
      for (let s = -1; s <= 1; s += 1) {
        const sy = py + ph / 2 + s * 6;
        ctx.beginPath();
        ctx.moveTo(px + 6, sy);
        ctx.lineTo(px + 13, sy);
        ctx.moveTo(px + pw - 13, sy);
        ctx.lineTo(px + pw - 6, sy);
        ctx.stroke();
      }

      // Deterministic delivery bounce based on seq
      const seed = b?.seq ? (b.seq * 37) % 100 : 42;
      const bounceFrac = 0.58 + (seed / 100) * 0.22; // good length to yorker
      const releaseX = creaseL - 8;
      const releaseY = py + ph * 0.28;
      const bounceX = px + pw * bounceFrac;
      const bounceY = py + ph * (0.4 + ((seed % 7) - 3) * 0.04);
      const hitX = creaseR - 4;
      const hitY = b?.wicket ? py + ph / 2 : py + ph * (0.34 + ((seed % 5) - 2) * 0.06);

      // Dashed faint reference path
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(244, 246, 244, 0.16)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(releaseX, releaseY - 22);
      ctx.quadraticCurveTo((releaseX + bounceX) / 2, releaseY - 26, bounceX, bounceY);
      ctx.quadraticCurveTo((bounceX + hitX) / 2, bounceY - 12, hitX, hitY - (b?.wicket ? 2 : 12));
      ctx.stroke();
      ctx.restore();

      // Animated seam delivery trail
      function samplePoint(u) {
        if (u <= 0.65) {
          const k = u / 0.65;
          const x = (1 - k) * (1 - k) * releaseX + 2 * (1 - k) * k * ((releaseX + bounceX) / 2) + k * k * bounceX;
          const y = (1 - k) * (1 - k) * (releaseY - 22) + 2 * (1 - k) * k * (releaseY - 26) + k * k * bounceY;
          return { x, y };
        }
        const k = (u - 0.65) / 0.35;
        const endY = hitY - (b?.wicket ? 2 : 12);
        const x = (1 - k) * (1 - k) * bounceX + 2 * (1 - k) * k * ((bounceX + hitX) / 2) + k * k * hitX;
        const y = (1 - k) * (1 - k) * bounceY + 2 * (1 - k) * k * (bounceY - 12) + k * k * endY;
        return { x, y };
      }

      const steps = 40;
      const maxStep = Math.floor(steps * t);
      ctx.beginPath();
      for (let i = 0; i <= maxStep; i += 1) {
        const pt = samplePoint(i / steps);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = accent.color;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Pitch bounce ring once reached
      if (t >= 0.65) {
        const ringAlpha = Math.max(0.2, 1 - (t - 0.65) * 1.8);
        ctx.beginPath();
        ctx.ellipse(bounceX, bounceY, 8 + (t - 0.65) * 14, 3.5 + (t - 0.65) * 6, 0, 0, Math.PI * 2);
        ctx.strokeStyle = accent.color;
        ctx.globalAlpha = ringAlpha;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Live seam ball head
      const head = samplePoint(t);
      ctx.beginPath();
      ctx.arc(head.x, head.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = b?.wicket || b?.runs === 6 ? '#DC2626' : '#F4F6F4';
      ctx.fill();
      ctx.strokeStyle = accent.color;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Top metadata readout inside canvas
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(244,246,244,0.58)';
      ctx.fillText(b ? `OVER ${Math.max(0, b.over - 1)}.${b.ballInOver ?? b.ball ?? 0} · #${b.seq}` : 'WAITING FOR DELIVERY', 14, 22);

      // Outcome badge right
      ctx.fillStyle = accent.color;
      ctx.textAlign = 'right';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillText(accent.label, width - 14, 22);
      ctx.textAlign = 'left';

      // Honest tiny caption
      ctx.font = '400 9.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = 'rgba(148,163,155,0.72)';
      ctx.fillText('Illustrative pitch path · live delivery outcome', 14, height - 12);

      if (t < 1 && !reducedMotion) {
        rafId = requestAnimationFrame(draw);
      } else {
        rafId = 0;
      }
    }

    rafId = requestAnimationFrame(draw);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [latestBall?.seq]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Animated live cricket delivery trajectory"
      className="block h-[196px] w-full rounded-lg border border-white/10"
    />
  );
}

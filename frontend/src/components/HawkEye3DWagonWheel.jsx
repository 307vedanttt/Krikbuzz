'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Compass, Pause, Play, RotateCcw } from 'lucide-react';
const ZONES = [
    { name: 'Straight', angleDeg: -90, short: 'STRAIGHT' },
    { name: 'Cover', angleDeg: -28, short: 'COVER' },
    { name: 'Mid-Wicket', angleDeg: 34, short: 'MID-WKT' },
    { name: 'Long-On', angleDeg: 84, short: 'LONG-ON' },
    { name: 'Square Leg', angleDeg: 122, short: 'SQ LEG' },
    { name: 'Fine Leg', angleDeg: 156, short: 'FINE LEG' },
];
function getBroadcastShotColor(runs) {
    if (runs === 6)
        return { color: '#EF4444', glow: 'rgba(239,68,68,0.85)' }; // Red 6s (broadcast standard)
    if (runs === 4)
        return { color: '#38BDF8', glow: 'rgba(56,189,248,0.85)' }; // Blue 4s
    if (runs === 3)
        return { color: '#22C55E', glow: 'rgba(34,197,94,0.75)' }; // Green 3s
    if (runs === 2)
        return { color: '#F8FAFC', glow: 'rgba(248,250,252,0.7)' }; // White 2s
    return { color: '#FACC15', glow: 'rgba(250,204,21,0.75)' }; // Yellow 1s
}
export function HawkEye3DWagonWheel({ balls, activeZone, shotFilter, onSelectShot, selectedSeq, editorial = false, }) {
    const canvasRef = useRef(null);
    const containerRef = useRef(null);
    const [preset, setPreset] = useState('broadcast');
    const [autoOrbit, setAutoOrbit] = useState(true);
    const cameraRef = useRef({
        yaw: -0.45,
        pitch: 0.92,
        targetYaw: -0.45,
        targetPitch: 0.92,
        dragging: false,
        lastX: 0,
        lastY: 0,
    });
    const realDeliveries = useMemo(() => balls.filter((b) => b.bowler !== 'ESPNcricinfo RSS' && b.bowler !== 'CricketData API'), [balls]);
    const hasRecordedZones = useMemo(() => realDeliveries.some((b) => b.runs > 0 && Boolean(b.shotZone)), [realDeliveries]);
    const outcomeCounts = useMemo(() => {
        const dots = realDeliveries.filter((b) => b.totalRuns === 0 && !b.wicket).length;
        const singles = realDeliveries.filter((b) => !b.extrasType && b.runs > 0 && b.runs < 4).length;
        const fours = realDeliveries.filter((b) => b.runs === 4).length;
        const sixes = realDeliveries.filter((b) => b.runs === 6).length;
        const wickets = realDeliveries.filter((b) => b.wicket).length;
        return { dots, singles, fours, sixes, wickets, total: Math.max(1, realDeliveries.length) };
    }, [realDeliveries]);
    const shots3D = useMemo(() => {
        const scoringBalls = realDeliveries
            .filter((b) => b.runs > 0 && !b.extrasType)
            .filter((b) => {
            if (shotFilter === '6' && b.runs !== 6)
                return false;
            if (shotFilter === '4' && b.runs !== 4)
                return false;
            if (shotFilter === '1-3' && b.runs >= 4)
                return false;
            return true;
        })
            .slice(-64);
        return scoringBalls.map((b, idx) => {
            let rad;
            let zoneName;
            if (b.shotZone) {
                const z = ZONES.find((zm) => zm.name === b.shotZone) || ZONES[0];
                const jitter = ((b.seq * 19) % 28) - 14;
                rad = ((z.angleDeg + jitter) * Math.PI) / 180;
                zoneName = z.name;
            }
            else {
                // Golden-angle deterministic spread for matches without recorded shot-zone coordinates
                // (labeled clearly in HUD as "Illustrative Spread · No GPS coords")
                const deg = (idx * 137.508 + (b.seq * 11) % 37) % 360;
                rad = (deg * Math.PI) / 180;
                const nearest = ZONES.reduce((best, z) => {
                    const dBest = Math.abs((((deg - best.angleDeg) % 360) + 540) % 360 - 180);
                    const dZ = Math.abs((((deg - z.angleDeg) % 360) + 540) % 360 - 180);
                    return dZ < dBest ? z : best;
                }, ZONES[0]);
                zoneName = nearest.name;
            }
            const dist = b.runs === 6 ? 1.18 : b.runs === 4 ? 0.99 : 0.44 + b.runs * 0.13;
            const apexZ = b.runs === 6 ? 0.72 : b.runs === 4 ? 0.2 : 0.05;
            const { color, glow } = getBroadcastShotColor(b.runs);
            return {
                seq: b.seq,
                runs: b.runs,
                zone: zoneName,
                endX: Math.cos(rad) * dist,
                endY: Math.sin(rad) * dist,
                apexZ,
                color,
                glow,
                speed: b.runs === 6 ? 0.38 : b.runs === 4 ? 0.56 : 0.46,
                phaseOffset: (idx * 0.19) % 1,
            };
        });
    }, [realDeliveries, shotFilter]);
    const sideSplit = useMemo(() => {
        let offRuns = 0;
        let legRuns = 0;
        for (const s of shots3D) {
            if (s.zone === 'Cover' || s.zone === 'Straight')
                offRuns += s.runs;
            else
                legRuns += s.runs;
        }
        const tot = offRuns + legRuns;
        return {
            offRuns,
            legRuns,
            offPct: tot > 0 ? Math.round((offRuns / tot) * 100) : 50,
            legPct: tot > 0 ? Math.round((legRuns / tot) * 100) : 50,
        };
    }, [shots3D]);
    const zoneTotals = useMemo(() => {
        const map = new Map();
        for (const s of shots3D) {
            map.set(s.zone, (map.get(s.zone) || 0) + s.runs);
        }
        return map;
    }, [shots3D]);
    function applyPreset(next) {
        setPreset(next);
        if (next === 'broadcast') {
            cameraRef.current.targetPitch = 0.92;
            cameraRef.current.targetYaw = -0.45;
        }
        else if (next === 'aerial') {
            cameraRef.current.targetPitch = 0.58;
            cameraRef.current.targetYaw = 0.25;
        }
        else {
            cameraRef.current.targetPitch = 0.04;
            cameraRef.current.targetYaw = 0;
        }
    }
    function handlePointerDown(e) {
        cameraRef.current.dragging = true;
        cameraRef.current.lastX = e.clientX;
        cameraRef.current.lastY = e.clientY;
        setAutoOrbit(false);
        e.currentTarget.setPointerCapture(e.pointerId);
    }
    function handlePointerMove(e) {
        if (!cameraRef.current.dragging)
            return;
        const dx = e.clientX - cameraRef.current.lastX;
        const dy = e.clientY - cameraRef.current.lastY;
        cameraRef.current.lastX = e.clientX;
        cameraRef.current.lastY = e.clientY;
        cameraRef.current.targetYaw += dx * 0.008;
        cameraRef.current.targetPitch = Math.max(0.04, Math.min(1.22, cameraRef.current.targetPitch + dy * 0.006));
    }
    function handlePointerUp() {
        cameraRef.current.dragging = false;
    }
    useEffect(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container)
            return;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return;
        const reducedMotion = typeof window !== 'undefined' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let rafId = 0;
        let width = 640;
        let height = 360;
        function resize() {
            if (!canvas || !container)
                return;
            const rect = container.getBoundingClientRect();
            width = Math.max(300, Math.floor(rect.width));
            height = Math.max(280, Math.min(400, Math.floor(width * 0.56)));
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = width * dpr;
            canvas.height = height * dpr;
            canvas.style.width = `${width}px`;
            canvas.style.height = `${height}px`;
            ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(container);
        // Real 3D perspective projection
        function project(wx, wy, wz, yaw, pitch) {
            const cosY = Math.cos(yaw);
            const sinY = Math.sin(yaw);
            const rx = wx * cosY - wy * sinY;
            const ry = wx * sinY + wy * cosY;
            const cosP = Math.cos(pitch);
            const sinP = Math.sin(pitch);
            const ty = ry * cosP - wz * sinP;
            const tz = ry * sinP + wz * cosP;
            const fov = 3.15;
            const camDist = 3.35;
            const depth = camDist + tz;
            const scale = (Math.min(width, height) * 0.52 * fov) / Math.max(0.5, depth);
            return {
                x: width / 2 + rx * scale,
                y: height * 0.56 + ty * scale * 0.96,
                scale,
                depth,
            };
        }
        function drawRing3D(radius, z, stroke, lineWidth, yaw, pitch, fill, dashed = false) {
            if (!ctx)
                return;
            const segs = 72;
            ctx.beginPath();
            for (let i = 0; i <= segs; i += 1) {
                const a = (i / segs) * Math.PI * 2;
                const p = project(Math.cos(a) * radius, Math.sin(a) * radius, z, yaw, pitch);
                if (i === 0)
                    ctx.moveTo(p.x, p.y);
                else
                    ctx.lineTo(p.x, p.y);
            }
            ctx.closePath();
            if (fill) {
                ctx.fillStyle = fill;
                ctx.fill();
            }
            if (dashed)
                ctx.setLineDash([5, 6]);
            else
                ctx.setLineDash([]);
            ctx.strokeStyle = stroke;
            ctx.lineWidth = lineWidth;
            ctx.stroke();
            ctx.setLineDash([]);
        }
        function render(nowMs) {
            if (!ctx)
                return;
            const tSec = nowMs * 0.001;
            const cam = cameraRef.current;
            if (autoOrbit && !cam.dragging && !reducedMotion && preset !== 'top') {
                cam.targetYaw += 0.0022;
            }
            // Smooth damped camera interpolation
            cam.yaw += (cam.targetYaw - cam.yaw) * 0.08;
            cam.pitch += (cam.targetPitch - cam.pitch) * 0.08;
            const { yaw, pitch } = cam;
            // 1. Night Stadium Atmosphere Backdrop
            const bg = ctx.createRadialGradient(width * 0.5, height * 0.16, 10, width * 0.5, height * 0.5, Math.max(width, height) * 0.78);
            bg.addColorStop(0, '#10241b');
            bg.addColorStop(0.5, '#07110d');
            bg.addColorStop(1, '#040806');
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, width, height);
            // Subtle radial stadium atmosphere glow (replaces hard clipped diagonal beams)
            const glowCenter = ctx.createRadialGradient(width * 0.5, height * 0.52, 20, width * 0.5, height * 0.52, Math.min(width, height) * 0.62);
            glowCenter.addColorStop(0, 'rgba(34, 197, 94, 0.14)');
            glowCenter.addColorStop(1, 'rgba(4, 8, 6, 0)');
            ctx.fillStyle = glowCenter;
            ctx.fillRect(0, 0, width, height);
            // 2. Tiered 3D Stadium Grandstands with subtle crowd specks
            drawRing3D(1.34, 0.24, 'rgba(226,232,240,0.22)', 1.5, yaw, pitch);
            drawRing3D(1.25, 0.15, 'rgba(203,213,225,0.16)', 10, yaw, pitch);
            drawRing3D(1.15, 0.06, 'rgba(148,163,184,0.14)', 10, yaw, pitch, 'rgba(15,23,20,0.92)');
            // Crowd bokeh specks on tiered stands
            for (let i = 0; i < 64; i += 1) {
                const a = (i / 64) * Math.PI * 2;
                const rTier = i % 2 === 0 ? 1.24 : 1.15;
                const zTier = i % 2 === 0 ? 0.16 : 0.07;
                const cp = project(Math.cos(a) * rTier, Math.sin(a) * rTier, zTier, yaw, pitch);
                ctx.fillStyle =
                    i % 7 === 0
                        ? 'rgba(250,204,21,0.55)'
                        : i % 5 === 0
                            ? 'rgba(56,189,248,0.5)'
                            : 'rgba(241,245,249,0.45)';
                ctx.fillRect(cp.x - 1, cp.y - 1, 2.2, 2.2);
            }
            // 2.5 Soft outer atmosphere fade ring (no harsh trapezoid cutout)
            drawRing3D(1.015, 0.015, 'rgba(239,68,68,0.88)', 3.0, yaw, pitch);
            // 4. Checkered / Radial Stadium Turf Grass (bright, unmistakable cricket field)
            drawRing3D(1.0, 0, 'rgba(255,255,255,0.55)', 1.5, yaw, pitch, '#24582a');
            const stripeCount = 16;
            for (let i = 0; i < stripeCount; i += 1) {
                if (i % 2 !== 0)
                    continue;
                const a0 = (i / stripeCount) * Math.PI * 2;
                const a1 = ((i + 1) / stripeCount) * Math.PI * 2;
                const c = project(0, 0, 0, yaw, pitch);
                const p0 = project(Math.cos(a0) * 0.995, Math.sin(a0) * 0.995, 0, yaw, pitch);
                const pm = project(Math.cos((a0 + a1) / 2) * 0.995, Math.sin((a0 + a1) / 2) * 0.995, 0, yaw, pitch);
                const p1 = project(Math.cos(a1) * 0.995, Math.sin(a1) * 0.995, 0, yaw, pitch);
                ctx.beginPath();
                ctx.moveTo(c.x, c.y);
                ctx.lineTo(p0.x, p0.y);
                ctx.lineTo(pm.x, pm.y);
                ctx.lineTo(p1.x, p1.y);
                ctx.closePath();
                ctx.fillStyle = 'rgba(101, 163, 13, 0.16)';
                ctx.fill();
            }
            // Subtle dashed OFF-SIDE / LEG-SIDE centerline dividing the ground
            const divTop = project(0, -0.99, 0.004, yaw, pitch);
            const divBot = project(0, 0.99, 0.004, yaw, pitch);
            ctx.save();
            ctx.setLineDash([4, 6]);
            ctx.strokeStyle = 'rgba(255,255,255,0.16)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(divTop.x, divTop.y);
            ctx.lineTo(divBot.x, divBot.y);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
            // Subtle OFF-SIDE & LEG-SIDE text printed on outfield grass (clean low-contrast so arcs stay crisp)
            const offPt = project(-0.68, -0.02, 0.005, yaw, pitch);
            const legPt = project(0.68, -0.02, 0.005, yaw, pitch);
            ctx.save();
            ctx.font = '800 11px "Barlow Condensed", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = 'rgba(255,255,255,0.48)';
            ctx.fillText('OFF-SIDE', offPt.x, offPt.y);
            ctx.fillText('LEG-SIDE', legPt.x, legPt.y);
            ctx.restore();
            // Dotted white 30-yard inner fielding circle (exact match to broadcast reference)
            for (let i = 0; i < 40; i += 1) {
                const a = (i / 40) * Math.PI * 2;
                const dp = project(Math.cos(a) * 0.48, Math.sin(a) * 0.48, 0.004, yaw, pitch);
                ctx.fillStyle = 'rgba(255,255,255,0.85)';
                ctx.beginPath();
                ctx.arc(dp.x, dp.y, 1.35, 0, Math.PI * 2);
                ctx.fill();
            }
            // 6. Central 22-Yard Cricket Pitch + Creases + 3D Stumps
            const pw = 0.075;
            const pl = 0.21;
            const corners = [
                project(-pw, -pl, 0, yaw, pitch),
                project(pw, -pl, 0, yaw, pitch),
                project(pw, pl, 0, yaw, pitch),
                project(-pw, pl, 0, yaw, pitch),
            ];
            ctx.beginPath();
            ctx.moveTo(corners[0].x, corners[0].y);
            for (let i = 1; i < 4; i += 1)
                ctx.lineTo(corners[i].x, corners[i].y);
            ctx.closePath();
            ctx.fillStyle = '#c4a678';
            ctx.fill();
            ctx.strokeStyle = 'rgba(254,243,199,0.5)';
            ctx.lineWidth = 1;
            ctx.stroke();
            // Crease lines
            for (const cy of [-pl + 0.045, pl - 0.045]) {
                const l = project(-pw - 0.02, cy, 0, yaw, pitch);
                const r = project(pw + 0.02, cy, 0, yaw, pitch);
                ctx.beginPath();
                ctx.moveTo(l.x, l.y);
                ctx.lineTo(r.x, r.y);
                ctx.strokeStyle = 'rgba(255,255,255,0.85)';
                ctx.lineWidth = 1.2;
                ctx.stroke();
            }
            // 3D Raised Stumps + Bails (both ends)
            for (const sy of [-pl + 0.02, pl - 0.02]) {
                ctx.strokeStyle = '#fde68a';
                ctx.lineWidth = 1.6;
                for (const sx of [-0.018, 0, 0.018]) {
                    const base = project(sx, sy, 0, yaw, pitch);
                    const top = project(sx, sy, 0.072, yaw, pitch);
                    ctx.beginPath();
                    ctx.moveTo(base.x, base.y);
                    ctx.lineTo(top.x, top.y);
                    ctx.stroke();
                }
                // Horizontal wooden bails atop stumps
                const bL = project(-0.019, sy, 0.072, yaw, pitch);
                const bR = project(0.019, sy, 0.072, yaw, pitch);
                ctx.strokeStyle = '#fef3c7';
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.moveTo(bL.x, bL.y);
                ctx.lineTo(bR.x, bR.y);
                ctx.stroke();
            }
            // 8. Real TV Broadcast 3D Shot Lines & Soaring Parabolic 6 Arcs (drawn BEFORE pill badges)
            if (shots3D.length > 0) {
                const originY = -0.14;
                for (const shot of shots3D) {
                    const dimmed = activeZone && shot.zone !== activeZone;
                    const isSelected = selectedSeq === shot.seq;
                    const steps = 26;
                    // Ground shadow ribbon directly beneath every lofted arc
                    if (!dimmed) {
                        const sp0 = project(0, originY, 0, yaw, pitch);
                        const sp1 = project(shot.endX, shot.endY, 0, yaw, pitch);
                        ctx.beginPath();
                        ctx.moveTo(sp0.x, sp0.y);
                        ctx.lineTo(sp1.x, sp1.y);
                        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
                        ctx.lineWidth = shot.runs >= 4 ? 1.8 : 1;
                        ctx.stroke();
                    }
                    // Parabolic lofted curve in 3D space
                    ctx.beginPath();
                    for (let s = 0; s <= steps; s += 1) {
                        const u = s / steps;
                        const wx = shot.endX * u;
                        const wy = originY + (shot.endY - originY) * u;
                        const wz = 4 * shot.apexZ * u * (1 - u);
                        const pt = project(wx, wy, wz, yaw, pitch);
                        if (s === 0)
                            ctx.moveTo(pt.x, pt.y);
                        else
                            ctx.lineTo(pt.x, pt.y);
                    }
                    ctx.save();
                    ctx.strokeStyle = shot.color;
                    ctx.globalAlpha = dimmed ? 0.08 : isSelected ? 1 : shot.runs >= 4 ? 0.92 : 0.78;
                    ctx.lineWidth = isSelected ? 3.4 : shot.runs === 6 ? 2.6 : shot.runs === 4 ? 2.1 : 1.45;
                    if (!dimmed && (shot.runs >= 4 || isSelected)) {
                        ctx.shadowColor = shot.glow;
                        ctx.shadowBlur = isSelected ? 14 : 9;
                    }
                    ctx.stroke();
                    ctx.restore();
                    // Traveling animated cricket ball comet along soaring arcs
                    if (!dimmed && !reducedMotion && (shot.runs >= 4 || isSelected)) {
                        const u = (tSec * shot.speed + shot.phaseOffset) % 1;
                        const bx = shot.endX * u;
                        const by = originY + (shot.endY - originY) * u;
                        const bz = 4 * shot.apexZ * u * (1 - u);
                        const bp = project(bx, by, bz, yaw, pitch);
                        ctx.save();
                        ctx.fillStyle = '#FFFFFF';
                        ctx.shadowColor = shot.glow;
                        ctx.shadowBlur = 12;
                        ctx.beginPath();
                        ctx.arc(bp.x, bp.y, isSelected ? 3.8 : 2.6, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                    }
                    // Pulsing impact shockwave ring at landing spot
                    if (!dimmed && shot.runs >= 4) {
                        const imp = project(shot.endX, shot.endY, 0, yaw, pitch);
                        const pulse = reducedMotion ? 0.4 : (tSec * 0.9 + shot.phaseOffset) % 1;
                        ctx.save();
                        ctx.strokeStyle = shot.color;
                        ctx.globalAlpha = (1 - pulse) * 0.7;
                        ctx.lineWidth = 1.4;
                        ctx.beginPath();
                        ctx.arc(imp.x, imp.y, 2.5 + pulse * (shot.runs === 6 ? 12 : 8), 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.restore();
                        ctx.fillStyle = shot.color;
                        ctx.beginPath();
                        ctx.arc(imp.x, imp.y, isSelected ? 4.2 : 2.6, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }
            // Smooth night vignette fade so stadium melts naturally into the card
            const vig = ctx.createRadialGradient(width * 0.5, height * 0.55, Math.min(width, height) * 0.34, width * 0.5, height * 0.52, Math.max(width, height) * 0.62);
            vig.addColorStop(0, 'rgba(4,8,6,0)');
            vig.addColorStop(1, 'rgba(4,8,6,0.72)');
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, width, height);
            // 9. Zone pill badges drawn LAST on top, safely clamped away from top HUD chips
            ctx.font = '700 8.5px ui-monospace, Consolas, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (const z of ZONES) {
                const rad = (z.angleDeg * Math.PI) / 180;
                const p = project(Math.cos(rad) * 1.33, Math.sin(rad) * 1.33, 0.09, yaw, pitch);
                const zRuns = zoneTotals.get(z.name) || 0;
                const label = hasRecordedZones && zRuns > 0 ? `${z.short} ${zRuns}` : z.short;
                const tw = ctx.measureText(label).width + 10;
                const px = Math.max(tw / 2 + 8, Math.min(width - tw / 2 - 8, p.x));
                const py = Math.max(40, Math.min(height - 34, p.y));
                ctx.fillStyle = activeZone === z.name ? 'rgba(180,245,58,0.95)' : 'rgba(6,11,9,0.9)';
                ctx.fillRect(px - tw / 2, py - 7.5, tw, 15);
                ctx.strokeStyle = activeZone === z.name ? '#B4F53A' : 'rgba(167,243,208,0.28)';
                ctx.lineWidth = 0.9;
                ctx.strokeRect(px - tw / 2, py - 7.5, tw, 15);
                ctx.fillStyle = activeZone === z.name ? '#040806' : 'rgba(241,245,249,0.95)';
                ctx.fillText(label, px, py);
            }
            if (!reducedMotion) {
                rafId = requestAnimationFrame(render);
            }
        }
        // Draw first frame immediately so match switching never flashes blank black
        render(performance.now());
        rafId = requestAnimationFrame(render);
        return () => {
            cancelAnimationFrame(rafId);
            ro.disconnect();
        };
    }, [shots3D, activeZone, selectedSeq, autoOrbit, preset, hasRecordedZones, outcomeCounts, zoneTotals]);
    return (<div className="space-y-2.5">
      {/* Camera Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'broadcast', label: 'Broadcast 3D' },
            { id: 'aerial', label: 'Aerial' },
            { id: 'top', label: 'Top-Down' },
        ].map((c) => (<button key={c.id} type="button" onClick={() => applyPreset(c.id)} className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap border px-2.5 py-1 font-mono text-[10px] font-bold transition ${editorial ? 'rounded-[2px]' : 'rounded-full'} ${preset === c.id
                ? editorial
                    ? 'border-[#AD1049] bg-[#AD1049] text-white'
                    : 'border-floodlight bg-floodlight text-void'
                : editorial
                    ? 'border-white/20 bg-white/[0.06] text-slate-200 hover:border-white/45 hover:text-white'
                    : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white'}`}>
              <Camera className="h-3 w-3"/>
              {c.label}
            </button>))}
        </div>

        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => setAutoOrbit((v) => !v)} className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] font-semibold text-slate-200 transition hover:border-floodlight/40 hover:text-floodlight">
            {autoOrbit ? <Pause className="h-3 w-3"/> : <Play className="h-3 w-3"/>}
            {autoOrbit ? 'Orbit On' : 'Orbit Off'}
          </button>
          <button type="button" onClick={() => {
            applyPreset('broadcast');
            setAutoOrbit(true);
        }} title="Reset 3D camera" className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-300 transition hover:border-floodlight/40 hover:text-floodlight">
            <RotateCcw className="h-3 w-3"/>
          </button>
        </div>
      </div>

      {/* 3D canvas viewport */}
      <div ref={containerRef} className={`relative overflow-hidden border bg-void shadow-[0_24px_60px_-24px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.06)] ${editorial ? 'rounded-none border-white/15' : 'rounded-2xl border-floodlight/20'}`}>
        <canvas ref={canvasRef} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp} onClick={() => {
            if (shots3D.length > 0 && onSelectShot) {
                const latest = shots3D[shots3D.length - 1];
                onSelectShot(latest.seq);
            }
        }} className="block w-full cursor-grab active:cursor-grabbing" aria-label="Interactive 3D Hawk-Eye cricket stadium wagon wheel"/>

        {/* HUD Overlay Chips */}
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-floodlight/35 bg-obsidian/80 px-2.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-floodlight backdrop-blur-md">
            <Compass className="h-3 w-3"/>
            {hasRecordedZones ? 'Wagon Wheel · Zone View' : 'Wagon Wheel · Illustrative Angles'}
          </span>
          <span className="hidden rounded-full border border-white/10 bg-obsidian/80 px-2 py-0.5 font-mono text-[9px] text-slate-300 backdrop-blur-md sm:inline-block">
            No GPS coordinates in feed
          </span>
        </div>

        <div className="pointer-events-none absolute bottom-2.5 right-3 rounded-full border border-white/10 bg-obsidian/75 px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-400 backdrop-blur-md">
          Drag to orbit · {shots3D.length} shots
        </div>
      </div>

      {/* Classic Live TV Broadcast Lower-Third Legend & Off/Leg Split Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.1] bg-gradient-to-r from-[#0f172a] via-[#101c18] to-[#0f172a] px-3.5 py-2.5 font-mono text-[10.5px] shadow-inner">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <span className="h-2.5 w-2.5 rounded-full bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.75)]"/>
            <span><strong className="text-yellow-300">Yellow</strong> · 1s (Single)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <span className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.75)]"/>
            <span><strong className="text-white">White</strong> · 2s (Double)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(34,197,94,0.75)]"/>
            <span><strong className="text-emerald-400">Green</strong> · 3s (Triple)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]"/>
            <span><strong className="text-sky-400">Blue</strong> · 4s (Four)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.85)]"/>
            <span><strong className="text-red-400">Red</strong> · 6s (Six)</span>
          </span>
        </div>

        {hasRecordedZones && (<div className="flex items-center gap-2">
            <span className="text-slate-300">
              OFF <strong className="text-sky-400">{sideSplit.offPct}%</strong>
            </span>
            <div className="flex h-2 w-24 overflow-hidden rounded-full bg-white/10">
              <div className="bg-sky-400 transition-all duration-500" style={{ width: `${sideSplit.offPct}%` }}/>
              <div className="bg-red-500 transition-all duration-500" style={{ width: `${sideSplit.legPct}%` }}/>
            </div>
            <span className="text-slate-300">
              LEG <strong className="text-red-400">{sideSplit.legPct}%</strong>
            </span>
          </div>)}
      </div>
    </div>);
}

'use client';

import { useMemo, useState } from 'react';
import { BarChart2 } from 'lucide-react';
import type { BallDto, OverWormPoint } from '@/lib/api';
import { HawkEye3DWagonWheel } from './HawkEye3DWagonWheel';

interface PitchTelemetryProps {
  balls: BallDto[];
  overWorm: OverWormPoint[];
  hideManhattan?: boolean;
}

const ZONES = [
  'Straight',
  'Cover',
  'Mid-Wicket',
  'Long-On',
  'Square Leg',
  'Fine Leg',
];

type ShotFilter = 'all' | '6' | '4' | '1-3';

export function PitchTelemetry({
  balls,
  overWorm,
  hideManhattan = false,
}: PitchTelemetryProps) {
  const [activeZone, setActiveZone] = useState<string | null>(null);
  const [shotFilter, setShotFilter] = useState<ShotFilter>('all');
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);

  const realDeliveries = useMemo(
    () =>
      balls.filter(
        (b) => b.bowler !== 'ESPNcricinfo RSS' && b.bowler !== 'CricketData API'
      ),
    [balls]
  );

  const telemetry = useMemo(() => {
    const scoringWithZones = realDeliveries.filter((b) => b.runs > 0 && Boolean(b.shotZone));
    const hasRecordedZones = scoringWithZones.length > 0;

    const dots = realDeliveries.filter((b) => b.totalRuns === 0 && !b.wicket).length;
    const singles = realDeliveries.filter((b) => b.runs === 1).length;
    const twosThrees = realDeliveries.filter((b) => b.runs === 2 || b.runs === 3).length;
    const fours = realDeliveries.filter((b) => b.runs === 4).length;
    const sixes = realDeliveries.filter((b) => b.runs === 6).length;
    const wickets = realDeliveries.filter((b) => b.wicket).length;
    const total = Math.max(1, realDeliveries.length);

    const zoneStats = ZONES.map((name) => {
      const zBalls = scoringWithZones.filter((b) => b.shotZone === name);
      return {
        name,
        runs: zBalls.reduce((s, r) => s + r.runs, 0),
        fours: zBalls.filter((r) => r.runs === 4).length,
        sixes: zBalls.filter((r) => r.runs === 6).length,
        shots: zBalls.length,
      };
    });

    return {
      hasRecordedZones,
      scoringWithZones,
      totalCount: realDeliveries.length,
      dots,
      singles,
      twosThrees,
      fours,
      sixes,
      wickets,
      dotsPct: Math.round((dots / total) * 100),
      rotPct: Math.round(((singles + twosThrees) / total) * 100),
      bndPct: Math.round(((fours + sixes) / total) * 100),
      zoneStats,
    };
  }, [realDeliveries]);

  const inspectedShot = useMemo(() => {
    if (!telemetry.hasRecordedZones) return null;
    if (selectedSeq !== null) {
      return telemetry.scoringWithZones.find((b) => b.seq === selectedSeq) || null;
    }
    return telemetry.scoringWithZones[telemetry.scoringWithZones.length - 1] || null;
  }, [telemetry, selectedSeq]);

  const selectedStats = activeZone
    ? telemetry.zoneStats.find((z) => z.name === activeZone)
    : null;

  const maxOverRuns = Math.max(12, ...overWorm.map((o) => o.runs));

  if (telemetry.totalCount === 0 && overWorm.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-white/10 bg-stadium/70 p-4">
        {/* True 3D Canvas Hawk-Eye Broadcast Viewport */}
        <HawkEye3DWagonWheel
          balls={realDeliveries}
          activeZone={activeZone}
          shotFilter={shotFilter}
          selectedSeq={selectedSeq}
          onSelectShot={(seq) => setSelectedSeq(seq)}
        />

        {/* Controls & Telemetry Readouts Below 3D Stage */}
        {telemetry.hasRecordedZones ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all' as ShotFilter, label: 'All Shots', dot: 'bg-white' },
                  { id: '6' as ShotFilter, label: `6s (${telemetry.sixes})`, dot: 'bg-floodlight' },
                  { id: '4' as ShotFilter, label: `4s (${telemetry.fours})`, dot: 'bg-boundary' },
                  {
                    id: '1-3' as ShotFilter,
                    label: `1–3s (${telemetry.singles + telemetry.twosThrees})`,
                    dot: 'bg-telemetry',
                  },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setShotFilter(f.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold transition ${
                      shotFilter === f.id
                        ? 'border-white/40 bg-white/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${f.dot}`} />
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveZone(null)}
                className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-bold transition ${
                  activeZone === null
                    ? 'bg-floodlight text-void'
                    : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'
                }`}
              >
                All Zones
              </button>
              {telemetry.zoneStats.map((z) => (
                <button
                  key={z.name}
                  type="button"
                  onClick={() => setActiveZone(activeZone === z.name ? null : z.name)}
                  className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold transition ${
                    activeZone === z.name
                      ? 'border-boundary bg-boundary text-void'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {z.name} <span className="opacity-70">{z.runs}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {selectedStats ? (
                <div className="rounded-xl border border-boundary/30 bg-boundary/10 px-3 py-2.5 text-xs text-amber-100">
                  <strong className="text-boundary">{selectedStats.name}</strong>: {selectedStats.runs}{' '}
                  runs · {selectedStats.shots} shots ({selectedStats.fours}×4, {selectedStats.sixes}×6)
                </div>
              ) : null}

              {inspectedShot && (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      Over {inspectedShot.over - 1}.{inspectedShot.ballInOver} · {inspectedShot.shotZone}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                        inspectedShot.runs === 6
                          ? 'bg-floodlight text-void'
                          : inspectedShot.runs === 4
                          ? 'bg-boundary text-void'
                          : 'bg-telemetry/20 text-telemetry'
                      }`}
                    >
                      {inspectedShot.runs === 6
                        ? 'SIX!'
                        : inspectedShot.runs === 4
                        ? 'FOUR!'
                        : `${inspectedShot.runs} RUN${inspectedShot.runs > 1 ? 'S' : ''}`}
                    </span>
                  </div>
                  <p className="mt-1 font-semibold text-white">
                    {inspectedShot.batter}{' '}
                    <span className="font-normal text-slate-400">vs {inspectedShot.bowler}</span>
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs sm:grid-cols-6">
              {[
                { label: 'Dots', val: telemetry.dots, cls: 'text-slate-300' },
                { label: '1s', val: telemetry.singles, cls: 'text-telemetry' },
                { label: '2s/3s', val: telemetry.twosThrees, cls: 'text-telemetry' },
                { label: '4s', val: telemetry.fours, cls: 'text-boundary' },
                { label: '6s', val: telemetry.sixes, cls: 'text-floodlight' },
                { label: 'Wkts', val: telemetry.wickets, cls: 'text-wicket' },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 transition hover:border-floodlight/30"
                >
                  <div className={`font-display text-2xl font-bold leading-none ${item.cls}`}>
                    {item.val}
                  </div>
                  <div className="mt-1 text-[10px] uppercase tracking-wider text-slate-400">
                    {item.label}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 font-mono text-[11px] text-slate-300">
              <span>Dots {telemetry.dotsPct}%</span>
              <span>Rotation {telemetry.rotPct}%</span>
              <span className="font-bold text-floodlight">Boundaries {telemetry.bndPct}%</span>
            </div>
          </div>
        )}
      </div>

      {/* Manhattan Over-by-Over Bar Chart (hidden when parent renders its own) */}
      {!hideManhattan && overWorm.length > 0 && (
        <div className="rounded-tile border border-white/10 bg-obsidian/80 p-3.5">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-mono font-semibold uppercase tracking-wider text-slate-300">
              <BarChart2 className="h-3.5 w-3.5 text-boundary" />
              Manhattan Over Bars
            </span>
            <span className="font-mono text-[10px] text-slate-400">W = Wicket</span>
          </div>

          <div className="flex h-24 items-end gap-1 overflow-x-auto pt-4">
            {overWorm.map((ov, i) => {
              const heightPct = Math.max(8, Math.round((ov.runs / maxOverRuns) * 100));
              return (
                <div
                  key={ov.over}
                  title={`Over ${ov.over}: ${ov.runs} runs, ${ov.wickets} wkt(s)`}
                  className="flex min-w-[16px] flex-1 flex-col items-center gap-1"
                >
                  <div className="flex h-16 w-full flex-col items-center justify-end">
                    {ov.wickets > 0 && (
                      <span className="mb-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-wicket text-[8px] font-bold text-white">
                        W
                      </span>
                    )}
                    <div
                      className={`bar-grow w-full rounded-t transition-all ${
                        ov.runs >= 12
                          ? 'bg-floodlight'
                          : ov.runs >= 7
                          ? 'bg-boundary'
                          : 'bg-slate-600'
                      }`}
                      style={{ height: `${heightPct}%`, animationDelay: `${i * 25}ms` }}
                    />
                  </div>
                  <span className="font-mono text-[9px] text-slate-500">{ov.over}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

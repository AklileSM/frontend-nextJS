'use client';

/** One waypoint's measurements over time: a switch between measurement names,
 *  a line chart with the alert line(s), a table of every visit, and (for
 *  owners and editors) the alert line editor. Reused by the explorer's
 *  Measurements tab and, from Phase 3, the waypoint history page. */

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { AlertTriangle, Bell, Loader2 } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { getWaypointMeasurements, setMeasurementThreshold } from '@/services/api/captures';
import type { ApiMeasurementPoint, ApiMeasurementSeries, ApiMeasurementThreshold } from '@/types/api';
import { measurementLabel, formatMeasurement } from './measurementLabels';

type Props = {
  projectRef: string;
  waypointKey: string;
  /** Measurement to show first; defaults to the one with the most visits. */
  initialName?: string;
  /** Link for a visit's robot stop (rows of the table open it). */
  stopLink?: (captureId: string) => string;
  /** Called when the waypoint has no measurements at all. */
  onEmpty?: () => void;
};

function outOfRange(value: number, t: ApiMeasurementThreshold | null): 'high' | 'low' | null {
  if (!t) return null;
  if (t.max_value != null && value > t.max_value) return 'high';
  if (t.min_value != null && value < t.min_value) return 'low';
  return null;
}

/** "Nov 30" or "Nov 30 14:05" when several visits fall on one day. */
function shortTime(iso: string, withTime: boolean): string {
  const d = parseISO(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`);
  return format(d, withTime ? 'MMM d HH:mm' : 'MMM d');
}

export function MeasurementChart({ projectRef, waypointKey, initialName, stopLink, onEmpty }: Props) {
  const [name, setName] = useState<string | undefined>(initialName);
  const [series, setSeries] = useState<ApiMeasurementSeries | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  useEffect(() => { setName(initialName); }, [waypointKey, initialName]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getWaypointMeasurements(projectRef, waypointKey, name)
      .then((s) => { if (!cancelled) setSeries(s); })
      .catch((e: unknown) => {
        if (cancelled) return;
        const message = e instanceof Error ? e.message : 'Could not load measurements.';
        if (onEmpty && /no measurements/i.test(message)) onEmpty();
        setError(message);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectRef, waypointKey, name, reload]);

  const points = series?.points ?? [];
  const threshold = series?.threshold ?? null;
  const unit = points.find((p) => p.unit)?.unit ?? series?.names.find((n) => n.name === series?.name)?.unit ?? null;
  const manyPerDay = useMemo(() => {
    const days = new Set(points.map((p) => p.captured_at.slice(0, 10)));
    return days.size < points.length;
  }, [points]);
  const chartData = useMemo(
    () => points.map((p) => ({ ...p, label: shortTime(p.captured_at, manyPerDay) })),
    [points, manyPerDay],
  );
  const alerts = points.filter((p) => outOfRange(p.value, threshold));

  if (loading && !series) {
    return (
      <div className="flex min-h-[260px] items-center justify-center gap-2 text-[13px] text-ink-400">
        <Loader2 size={16} className="animate-spin text-amber-400" /> Loading measurements…
      </div>
    );
  }
  if (error && !series) {
    return <p className="rounded-md border border-red-800/60 bg-red-950/30 p-4 text-[13px] text-red-200">{error}</p>;
  }
  if (!series) return null;

  return (
    <div className="space-y-5">
      {/* Measurement switch */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Measurement">
        {series.names.map((n) => {
          const active = n.name === series.name;
          return (
            <button
              key={n.name}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setName(n.name)}
              className={`rounded-md border px-2.5 py-1 text-[12px] transition-colors ${
                active
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-200'
                  : 'border-base-700 bg-base-900/40 text-ink-300 hover:border-ink-400 hover:text-white'
              }`}
            >
              {measurementLabel(n.name)}
              <span className="ml-1.5 font-mono text-[10px] text-ink-500">{n.count}</span>
            </button>
          );
        })}
      </div>

      {/* Chart */}
      <div className="rounded-lg border border-base-800 bg-base-900/30 p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-[16px] font-semibold text-white">
              {measurementLabel(series.name ?? '')}
              {unit && <span className="ml-1.5 font-mono text-[12px] font-normal text-ink-400">({unit})</span>}
            </h3>
            <p className="mt-0.5 text-[11px] text-ink-500">
              {points.length} visit{points.length === 1 ? '' : 's'} to {series.waypoint_name ?? series.waypoint_key}
            </p>
          </div>
          {alerts.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-red-500/10 px-2 py-1 text-[11px] text-red-300">
              <AlertTriangle size={12} /> {alerts.length} out of range
            </span>
          )}
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={chartData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10, fill: '#9BA3AE', fontFamily: 'IBM Plex Mono' }}
              tickLine={false}
              axisLine={{ stroke: '#262C35' }}
              minTickGap={16}
            />
            <YAxis
              tick={{ fontSize: 10, fill: '#9BA3AE' }}
              tickLine={false}
              axisLine={{ stroke: '#262C35' }}
              width={48}
              domain={['auto', 'auto']}
            />
            <Tooltip
              contentStyle={{ background: '#13171D', border: '1px solid #262C35', borderRadius: 6, fontSize: 12 }}
              labelStyle={{ color: '#E6EAEF', fontWeight: 600 }}
              itemStyle={{ color: '#F59E0B' }}
              formatter={(value: number) => [formatMeasurement(value, unit), measurementLabel(series.name ?? '')]}
            />
            {threshold?.max_value != null && (
              <ReferenceLine
                y={threshold.max_value}
                stroke="#F87171"
                strokeDasharray="5 4"
                label={{ value: `alert above ${threshold.max_value}`, fill: '#F87171', fontSize: 10, position: 'insideTopRight' }}
              />
            )}
            {threshold?.min_value != null && (
              <ReferenceLine
                y={threshold.min_value}
                stroke="#60A5FA"
                strokeDasharray="5 4"
                label={{ value: `alert below ${threshold.min_value}`, fill: '#60A5FA', fontSize: 10, position: 'insideBottomRight' }}
              />
            )}
            <Line
              type="linear"
              dataKey="value"
              stroke="#F59E0B"
              strokeWidth={2}
              isAnimationActive={false}
              dot={(props: { cx?: number; cy?: number; payload?: ApiMeasurementPoint; index?: number }) => {
                const bad = props.payload ? outOfRange(props.payload.value, threshold) : null;
                return (
                  <circle
                    key={`dot-${props.index}`}
                    cx={props.cx}
                    cy={props.cy}
                    r={bad ? 4.5 : 3}
                    fill={bad ? '#F87171' : '#F59E0B'}
                    stroke="#13171D"
                    strokeWidth={1}
                  />
                );
              }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {series.can_edit_threshold && series.name && (
        <ThresholdEditor
          key={`${waypointKey}:${series.name}`}
          projectRef={projectRef}
          waypointKey={waypointKey}
          name={series.name}
          threshold={threshold}
          onSaved={() => setReload((n) => n + 1)}
        />
      )}
      {!series.can_edit_threshold && threshold && (
        <p className="text-[11px] text-ink-500">
          Alert line set by an editor: {threshold.min_value != null ? `below ${threshold.min_value}` : ''}
          {threshold.min_value != null && threshold.max_value != null ? ' or ' : ''}
          {threshold.max_value != null ? `above ${threshold.max_value}` : ''}.
        </p>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-base-800">
        <table className="w-full min-w-[420px] text-left text-[12px]">
          <thead className="bg-base-900/60 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-500">
            <tr>
              <th className="px-3 py-2 font-medium">Visit</th>
              <th className="px-3 py-2 font-medium">Value</th>
              <th className="px-3 py-2 font-medium">Source</th>
              <th className="px-3 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((p) => {
              const bad = outOfRange(p.value, threshold);
              return (
                <tr key={p.id} className="border-t border-base-800/80">
                  <td className="px-3 py-2 font-mono text-ink-200">
                    {stopLink && p.capture_id ? (
                      <Link href={stopLink(p.capture_id)} className="text-amber-300 hover:text-amber-200">
                        {shortTime(p.captured_at, true)}
                      </Link>
                    ) : (
                      shortTime(p.captured_at, true)
                    )}
                  </td>
                  <td className={`px-3 py-2 font-mono ${bad ? 'text-red-300' : 'text-white'}`}>
                    {formatMeasurement(p.value, p.unit)}
                  </td>
                  <td className="px-3 py-2 text-ink-400">{p.payload_id ?? '—'}</td>
                  <td className="px-3 py-2">
                    {bad ? (
                      <span className="rounded-sm bg-red-500/10 px-1.5 py-0.5 text-[10px] text-red-300">
                        {bad === 'high' ? 'Above alert line' : 'Below alert line'}
                      </span>
                    ) : (
                      <span className="text-[11px] text-ink-500">{threshold ? 'In range' : '—'}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function parseOptionalNumber(raw: string): number | null | 'invalid' {
  const text = raw.trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : 'invalid';
}

function ThresholdEditor({
  projectRef,
  waypointKey,
  name,
  threshold,
  onSaved,
}: {
  projectRef: string;
  waypointKey: string;
  name: string;
  threshold: ApiMeasurementThreshold | null;
  onSaved: () => void;
}) {
  const [above, setAbove] = useState(threshold?.max_value?.toString() ?? '');
  const [below, setBelow] = useState(threshold?.min_value?.toString() ?? '');
  const [saving, setSaving] = useState(false);

  const save = useCallback(async () => {
    const max = parseOptionalNumber(above);
    const min = parseOptionalNumber(below);
    if (max === 'invalid' || min === 'invalid') {
      toast.error('Alert lines must be numbers.');
      return;
    }
    setSaving(true);
    try {
      await setMeasurementThreshold(projectRef, waypointKey, name, { min_value: min, max_value: max });
      toast.success(max == null && min == null ? 'Alert line removed.' : 'Alert line saved.');
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the alert line.');
    } finally {
      setSaving(false);
    }
  }, [above, below, projectRef, waypointKey, name, onSaved]);

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-base-800 bg-base-950/30 px-4 py-3">
      <div className="flex items-center gap-2 text-[12px] text-ink-300">
        <Bell size={13} className="text-amber-400" /> Alert line
      </div>
      <label className="text-[11px] text-ink-500">
        Above
        <input
          value={above}
          onChange={(e) => setAbove(e.target.value)}
          inputMode="decimal"
          placeholder="none"
          className="ml-2 w-24 rounded-md border border-base-700 bg-base-900 px-2 py-1 font-mono text-[12px] text-white outline-none focus:border-amber-500"
        />
      </label>
      <label className="text-[11px] text-ink-500">
        Below
        <input
          value={below}
          onChange={(e) => setBelow(e.target.value)}
          inputMode="decimal"
          placeholder="none"
          className="ml-2 w-24 rounded-md border border-base-700 bg-base-900 px-2 py-1 font-mono text-[12px] text-white outline-none focus:border-amber-500"
        />
      </label>
      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="rounded-md bg-amber-500 px-3 py-1.5 text-[12px] font-semibold text-base-950 transition hover:bg-amber-400 disabled:opacity-60"
      >
        {saving ? 'Saving…' : 'Save'}
      </button>
      <p className="basis-full text-[10px] text-ink-500">
        Values past the line are marked red. Notifications come later.
      </p>
    </div>
  );
}

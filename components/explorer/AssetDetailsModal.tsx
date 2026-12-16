'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, CircleHelp, Download, Loader2 } from 'lucide-react';
import { getFileAssetDetails } from '@/services/api/files';
import Link from 'next/link';
import { getCapture, stopHref } from '@/services/api/captures';
import { AudioPlayer } from '@/components/captures/AudioPlayer';
import { Modal } from '@/components/ui/Modal';
import { formatMeasurement, measurementLabel } from '@/components/measurements/measurementLabels';
import { deviceName } from '@/lib/deviceName';
import { useAuth } from '@/context/AuthContext';
import { DEFAULT_SHAPE_REGISTRY, opensInViewer } from '@/lib/shapes';
import type { ApiFileAssetDetails, ApiMeasurement, ApiMediaFile } from '@/types/api';

type JsonRecord = Record<string, unknown>;

const SHAPE_LABELS = new Map(DEFAULT_SHAPE_REGISTRY.shapes.map((s) => [s.key as string, s.label]));

type Props = {
  file: ApiMediaFile;
  open: boolean;
  onClose: () => void;
};

const METRIC_LABELS: Record<string, string> = {
  blur_laplacian_var: 'Sharpness',
  mean_luminance: 'Brightness',
  rms_contrast: 'Contrast',
  clipped_highlight_frac: 'Too bright',
  clipped_shadow_frac: 'Too dark',
  file_bytes: 'File size',
  width: 'Width',
  height: 'Height',
  is_equirectangular: '360 image',
  pose_available: 'Position known',
  pose_deviation_m: 'Distance from the planned spot',
  pose_deviation_xy_m: 'Distance along the floor',
  pose_deviation_z_m: 'Height difference',
  pose_deviation_deg: 'Turned away by',
  point_count: 'Points in the scan',
  bbox_extent_m: 'Area covered',
  bbox_max_extent_m: 'Longest side',
  bbox_volume_m3: 'Space covered',
  intensity_nonzero_frac: 'Points with brightness',
  intensity_sampled_points: 'Points checked',
};

type MetricHelpContent = {
  description: string;
  interpretation: string;
  threshold: string;
  thresholdType: 'gate' | 'advisory' | 'informational';
};

// Keep these values aligned with robot/capture_quality.py::ADVISORY_THRESHOLDS.
// Existing quality records do not store the thresholds that evaluated them, so
// this UI documents the schema-1 limits currently used by the robot.
const METRIC_HELP: Record<string, MetricHelpContent> = {
  blur_laplacian_var: {
    description: 'How sharp the picture is.',
    interpretation: 'Higher is sharper. A plain wall can also give a low number.',
    threshold: 'Good: 60 or more.',
    thresholdType: 'gate',
  },
  mean_luminance: {
    description: 'How bright the picture is, from 0 (black) to 255 (white).',
    interpretation: 'Very low is too dark, very high is too bright.',
    threshold: 'Good: 25 to 235.',
    thresholdType: 'gate',
  },
  rms_contrast: {
    description: 'How much the light and dark parts differ.',
    interpretation: 'Higher means more contrast. It does not make a picture good or bad.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  clipped_highlight_frac: {
    description: 'How much of the picture is so bright that detail is lost.',
    interpretation: 'Lower is better.',
    threshold: 'Good: 15% or less.',
    thresholdType: 'gate',
  },
  clipped_shadow_frac: {
    description: 'How much of the picture is so dark that detail is lost.',
    interpretation: 'Lower is better.',
    threshold: 'Good: 25% or less.',
    thresholdType: 'gate',
  },
  file_bytes: {
    description: 'How big the file is.',
    interpretation: 'An unusually small file can mean something went wrong.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  width: {
    description: 'How many pixels wide the picture is.',
    interpretation: 'More pixels show more detail.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  height: {
    description: 'How many pixels high the picture is.',
    interpretation: 'More pixels show more detail.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  is_equirectangular: {
    description: 'Whether this picture shows everything around the robot.',
    interpretation: 'For a 360 image, only the middle part is checked for quality.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  pose_available: {
    description: 'Whether the robot knew where it was when it captured this.',
    interpretation: 'Without it, the distance from the planned spot is unknown.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  pose_deviation_m: {
    description: 'How far the robot was from the planned spot.',
    interpretation: 'Lower is better.',
    threshold: 'Good: 0.35 m or less.',
    thresholdType: 'advisory',
  },
  pose_deviation_xy_m: {
    description: 'How far the robot was from the planned spot, measured along the floor.',
    interpretation: 'Lower is better.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  pose_deviation_z_m: {
    description: 'How much higher or lower the robot was than planned.',
    interpretation: 'Closer to zero is better.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  pose_deviation_deg: {
    description: 'How far the robot was turned away from the planned direction.',
    interpretation: 'Lower is better.',
    threshold: 'Good: 15° or less.',
    thresholdType: 'advisory',
  },
  point_count: {
    description: 'How many points the 3D scan has.',
    interpretation: 'A very low number can mean the scan is incomplete.',
    threshold: 'Good: 50,000 or more.',
    thresholdType: 'advisory',
  },
  bbox_extent_m: {
    description: 'Length, width and height of the area the scan covers.',
    interpretation: 'Shows how much of the place was scanned.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  bbox_max_extent_m: {
    description: 'The longest side of the area the scan covers.',
    interpretation: 'A very small number can mean that almost nothing was scanned.',
    threshold: 'Good: 1 m or more.',
    thresholdType: 'advisory',
  },
  bbox_volume_m3: {
    description: 'How much space the scan covers.',
    interpretation: 'A few stray points can make this number too big.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  intensity_nonzero_frac: {
    description: 'How many of the points also recorded how bright the surface is.',
    interpretation: 'A low number does not mean the shapes are wrong.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
  intensity_sampled_points: {
    description: 'How many points were looked at for this check.',
    interpretation: 'Only part of a big scan is checked, to save time.',
    threshold: 'For information only.',
    thresholdType: 'informational',
  },
};

const IMAGE_GATE_METRICS = [
  'blur_laplacian_var',
  'mean_luminance',
  'clipped_highlight_frac',
  'clipped_shadow_frac',
];

const ROBOT_METADATA_FIELDS = [
  { key: 'capture_outputs', label: 'Ordered' },
  { key: 'source', label: 'Started by' },
  { key: 'scheduled_for', label: 'Planned for' },
  { key: 'agent_robot_id', label: 'Robot' },
  { key: 'navigation_result', label: 'Drive to the stop' },
  { key: 'waypoint_index', label: 'Stop number' },
  { key: 'waypoint_count', label: 'Stops on the route' },
  { key: 'target_waypoint_pose', label: 'Planned position' },
  { key: 'pose', label: 'Actual position' },
  { key: 'sensor', label: 'Device' },
  { key: 'captured_at', label: 'Captured at' },
  { key: 'captured_at_utc', label: 'Captured at' },
] as const;

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function humanize(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** The server's times are UTC, sometimes without saying so. */
function utcTime(value: string): string {
  return new Date(/(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}Z`).toLocaleString();
}

function formatBytes(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return 'Not recorded';
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let amount = value / 1024;
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024;
    unit += 1;
  }
  return `${amount.toFixed(amount >= 100 ? 0 : amount >= 10 ? 1 : 2)} ${units[unit]}`;
}

function formatMetricValue(key: string, value: unknown): string {
  if (value == null) return 'Not available';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    return value.map((item) => typeof item === 'number' ? item.toFixed(3) : String(item)).join(' × ');
  }
  if (typeof value === 'number') {
    if (key === 'file_bytes') return formatBytes(value);
    if (key.endsWith('_frac')) return `${(value * 100).toFixed(2)}%`;
    if (key.endsWith('_deg')) return `${value.toFixed(2)}°`;
    if (key.endsWith('_m')) return `${value.toFixed(3)} m`;
    if (key.endsWith('_m3')) return `${value.toFixed(3)} m³`;
    if (key === 'point_count' || key === 'intensity_sampled_points' || key === 'width' || key === 'height') {
      return value.toLocaleString();
    }
    return value.toLocaleString(undefined, { maximumFractionDigits: 5 });
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

const DRIVE_RESULTS: Record<string, string> = { SUCCEEDED: 'Arrived', ABORTED: "Couldn't get there", FAILED: "Couldn't get there", CANCELED: 'Cancelled', CANCELLED: 'Cancelled' };

/** "x 1.000 m, y 2.000 m, height 0.000 m, facing 90.0°", or null when it isn't a position. */
function formatPosition(value: unknown): string | null {
  const pose = asRecord(value);
  if (!pose || typeof pose.x !== 'number' || typeof pose.y !== 'number') return null;
  const parts = [`x ${pose.x.toFixed(3)} m`, `y ${pose.y.toFixed(3)} m`];
  if (typeof pose.z === 'number') parts.push(`height ${pose.z.toFixed(3)} m`);
  const [qx, qy, qz, qw] = [pose.qx, pose.qy, pose.qz, pose.qw];
  let facing: number | null = null;
  if (typeof qz === 'number' && typeof qw === 'number') {
    const [x, y] = [typeof qx === 'number' ? qx : 0, typeof qy === 'number' ? qy : 0];
    facing = Math.atan2(2 * (qw * qz + x * y), 1 - 2 * (y * y + qz * qz));
  } else if (typeof pose.yaw === 'number') {
    facing = pose.yaw;
  }
  if (facing !== null) parts.push(`facing ${((facing * 180) / Math.PI).toFixed(1)}°`);
  return parts.join(', ');
}

function formatMetadataValue(key: string, value: unknown): string {
  if (value == null) return '—';
  const position = formatPosition(value);
  if (position) return position;
  if (key === 'capture_outputs' && Array.isArray(value)) {
    return value.map((item) => (item === 'image' ? '360 image' : SHAPE_LABELS.get(String(item)) ?? humanize(String(item)))).join(', ') || '—';
  }
  if (key === 'navigation_result') return DRIVE_RESULTS[String(value).toUpperCase()] ?? humanize(String(value).toLowerCase());
  if (key === 'source') return humanize(String(value));
  if (/^(captured_at|scheduled_for)/.test(key) && !Number.isNaN(Date.parse(String(value)))) return utcTime(String(value));
  if (Array.isArray(value)) return value.map(String).join(', ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString(undefined, { maximumFractionDigits: 6 });
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
}

/** "blur_laplacian_var_low" -> "Sharpness". */
function flagWords(flags: string[]): string {
  const words = flags.map((flag) => {
    const metric = Object.keys(METRIC_LABELS).sort((a, b) => b.length - a.length).find((key) => flag === key || flag.startsWith(`${key}_`));
    return metric ? METRIC_LABELS[metric] : humanize(flag);
  });
  return [...new Set(words)].join(', ');
}

function metricIsFlagged(metric: string, flags: string[]): boolean {
  return flags.some((flag) => flag === metric || flag.startsWith(`${metric}_`));
}

function MetricHelp({ metric, label }: { metric: string; label: string }) {
  const help = METRIC_HELP[metric] ?? {
    description: `${label}, as the robot recorded it.`,
    interpretation: '',
    threshold: 'For information only.',
    thresholdType: 'informational' as const,
  };
  const thresholdClass = help.thresholdType === 'gate'
    ? 'text-emerald-300'
    : help.thresholdType === 'advisory'
      ? 'text-amber-300'
      : 'text-ink-300';

  return (
    <span className="group relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={`Explain ${label}`}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-ink-400 outline-none transition hover:bg-base-800 hover:text-amber-300 focus-visible:ring-1 focus-visible:ring-amber-400 focus-visible:text-amber-300"
      >
        <CircleHelp size={12} />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-50 mt-1.5 hidden w-64 -translate-x-1/2 rounded-md border border-base-700 bg-base-900 p-3 text-left shadow-xl shadow-black/50 group-hover:block group-focus-within:block"
      >
        <span className="block text-[11px] font-medium leading-relaxed text-ink-100">{help.description}</span>
        <span className="mt-1.5 block text-[10px] leading-relaxed text-ink-400">{help.interpretation}</span>
        <span className={`mt-2 block border-t border-base-700 pt-2 text-[10px] font-semibold leading-relaxed ${thresholdClass}`}>
          {help.threshold}
        </span>
      </span>
    </span>
  );
}

function MetricGrid({ checks, flags, only }: { checks: JsonRecord; flags: string[]; only?: string[] }) {
  const entries = Object.entries(checks).filter(([key, value]) => value != null && (!only || only.includes(key)));
  if (!entries.length) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map(([key, value]) => {
        const flagged = metricIsFlagged(key, flags);
        const label = METRIC_LABELS[key] ?? humanize(key);
        return (
          <div key={key} className="relative rounded-md border border-base-800 bg-base-950/55 px-3 py-2.5">
            <div className="flex items-center gap-1.5">
              <p className="min-w-0 truncate text-[11px] text-ink-400" title={label}>
                {label}
              </p>
              <MetricHelp metric={key} label={label} />
            </div>
            <p className={`mt-1 break-words font-mono text-[12px] ${flagged ? 'text-amber-200' : 'text-white'}`}>
              {formatMetricValue(key, value)}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function OverviewRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid gap-1 border-b border-base-800/80 py-2.5 last:border-0 sm:grid-cols-[150px_1fr] sm:gap-4">
      <dt className="text-[11px] text-ink-400">{label}</dt>
      <dd className={`min-w-0 break-words text-[12px] text-ink-100 ${mono ? 'font-mono' : ''}`}>{value}</dd>
    </div>
  );
}

function gatePresentation(gate: JsonRecord | null): { label: string; className: string } {
  if (!gate) return { label: 'Not checked', className: 'bg-base-800 text-ink-300' };
  const mode = String(gate.mode ?? 'observe');
  const passed = gate.passed === true;
  const outcome = String(gate.outcome ?? '');
  if (mode === 'observe') {
    return passed
      ? { label: 'Looks good', className: 'bg-emerald-500/15 text-emerald-300' }
      : { label: 'Worth checking', className: 'bg-amber-500/15 text-amber-200' };
  }
  if (passed) {
    return {
      label: outcome === 'passed_after_retry' ? 'Good after another try' : 'Looks good',
      className: 'bg-emerald-500/15 text-emerald-300',
    };
  }
  return { label: 'Best try kept, worth checking', className: 'bg-amber-500/15 text-amber-200' };
}

function QualityGateAttempts({ gate }: { gate: JsonRecord }) {
  const attempts = Array.isArray(gate.attempts) ? gate.attempts.map(asRecord).filter(Boolean) as JsonRecord[] : [];
  if (!attempts.length) return null;

  return (
    <div className="mt-4 space-y-2">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400">Tries</p>
      {attempts.map((attempt, index) => {
        const attemptGate = asRecord(attempt.gate);
        const attemptQuality = asRecord(attempt.quality);
        const checks = asRecord(attemptQuality?.checks) ?? {};
        const flags = stringArray(attemptGate?.flags);
        const selected = attempt.selected === true;
        const passed = attemptGate?.passed === true;
        const captureError = typeof attempt.capture_error === 'string' ? attempt.capture_error : null;
        return (
          <div key={String(attempt.attempt ?? index + 1)} className={`rounded-md border p-3 ${selected ? 'border-amber-500/50 bg-amber-500/5' : 'border-base-800 bg-base-950/30'}`}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-white">Try {String(attempt.attempt ?? index + 1)}</span>
                {selected && <span className="rounded-sm bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-300">Kept</span>}
              </div>
              <span className={`text-[11px] ${captureError || !passed ? 'text-amber-300' : 'text-emerald-300'}`}>
                {captureError ? 'Failed' : passed ? 'Good' : 'Worth checking'}
              </span>
            </div>
            {captureError ? (
              <p className="break-words text-[11px] text-amber-200">This try failed, so the robot tried again.</p>
            ) : (
              <MetricGrid checks={checks} flags={flags} only={IMAGE_GATE_METRICS} />
            )}
            {flags.length > 0 && (
              <p className="mt-2 text-[10px] text-amber-200/80">{flagWords(flags)}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Which payload made the file and which robot stop it belongs to, with the
 *  numbers taken at that stop (flexible payload data). */
function PayloadAndStop({ details, isAdmin }: { details: ApiFileAssetDetails; isAdmin: boolean }) {
  const payload = details.payload ?? null;
  const capture = details.capture ?? null;
  const [measurements, setMeasurements] = useState<ApiMeasurement[] | null>(null);

  useEffect(() => {
    if (!capture?.id || !capture.measurement_count) return;
    let cancelled = false;
    getCapture(capture.id)
      .then((c) => { if (!cancelled) setMeasurements(c.measurements); })
      .catch(() => { if (!cancelled) setMeasurements([]); });
    return () => { cancelled = true; };
  }, [capture?.id, capture?.measurement_count]);

  if (!payload && !capture) return null;
  const payloadName = payload ? deviceName(String(payload.name ?? payload.model ?? payload.id ?? payload.kind ?? 'Unknown')) : null;
  const notes = Array.isArray(payload?.capture_link_notes) ? (payload?.capture_link_notes as unknown[]).map(String) : [];

  return (
    <section>
      <h3 className="mb-3 font-display text-[15px] font-semibold text-white">Payload and stop</h3>
      <dl className="rounded-md border border-base-800 bg-base-950/30 px-4">
        {payloadName && <OverviewRow label="Captured by" value={payloadName} />}
        {isAdmin && payload?.kind && <OverviewRow label="Payload kind" value={humanize(String(payload.kind))} />}
        {isAdmin && payload?.serial && <OverviewRow label="Serial" value={String(payload.serial)} mono />}
        {payload?.requested_media_type && (
          <OverviewRow
            label="Viewing"
            value="SiteScope can't show this kind of file, so it is kept for download."
          />
        )}
        {capture && (
          <>
            <OverviewRow label="Robot stop" value={capture.waypoint_name ?? capture.waypoint_key ?? 'Unnamed stop'} />
            <OverviewRow label="Stopped at" value={utcTime(capture.captured_at)} />
            {capture.robot_username && <OverviewRow label="Robot" value={capture.robot_username} />}
            {isAdmin && capture.mission_id && (
              <OverviewRow label="Mission" value={`${capture.mission_id.slice(0, 8)}… · stop ${capture.step_index ?? '?'}`} mono />
            )}
          </>
        )}
        {isAdmin && notes.map((note) => <OverviewRow key={note} label="Note" value={note} />)}
      </dl>
      {capture ? (
        <Link href={stopHref(capture.id)} className="mt-2 inline-flex text-[12px] text-amber-400 hover:text-amber-300">
          Open the robot stop: everything captured there →
        </Link>
      ) : null}
      {measurements && measurements.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {measurements.map((m) => (
            <div key={m.id} className={`rounded-md border px-3 py-2 ${m.file_id === details.id ? 'border-amber-500/40 bg-amber-500/5' : 'border-base-800 bg-base-950/55'}`}>
              <p className="truncate text-[11px] text-ink-400" title={m.name}>{measurementLabel(m.name)}</p>
              <p className="mt-0.5 font-mono text-[12px] text-white">{formatMeasurement(m.value, m.unit)}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function AssetDetailsModal({ file, open, onClose }: Props) {
  const [details, setDetails] = useState<ApiFileAssetDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = useAuth().user?.is_admin ?? false;
  const contentUrl = file.full_src || `/api/files/${file.id}/content`;
  const viewable = opensInViewer(file.type);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetails(null);
    getFileAssetDetails(file.id)
      .then((result) => {
        if (!cancelled) setDetails(result);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Could not load file details.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [open, file.id]);

  const metadata = details?.metadata ?? {};
  const robot = asRecord(metadata.robot);
  const quality = asRecord(robot?.quality);
  const checks = asRecord(quality?.checks) ?? {};
  const qualityFlags = stringArray(quality?.advisory_flags);
  const gate = asRecord(robot?.quality_gate);
  const gateBadge = gatePresentation(gate);
  const captureMetadata = useMemo(
    () => robot
      ? ROBOT_METADATA_FIELDS.flatMap(({ key, label }) => (
        robot[key] != null && !(Array.isArray(robot[key]) && !(robot[key] as unknown[]).length)
          ? [{ key, label, value: robot[key] }]
          : []
      ))
      : [],
    [robot],
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="File details"
      subtitle={details?.display_name ?? file.file_name}
      footer={
        <div className="flex items-center gap-2">
          {!viewable && (
            <a
              href={contentUrl}
              download={details?.display_name ?? file.file_name}
              className="inline-flex items-center gap-1.5 rounded-md border border-base-700 px-3.5 py-1.5 text-[13px] font-medium text-ink-100 transition hover:border-ink-400 hover:text-white"
            >
              <Download size={14} /> Download
            </a>
          )}
          <button type="button" onClick={onClose} className="rounded-md bg-amber-500 px-3.5 py-1.5 text-[13px] font-semibold text-base-950 transition hover:bg-amber-400">
            Close
          </button>
        </div>
      }
    >
      {loading && (
        <div className="flex min-h-48 items-center justify-center gap-2 text-[13px] text-ink-400">
          <Loader2 size={16} className="animate-spin text-amber-400" />
          Loading…
        </div>
      )}

      {!loading && error && (
        <div className="rounded-md border border-red-800/60 bg-red-950/30 p-4">
          <p className="text-[13px] text-red-200">{error}</p>
        </div>
      )}

      {!loading && details && (
        <div className="space-y-6">
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-[15px] font-semibold text-white">File</h3>
              <span className="rounded-sm bg-base-800 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-300">
                {SHAPE_LABELS.get(details.media_type) ?? details.media_type}
              </span>
            </div>
            <dl className="rounded-md border border-base-800 bg-base-950/30 px-4">
              <OverviewRow label="Name" value={details.display_name} />
              <OverviewRow label="Project" value={details.project_name} />
              <OverviewRow label="Room" value={details.room_name} />
              <OverviewRow label="Capture date" value={details.capture_date} mono />
              <OverviewRow label="Uploaded" value={utcTime(details.created_at)} />
              <OverviewRow label="File size" value={formatBytes(details.file_size)} />
              {isAdmin ? <OverviewRow label="Content type" value={details.content_type ?? 'Not recorded'} mono /> : null}
            </dl>
            {file.type === 'other' && (
              <p className="mt-2 text-[11px] text-ink-400">
                Download only: SiteScope keeps this file but can&apos;t show it. Use Download to open it.
              </p>
            )}
            {details.media_type === 'audio' && (
              <div className="mt-3"><AudioPlayer src={contentUrl} /></div>
            )}
          </section>

          <PayloadAndStop details={details} isAdmin={isAdmin} />

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-[15px] font-semibold text-white">Quality checks</h3>
                <p className="mt-0.5 text-[11px] text-ink-400">
                  {quality ? 'Checked by the robot when it was captured.' : 'This file was not checked.'}
                </p>
              </div>
              {quality && <span className={`rounded-sm px-2 py-1 text-[10px] font-semibold ${gateBadge.className}`}>{gateBadge.label}</span>}
            </div>

            {quality ? (
              <>
                <MetricGrid checks={checks} flags={qualityFlags} />
                {qualityFlags.length > 0 && (
                  <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-700/40 bg-amber-500/5 px-3 py-2.5">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-400" />
                    <p className="text-[11px] leading-relaxed text-amber-100">Worth checking: {flagWords(qualityFlags)}</p>
                  </div>
                )}
                {qualityFlags.length === 0 && Object.keys(checks).length > 0 && (
                  <div className="mt-3 flex items-center gap-2 text-[11px] text-emerald-300">
                    <CheckCircle2 size={14} /> Nothing looks wrong with this file.
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-md border border-base-800 bg-base-950/30 px-4 py-5 text-[12px] text-ink-400">
                Only files captured by the robot are checked. This one was uploaded by a person, or is older than the checks.
              </div>
            )}

            {gate && isAdmin && (
              <div className="mt-4 rounded-md border border-base-800 bg-base-950/30 p-4">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div><p className="text-[10px] text-ink-400">Mode</p><p className="mt-1 text-[12px] text-white">{humanize(String(gate.mode ?? 'observe'))}</p></div>
                  <div><p className="text-[10px] text-ink-400">Outcome</p><p className="mt-1 text-[12px] text-white">{humanize(String(gate.outcome ?? 'observed'))}</p></div>
                  <div><p className="text-[10px] text-ink-400">Attempts</p><p className="mt-1 text-[12px] text-white">{String(gate.attempt_count ?? 1)} / {String(gate.max_attempts ?? 1)}</p></div>
                  <div><p className="text-[10px] text-ink-400">Selected</p><p className="mt-1 text-[12px] text-white">Capture {String(gate.selected_attempt ?? 1)}</p></div>
                </div>
                <QualityGateAttempts gate={gate} />
              </div>
            )}
          </section>

          {captureMetadata.length > 0 && (
            <section>
              <details className="group rounded-md border border-base-800 bg-base-950/30">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 transition hover:bg-base-900/40">
                  <h3 className="font-display text-[15px] font-semibold text-white">Robot details</h3>
                  <ChevronDown size={14} className="ml-auto text-ink-400 transition-transform group-open:rotate-180" />
                </summary>
                <dl className="border-t border-base-800 px-4">
                  {captureMetadata.map(({ key, label, value }) => (
                    <OverviewRow key={key} label={label} value={formatMetadataValue(key, value)} />
                  ))}
                </dl>
              </details>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}

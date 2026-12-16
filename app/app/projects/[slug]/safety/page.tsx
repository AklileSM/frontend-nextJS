'use client';

/**
 * Project safety dashboard (BPMN 11 "Review the safety dashboard"). Everything comes from the
 * latest finished safety check of each panorama. Compliance counts only people a reviewer or the
 * AI decided; people waiting for review, not judgeable or missed, unreadable views and failed
 * checks are shown apart, and a room with any of them is "incomplete", never clear.
 */
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, CircleDashed, HardHat, RefreshCw } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { listProjects } from '@/services/apiClient';
import { setViewerContext, setViewerFocus } from '@/components/explorer/viewerContext';
import { DismissButton, SAFETY_COLORS, type Review } from '@/components/viewers/SafetyCheckPanel';
import { plainSafetyError, plainSafetyReason } from '@/lib/safetyWording';
import { reviewSafetyFinding } from '@/services/api/safety';
import { SAFETY_REVIEWED_EVENT } from '@/hooks/useSafetyAlerts';
import {
  getMissionSafety,
  getSafetySummary,
  type AwaitingFinding,
  type MissionSafety,
  type RoomSafety,
  type SafetyCounts,
  type SafetySummary,
} from '@/services/api/safetyDashboard';
import type { ApiProject } from '@/types/api';

export const dynamic = 'force-dynamic';

/* Status colors, the same as the safety panel in the viewer. Always paired with a text label. */
const COLOR = {
  compliant: SAFETY_COLORS.compliant,
  violation: SAFETY_COLORS.confirmed,
  awaiting: SAFETY_COLORS.uncertain,
};

const SERIES: Array<{ key: 'compliant' | 'violations' | 'awaiting_review'; label: string; color: string }> = [
  { key: 'compliant', label: 'Compliant', color: COLOR.compliant },
  { key: 'violations', label: 'Confirmed violation', color: COLOR.violation },
  { key: 'awaiting_review', label: 'Awaiting review', color: COLOR.awaiting },
];

function pct(value: number | null): string {
  return value === null ? '-' : `${Math.round(value * 100)}%`;
}

function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Why a room or the project is not complete, in plain words. */
function gaps(c: SafetyCounts): string[] {
  const out: string[] = [];
  if (c.awaiting_review) out.push(`${c.awaiting_review} awaiting review`);
  if (c.missed_by_ai) out.push(`${c.missed_by_ai} missed by the AI`);
  if (c.not_judgeable) out.push(`${c.not_judgeable} too small or hidden to check`);
  if (c.views_unchecked) out.push(`${c.views_unchecked} part${c.views_unchecked === 1 ? '' : 's'} of a panorama not checked`);
  if (c.checks_failed) out.push(`${c.checks_failed} check${c.checks_failed === 1 ? '' : 's'} did not finish`);
  if (c.checks_running) out.push(`${c.checks_running} check${c.checks_running === 1 ? '' : 's'} still running`);
  return out;
}

function StatTile({ label, value, detail, tone }: {
  label: string;
  value: string;
  detail?: string;
  tone?: 'good' | 'bad' | 'warn';
}) {
  const icon = tone === 'good' ? <CheckCircle2 size={14} style={{ color: COLOR.compliant }} />
    : tone === 'bad' ? <AlertTriangle size={14} style={{ color: COLOR.violation }} />
      : tone === 'warn' ? <CircleDashed size={14} style={{ color: COLOR.awaiting }} /> : null;
  return (
    <div className="rounded-lg border border-base-800 bg-base-900/30 p-4">
      <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-400">
        {icon}
        {label}
      </p>
      <p className="mt-2 font-display text-[28px] font-semibold leading-none tracking-tight text-white">{value}</p>
      {detail ? <p className="mt-2 text-[12px] leading-snug text-ink-300">{detail}</p> : null}
    </div>
  );
}

function ByDateChart({ rows }: { rows: SafetySummary['by_date'] }) {
  const data = rows.map((r) => ({ ...r, label: formatDate(r.capture_date) }));
  return (
    <div className="rounded-lg border border-base-800 bg-base-900/30 p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-amber-500">By capture date</p>
          <h3 className="mt-1 font-display text-[18px] font-semibold tracking-tight text-white">People checked</h3>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-200" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      </div>
      {data.length ? (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke="#2a2a2a" />
            <XAxis dataKey="label" tick={{ fill: '#9ca3af', fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: '#9ca3af', fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip
              cursor={{ fill: 'rgba(255,255,255,0.04)' }}
              contentStyle={{ background: '#111', border: '1px solid #333', borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: '#fff' }}
              itemStyle={{ color: '#e5e7eb' }}
            />
            {SERIES.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId="people"
                fill={s.color}
                stroke="#111"
                strokeWidth={2}
                maxBarSize={48}
                radius={i === SERIES.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <p className="py-10 text-center text-[13px] text-ink-400">No finished safety checks yet.</p>
      )}
    </div>
  );
}

function RoomTable({ rooms }: { rooms: RoomSafety[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-base-800 bg-base-900/30">
      <table className="w-full min-w-[720px] text-left text-[13px]">
        <thead className="border-b border-base-800 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400">
          <tr>
            <th className="px-4 py-3 font-normal">Room</th>
            <th className="px-3 py-3 text-right font-normal">Panoramas</th>
            <th className="px-3 py-3 text-right font-normal">People</th>
            <th className="px-3 py-3 text-right font-normal">Compliant</th>
            <th className="px-3 py-3 text-right font-normal">Violations</th>
            <th className="px-3 py-3 text-right font-normal">Compliance</th>
            <th className="px-4 py-3 font-normal">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-base-800/70">
          {rooms.map((r) => {
            const missing = gaps(r);
            return (
              <tr key={r.room_id} className="text-ink-200">
                <td className="px-4 py-3">
                  <p className="text-white">{r.room_name}</p>
                  {r.last_capture_date ? (
                    <p className="text-[11px] text-ink-400">Latest capture {formatDate(r.last_capture_date)}</p>
                  ) : null}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{r.panoramas_checked}</td>
                <td className="px-3 py-3 text-right tabular-nums">{r.people}</td>
                <td className="px-3 py-3 text-right tabular-nums">{r.compliant}</td>
                <td className="px-3 py-3 text-right tabular-nums">{r.violations}</td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {pct(r.compliance)}
                  <span className="ml-1 text-[11px] text-ink-400">
                    ({r.compliant}/{r.compliant + r.violations})
                  </span>
                </td>
                <td className="px-4 py-3">
                  {missing.length || r.incomplete ? (
                    <span className="inline-flex items-start gap-1.5 text-[12px]" style={{ color: COLOR.awaiting }}>
                      <CircleDashed size={13} className="mt-px shrink-0" />
                      <span>Incomplete{missing.length ? `: ${missing.join(', ')}` : ': 360 image not checked'}</span>
                    </span>
                  ) : r.panoramas_checked ? (
                    <span className="inline-flex items-center gap-1.5 text-[12px]" style={{ color: COLOR.compliant }}>
                      <CheckCircle2 size={13} /> Complete
                    </span>
                  ) : (
                    <span className="text-[12px] text-ink-400">No finished check</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function formatTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);   // the backend sends UTC
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Where a trip's safety result stands, in words. */
function tripState(m: MissionSafety): { text: string; tone: 'good' | 'warn' | 'bad' | 'muted' } {
  if (!m.trip_over) return { text: 'Trip in progress', tone: 'muted' };
  if (!m.panoramas) return { text: 'No 360 images uploaded', tone: 'warn' };
  if (m.final) {
    if (m.totals.violations) return { text: 'Final, with violations', tone: 'bad' };
    return m.totals.incomplete ? { text: 'Final, some not checked', tone: 'warn' } : { text: 'Final', tone: 'good' };
  }
  if (m.totals.checks_running) return { text: 'Checks still running', tone: 'muted' };
  return { text: 'Not final yet', tone: 'warn' };
}

function TripList({ trips }: { trips: MissionSafety[] }) {
  return (
    <ul className="space-y-2">
      {trips.map((m) => {
        const state = tripState(m);
        const color = state.tone === 'good' ? COLOR.compliant : state.tone === 'bad' ? COLOR.violation
          : state.tone === 'warn' ? COLOR.awaiting : undefined;
        const decided = m.totals.compliant + m.totals.violations;
        const missing = [
          ...gaps(m.totals),
          ...(m.panoramas_without_check ? [`${m.panoramas_without_check} 360 image${m.panoramas_without_check === 1 ? '' : 's'} not checked`] : []),
        ];
        return (
          <li key={m.mission_id} className="rounded-lg border border-base-800 bg-base-900/30">
            <details>
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-[13px]">
                <span className="min-w-[180px] text-white">
                  {m.name ?? 'Robot trip'}
                  <span className="ml-2 text-[11px] text-ink-400">{formatTime(m.started_at) || formatDate(m.capture_date)}</span>
                </span>
                <span className="tabular-nums text-ink-200">
                  Compliance {pct(m.totals.compliance)}
                  <span className="ml-1 text-[11px] text-ink-400">({m.totals.compliant}/{decided})</span>
                </span>
                <span className="text-ink-300">{m.rooms.length} room{m.rooms.length === 1 ? '' : 's'} · {m.panoramas} 360 image{m.panoramas === 1 ? '' : 's'}</span>
                <span className="text-[12px]" style={{ color }}>{state.text}</span>
              </summary>
              <div className="space-y-2 border-t border-base-800 p-3">
                {missing.length ? (
                  <p className="text-[12px]" style={{ color: COLOR.awaiting }}>
                    {m.final ? 'Not covered' : 'Not final yet'}: {missing.join(', ')}.
                  </p>
                ) : null}
                {m.rooms.length ? <RoomTable rooms={m.rooms} /> : (
                  <p className="text-[12px] text-ink-400">This trip uploaded no 360 images.</p>
                )}
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

function AwaitingCard({ item, busy, onOpen, onReview }: {
  item: AwaitingFinding;
  busy: boolean;
  onOpen: (item: AwaitingFinding) => void;
  onReview: (item: AwaitingFinding, ...args: Parameters<Review>) => void;
}) {
  const flagged = item.ai_status === 'suspected';
  const missing = [item.hard_hat === 'no' ? 'no hard hat' : null, item.vest === 'no' ? 'no hi-vis' : null]
    .filter(Boolean)
    .join(', ');
  const why = plainSafetyReason(item);
  return (
    <li className="flex gap-3 rounded-lg border border-base-800 bg-base-950/60 p-3">
      {item.evidence_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.evidence_url} alt="The person to review" className="h-20 w-20 shrink-0 rounded object-cover" />
      ) : (
        <div className="h-20 w-20 shrink-0 rounded bg-base-800" />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[13px] font-medium"
           style={{ color: flagged ? COLOR.violation : COLOR.awaiting }}>
          {flagged ? <AlertTriangle size={13} /> : <CircleDashed size={13} />}
          {flagged ? (missing ? `Possible issue: ${missing}` : 'Possible issue') : 'Not sure'}
        </p>
        <p className="mt-1 text-[12px] text-ink-200">
          {item.room_name} · {formatDate(item.capture_date)}
        </p>
        {item.activity ? <p className="mt-1 text-[11px] text-ink-300">Seems to be: {item.activity}</p> : null}
        {why ? <p className="mt-1 text-[11px] text-ink-400">{why}</p> : null}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpen(item)}
            className="rounded-md border border-base-700 px-2.5 py-1 text-[12px] text-ink-200 transition hover:border-ink-400 hover:text-white"
          >
            Review in panorama
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onReview(item, 'confirmed')}
            className="rounded-md border border-red-500/60 px-2.5 py-1 text-[12px] text-red-200 transition hover:bg-red-500/10 disabled:opacity-50"
          >
            Confirm issue
          </button>
          <DismissButton busy={busy} onReview={(status, reason) => onReview(item, status, reason)} />
        </div>
      </div>
    </li>
  );
}

export default function ProjectSafetyPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const [project, setProject] = useState<ApiProject | null>(null);
  const [summary, setSummary] = useState<SafetySummary | null>(null);
  const [trips, setTrips] = useState<MissionSafety[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    listProjects()
      .then((ps) => { if (!cancelled) setProject(ps.find((p) => p.slug === slug) ?? null); })
      .catch((err) => { if (!cancelled) setError(plainSafetyError(err, 'Could not load the project')); });
    return () => { cancelled = true; };
  }, [slug]);

  const load = useCallback(() => {
    if (!project) return;
    setLoading(true);
    // trips are extra: an older backend without the endpoint just shows none
    getMissionSafety(project.id).then(setTrips).catch(() => setTrips([]));
    getSafetySummary(project.id)
      .then((s) => { setSummary(s); setError(null); })
      .catch((err) => setError(plainSafetyError(err, 'Could not load the safety results')))
      .finally(() => setLoading(false));
  }, [project]);

  useEffect(load, [load]);

  const [busyId, setBusyId] = useState<string | null>(null);
  const review = useCallback(async (item: AwaitingFinding, ...[status, reason]: Parameters<Review>) => {
    setBusyId(item.finding_id);
    try {
      await reviewSafetyFinding(item.finding_id, status, undefined, reason);
      window.dispatchEvent(new Event(SAFETY_REVIEWED_EVENT));
      load();
    } catch (err) {
      setError(plainSafetyError(err, 'Could not save the review'));
    } finally {
      setBusyId(null);
    }
  }, [load]);

  const openPanorama = useCallback((item: AwaitingFinding) => {
    setViewerFocus({ fileId: item.file.id, findingId: item.finding_id, lon: item.lon, lat: item.lat });
    setViewerContext({
      file: item.file,
      roomSlug: item.room_slug,
      projectSlug: slug,
      date: item.capture_date,
      origin: 'project',
    });
    router.push('/app/viewer/panorama');
  }, [router, slug]);

  const t = summary?.totals;
  const decided = t ? t.compliant + t.violations : 0;
  const accuracy = useMemo(() => {
    const rows = summary?.accuracy ?? [];
    const right = rows.reduce((n, r) => n + r.ai_right, 0);
    const wrong = rows.reduce((n, r) => n + r.ai_wrong, 0);
    return { right, wrong, judged: right + wrong };
  }, [summary]);
  const projectGaps = t ? gaps(t) : [];

  return (
    <div className="px-6 py-10 sm:px-8 lg:px-12 xl:px-16">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-[0.22em] text-amber-500">
            <HardHat size={14} /> Safety · {project?.name ?? slug}
          </p>
          <h1 className="mt-4 font-display text-[36px] font-semibold leading-[1.1] tracking-[-0.018em] text-white">
            Safety check
          </h1>
          <p className="mt-2 max-w-[70ch] text-[14px] leading-relaxed text-ink-300">
            Who is wearing a hard hat and hi-vis, from the latest check of each panorama. Anyone the AI flags or is
            not sure about waits for a person to decide.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/app/projects/${slug}`}
            className="rounded-md border border-base-700 px-3 py-1.5 text-[13px] text-ink-200 transition hover:border-ink-400 hover:text-white"
          >
            Project home
          </Link>
          <button
            type="button"
            onClick={load}
            disabled={loading || !project}
            className="inline-flex items-center gap-1.5 rounded-md border border-base-700 px-3 py-1.5 text-[13px] text-ink-200 transition hover:border-ink-400 hover:text-white disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </section>

      {error ? (
        <p className="mt-8 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-[13px] text-red-200">{error}</p>
      ) : null}

      {t ? (
        <>
          <section className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Totals">
            <StatTile
              label="Compliance"
              value={pct(t.compliance)}
              detail={decided ? `${t.compliant} of ${decided} people with a clear result` : 'No clear results yet'}
              tone={t.compliance === null ? undefined : t.violations ? 'bad' : 'good'}
            />
            <StatTile
              label="Confirmed violations"
              value={String(t.violations)}
              detail="Confirmed by a reviewer"
              tone={t.violations ? 'bad' : 'good'}
            />
            <StatTile
              label="Awaiting review"
              value={String(t.awaiting_review)}
              detail="A person needs to look at these"
              tone={t.awaiting_review ? 'warn' : 'good'}
            />
            <StatTile
              label="People checked"
              value={String(t.people)}
              detail={`${t.panoramas_checked} panorama${t.panoramas_checked === 1 ? '' : 's'}${
                t.not_judgeable ? ` · ${t.not_judgeable} too small or hidden to check` : ''}`}
            />
          </section>

          {projectGaps.length ? (
            <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-[13px] text-amber-100">
              <CircleDashed size={14} className="mt-0.5 shrink-0" style={{ color: COLOR.awaiting }} />
              Not complete yet: {projectGaps.join(', ')}. The compliance figure only counts people with a clear result.
            </p>
          ) : null}

          <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[3fr_2fr]">
            <div className="space-y-6">
              <ByDateChart rows={summary!.by_date} />
              <div>
                <h2 className="mb-3 font-display text-[18px] font-semibold tracking-tight text-white">By room</h2>
                {summary!.rooms.length ? (
                  <RoomTable rooms={summary!.rooms} />
                ) : (
                  <p className="text-[13px] text-ink-400">No safety checks in this project yet.</p>
                )}
              </div>
              {trips.length ? (
                <div>
                  <h2 className="mb-1 font-display text-[18px] font-semibold tracking-tight text-white">By robot trip</h2>
                  <p className="mb-3 text-[12px] text-ink-400">
                    Trips with the safety check on, newest first. A trip&apos;s result is final once every 360 image is checked
                    and nobody is waiting for review.
                  </p>
                  <TripList trips={trips} />
                </div>
              ) : null}
              <p className="text-[12px] text-ink-400">
                {accuracy.judged
                  ? `From your reviews, the AI was right about ${accuracy.right} of ${accuracy.judged} people (${pct(
                    accuracy.right / accuracy.judged)}).`
                  : 'Once people have been reviewed, this shows how often the AI was right.'}
              </p>
            </div>

            <section aria-label="Awaiting review">
              <h2 className="mb-1 flex items-center gap-2 font-display text-[18px] font-semibold tracking-tight text-white">
                Needs review
                {t.awaiting_review ? (
                  <span className="rounded-full bg-red-500 px-2 py-px font-mono text-[11px] text-white">{t.awaiting_review}</span>
                ) : null}
              </h2>
              <p className="mb-3 text-[12px] text-ink-400">Possible issues first, then people the AI was not sure about.</p>
              {summary!.awaiting.length ? (
                <ul className="space-y-3">
                  {summary!.awaiting.map((item) => (
                    <AwaitingCard key={item.finding_id} item={item} busy={busyId === item.finding_id}
                      onOpen={openPanorama} onReview={review} />
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 rounded-lg border border-base-800 p-4 text-[13px] text-ink-300">
                  <CheckCircle2 size={14} style={{ color: COLOR.compliant }} /> Nothing waiting for review.
                </p>
              )}
              {t.awaiting_review > summary!.awaiting.length ? (
                <p className="mt-2 text-[12px] text-ink-400">Showing the newest {summary!.awaiting.length}.</p>
              ) : null}
            </section>
          </div>
        </>
      ) : !error ? (
        <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-lg bg-base-800/60" />)}
        </div>
      ) : null}
    </div>
  );
}

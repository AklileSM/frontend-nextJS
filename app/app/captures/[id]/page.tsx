'use client';

/** One robot stop: everything captured there together (flexible payload data, Phase 3).
 *  Header (waypoint, room, time, mission), the images as layers over the 360 photo, the
 *  stop's measurements, and everything else captured there (audio, video, 3D, download only). */

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bot, Clock, Download, ExternalLink, LineChart, MapPin } from 'lucide-react';
import { getCapture, waypointHref } from '@/services/api/captures';
import type { ApiCapture, ApiMediaFile } from '@/types/api';
import { EmptyState } from '@/components/ui/EmptyState';
import { StopLayerView } from '@/components/captures/StopLayerView';
import { AudioPlayer } from '@/components/captures/AudioPlayer';
import { formatMeasurement, measurementLabel } from '@/components/measurements/measurementLabels';
import { setViewerContext, viewerHrefFor } from '@/components/explorer/viewerContext';
import { formatFileSize, opensInViewer, payloadLabel, visualForType } from '@/lib/shapes';

export const dynamic = 'force-dynamic';

function utc(iso: string): Date {
  return new Date(/[zZ]$|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
}

export default function CapturePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [capture, setCapture] = useState<ApiCapture | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getCapture(id)
      .then((c) => { if (!cancelled) setCapture(c); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load this stop.'); });
    return () => { cancelled = true; };
  }, [id]);

  const others = useMemo(
    () => (capture?.files ?? []).filter((f) => f.type !== 'image' && f.type !== 'image360'),
    [capture],
  );

  if (error) {
    return <div className="px-6 py-10 sm:px-8 lg:px-12"><EmptyState icon={MapPin} title="Stop not found" body={error} /></div>;
  }
  if (!capture) {
    return <div className="px-6 py-10 sm:px-8 lg:px-12"><div className="h-64 animate-pulse rounded-xl bg-base-800/40" /></div>;
  }

  const openInViewer = (file: ApiMediaFile) => {
    setViewerContext({
      file,
      roomSlug: capture.room_slug ?? '',
      projectSlug: capture.project_slug ?? '',
      date: capture.capture_date,
      origin: 'project',
    });
    router.push(viewerHrefFor(file));
  };
  const waypointLink = capture.project_slug && capture.waypoint_key ? waypointHref(capture.project_slug, capture.waypoint_key) : null;
  const filesLink = capture.project_slug ? `/app/projects/${capture.project_slug}/files?date=${capture.capture_date}` : null;

  return (
    <div className="px-6 py-10 sm:px-8 lg:px-12 xl:px-16">
      {filesLink ? (
        <Link href={filesLink} className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-400 transition-colors hover:text-white">
          <ArrowLeft size={11} /> Files on {capture.capture_date}
        </Link>
      ) : null}
      <p className="mt-3 font-mono text-[12px] uppercase tracking-[0.22em] text-amber-500">Robot stop</p>
      <h1 className="mt-1 font-display text-[34px] font-semibold leading-tight tracking-[-0.018em] text-white">
        {capture.waypoint_name ?? 'Unnamed stop'}
      </h1>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-300">
        {capture.room_name ? <span className="inline-flex items-center gap-1"><MapPin size={12} /> {capture.room_name}</span> : null}
        <span className="inline-flex items-center gap-1"><Clock size={12} /> {utc(capture.captured_at).toLocaleString()}</span>
        {capture.robot_username ? <span className="inline-flex items-center gap-1"><Bot size={12} /> {capture.robot_username}</span> : null}
        {capture.mission_id ? (
          <span className="font-mono text-[11px] text-ink-500">mission {capture.mission_id.slice(0, 8)} · stop {capture.step_index ?? '?'}</span>
        ) : null}
        {waypointLink ? (
          <Link href={waypointLink} className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300">
            <LineChart size={12} /> This waypoint over time
          </Link>
        ) : null}
      </div>

      <section className="mt-8">
        {capture.files.some((f) => f.type === 'image' || f.type === 'image360') ? (
          <StopLayerView files={capture.files} measurements={capture.measurements} />
        ) : (
          <p className="text-[13px] text-ink-400">No images were captured at this stop.</p>
        )}
      </section>

      {capture.measurements.length > 0 ? (
        <section className="mt-10">
          <h2 className="mb-3 font-display text-[18px] font-semibold text-white">Measurements</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {capture.measurements.map((m) => (
              <div key={m.id} className="rounded-lg border border-base-800 bg-base-950/55 px-3 py-2.5">
                <p className="truncate text-[11px] text-ink-400" title={m.name}>{measurementLabel(m.name)}</p>
                <p className="mt-0.5 font-mono text-[15px] text-white">{formatMeasurement(m.value, m.unit)}</p>
                {m.payload_id ? <p className="mt-0.5 truncate text-[10px] text-ink-500">{m.payload_id}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {others.length > 0 ? (
        <section className="mt-10">
          <h2 className="mb-3 font-display text-[18px] font-semibold text-white">Also captured here</h2>
          <div className="space-y-2">
            {others.map((file) => {
              const visual = visualForType(file.type);
              const size = formatFileSize(file.file_size);
              const source = payloadLabel(file);
              if (file.type === 'audio') {
                return <AudioPlayer key={file.id} src={file.full_src || file.src} label={`${file.file_name}${source ? ` · ${source}` : ''}`} />;
              }
              return (
                <div key={file.id} className="flex items-center gap-3 rounded-xl border border-base-800 bg-base-950/50 px-3 py-2.5">
                  <visual.Icon size={18} className={visual.tint} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] text-white">{file.file_name}</p>
                    <p className="truncate text-[11px] text-ink-500">
                      {[source, size, opensInViewer(file.type) ? null : 'download only'].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {opensInViewer(file.type) ? (
                    <button type="button" onClick={() => openInViewer(file)} className="inline-flex items-center gap-1.5 rounded-md border border-base-700 px-2.5 py-1 text-[12px] text-ink-100 hover:border-ink-400">
                      <ExternalLink size={12} /> Open
                    </button>
                  ) : (
                    <a href={file.full_src || file.src} download={file.file_name} className="inline-flex items-center gap-1.5 rounded-md border border-base-700 px-2.5 py-1 text-[12px] text-ink-100 hover:border-ink-400">
                      <Download size={12} /> Download
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {capture.files.some((f) => f.type === 'image' || f.type === 'image360') ? (
        <section className="mt-10">
          <h2 className="mb-3 font-display text-[18px] font-semibold text-white">Images</h2>
          <div className="flex flex-wrap gap-2">
            {capture.files.filter((f) => f.type === 'image' || f.type === 'image360').map((file) => (
              <button key={file.id} type="button" onClick={() => openInViewer(file)} className="inline-flex items-center gap-1.5 rounded-md border border-base-700 px-2.5 py-1 text-[12px] text-ink-100 hover:border-ink-400">
                <ExternalLink size={12} /> {payloadLabel(file) ?? file.file_name}
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

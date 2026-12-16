'use client';

/** One waypoint over time (flexible payload data, Phase 3): its measurements across visits
 *  with the alert lines, and every visit, each opening its robot stop. */

import Link from 'next/link';
import { deviceName } from '@/lib/deviceName';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeft, MapPin } from 'lucide-react';
import { listWaypointVisits, stopHref } from '@/services/api/captures';
import type { ApiWaypointVisit } from '@/types/api';
import { MeasurementChart } from '@/components/measurements/MeasurementChart';
import { EmptyState } from '@/components/ui/EmptyState';

export const dynamic = 'force-dynamic';

function safeDecode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

function utc(iso: string): Date {
  return new Date(/[zZ]$|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
}

export default function WaypointPage() {
  const params = useParams<{ slug: string; key: string[] | string }>();
  const slug = params.slug;
  // Route params may arrive encoded or already decoded; a name with "%" must survive both.
  const key = (Array.isArray(params.key) ? params.key : [params.key]).map(safeDecode).join('/');
  const [visits, setVisits] = useState<ApiWaypointVisit[] | null>(null);
  const [hasMeasurements, setHasMeasurements] = useState(true);

  useEffect(() => {
    let cancelled = false;
    listWaypointVisits(slug, key)
      .then((v) => { if (!cancelled) setVisits(v); })
      .catch(() => { if (!cancelled) setVisits([]); });
    return () => { cancelled = true; };
  }, [slug, key]);

  return (
    <div className="px-6 py-10 sm:px-8 lg:px-12 xl:px-16">
      <Link href={`/app/projects/${slug}/files`} className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-400 transition-colors hover:text-white">
        <ArrowLeft size={11} /> Files
      </Link>
      <p className="mt-3 font-mono text-[12px] uppercase tracking-[0.22em] text-amber-500">Stop over time</p>
      <h1 className="mt-1 font-display text-[34px] font-semibold leading-tight tracking-[-0.018em] text-white">
        {visits?.find((v) => v.waypoint_name)?.waypoint_name ?? key}
      </h1>
      <p className="mt-2 text-[12px] text-ink-300">
        {visits === null ? 'Loading…' : `${visits.length} visit${visits.length === 1 ? '' : 's'}`}
      </p>

      <div className="mt-8 grid gap-8 xl:grid-cols-[1fr_340px]">
        <section className="min-w-0">
          {hasMeasurements ? (
            <MeasurementChart
              projectRef={slug}
              waypointKey={key}
              stopLink={stopHref}
              onEmpty={() => setHasMeasurements(false)}
            />
          ) : (
            <EmptyState icon={MapPin} title="No measurements at this stop" body="Its visits are listed alongside." />
          )}
        </section>
        <section>
          <h2 className="mb-3 font-display text-[16px] font-semibold text-white">Visits</h2>
          {visits && visits.length === 0 ? <p className="text-[12px] text-ink-500">No visits recorded yet.</p> : null}
          <div className="space-y-2">
            {(visits ?? []).map((visit) => (
              <Link
                key={visit.capture_id}
                href={stopHref(visit.capture_id)}
                className="flex items-center gap-3 rounded-xl border border-base-800 bg-base-950/50 p-2 transition hover:border-amber-500/40"
              >
                <div className="h-12 w-20 shrink-0 overflow-hidden rounded-md bg-base-800">
                  {visit.thumbnail ? <img src={visit.thumbnail} alt="" className="h-full w-full object-cover" /> : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] text-white">{utc(visit.captured_at).toLocaleString()}</p>
                  <p className="truncate text-[11px] text-ink-500">
                    {[visit.payload_names.map(deviceName).join(', '), `${visit.file_count} file${visit.file_count === 1 ? '' : 's'}`,
                      `${visit.measurement_count} number${visit.measurement_count === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

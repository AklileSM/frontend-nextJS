/** Flexible payload data: the shape registry, capture records (one robot stop)
 *  and measurements (numbers over time per waypoint). Backend:
 *  backend/app/api/captures.py. */
import type {
  ApiCapture,
  ApiMeasuredWaypoint,
  ApiMeasurementSeries,
  ApiMeasurementThreshold,
  ApiShapeRegistry,
  ApiWaypointVisit,
} from '@/types/api';
import { withPlainLabels } from '@/lib/shapes';
import { apiFetch, getJson, parseApiError } from './core';

export async function getShapeRegistry(): Promise<ApiShapeRegistry> {
  return withPlainLabels(await getJson<ApiShapeRegistry>('/shapes'));
}

export function getCapture(captureId: string): Promise<ApiCapture> {
  return getJson<ApiCapture>(`/captures/${encodeURIComponent(captureId)}`);
}

/** Waypoints with measurements, optionally only those measured on `date` in
 *  the given rooms. `projectRef` is the project id or slug. */
export function listMeasuredWaypoints(
  projectRef: string,
  opts: { date?: string; roomIds?: string[] } = {},
): Promise<ApiMeasuredWaypoint[]> {
  const qs = new URLSearchParams();
  if (opts.date) qs.set('capture_date', opts.date);
  for (const id of opts.roomIds ?? []) qs.append('room_id', id);
  const suffix = qs.toString() ? `?${qs}` : '';
  return getJson<ApiMeasuredWaypoint[]>(
    `/projects/${encodeURIComponent(projectRef)}/measurements/waypoints${suffix}`,
  );
}

/** A waypoint key may contain "/" (waypoint names); keep the slashes as path
 *  separators, which the backend's `{point:path}` route accepts. */
function waypointPath(waypointKey: string): string {
  return waypointKey.split('/').map(encodeURIComponent).join('/');
}

export function getWaypointMeasurements(
  projectRef: string,
  waypointKey: string,
  name?: string,
): Promise<ApiMeasurementSeries> {
  const qs = name ? `?name=${encodeURIComponent(name)}` : '';
  return getJson<ApiMeasurementSeries>(
    `/projects/${encodeURIComponent(projectRef)}/waypoints/${waypointPath(waypointKey)}/measurements${qs}`,
  );
}

/** Set (or, with both values null, clear) the alert lines on a waypoint's
 *  measurement chart. Owners and editors only. */
export async function setMeasurementThreshold(
  projectRef: string,
  waypointKey: string,
  name: string,
  values: { min_value: number | null; max_value: number | null },
): Promise<ApiMeasurementThreshold | null> {
  const response = await apiFetch(
    `/projects/${encodeURIComponent(projectRef)}/waypoints/${waypointPath(waypointKey)}/measurement-thresholds/${encodeURIComponent(name)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    },
  );
  if (!response.ok) throw new Error(await parseApiError(response));
  return (await response.json()) as ApiMeasurementThreshold | null;
}

/** Every visit (capture record) to one waypoint, newest first. */
export function listWaypointVisits(projectRef: string, waypointKey: string): Promise<ApiWaypointVisit[]> {
  return getJson<ApiWaypointVisit[]>(
    `/projects/${encodeURIComponent(projectRef)}/waypoints/${waypointPath(waypointKey)}/captures`,
  );
}

/** Link to a waypoint's history page. The key is the capture point id or the waypoint name. */
export function waypointHref(projectSlug: string, waypointKey: string): string {
  return `/app/projects/${encodeURIComponent(projectSlug)}/waypoints/${waypointPath(waypointKey)}`;
}

export function stopHref(captureId: string): string {
  return `/app/captures/${encodeURIComponent(captureId)}`;
}

/** The "Payload data" section of the observation PDF: which payload took the
 *  record, the settings it used, and the readings made at that stop, each
 *  checked against the alert lines set on the waypoint's chart.
 *
 *  Kept in its own file so the report builder and PDF code only gain a
 *  one-line hook each. */

import { formatMeasurement, measurementLabel } from '@/components/measurements/measurementLabels';
import { deviceName } from '@/lib/deviceName';
import { getCapture, getWaypointMeasurements } from '@/services/api/captures';
import type { ApiMediaFile, ApiMeasurementThreshold } from '@/types/api';

export type PdfPayloadReading = {
  label: string;
  value: string;
  /** "Above the alert line (50°C)" and the like; null when inside the lines or none are set. */
  alert: string | null;
  /** Whether the waypoint's chart has an alert line for this reading. */
  checked: boolean;
};

export type PdfPayloadSection = {
  /** "Thermal camera (simulated)", "Insta360 X4", ...; null when the file doesn't say (never guessed). */
  payloadName: string | null;
  /** "Colour palette: rainbow", ... */
  settings: string[];
  waypointName: string | null;
  capturedAt: string;
  readings: PdfPayloadReading[];
};

/** The layout helpers the PDF code already has; passed in so this file draws in the same style. */
export type PdfWriter = {
  writeSectionHeading: (num: string, title: string) => void;
  writeParagraph: (text: string, fontSize?: number, style?: 'normal' | 'bold' | 'italic') => void;
  metaRow: (label: string, value: string) => void;
};

function humanise(key: string): string {
  const text = key.replace(/[_-]+/g, ' ').trim();
  return text ? text[0].toUpperCase() + text.slice(1) : key;
}

function alertFor(value: number, unit: string | null, line: ApiMeasurementThreshold | null): string | null {
  if (!line) return null;
  if (line.max_value != null && value > line.max_value) {
    return `Above the alert line (${formatMeasurement(line.max_value, unit)})`;
  }
  if (line.min_value != null && value < line.min_value) {
    return `Below the alert line (${formatMeasurement(line.min_value, unit)})`;
  }
  return null;
}

/** Null when the record didn't come from a robot stop (a manual upload), so the PDF is unchanged. */
export async function loadPayloadReportSection(file: ApiMediaFile): Promise<PdfPayloadSection | null> {
  if (!file.capture_id) return null;
  let capture;
  try {
    capture = await getCapture(file.capture_id);
  } catch {
    return null;
  }
  // Only the payload the file itself names: a stop can have several, so never guess.
  const payload = file.payload ?? null;
  // Readings for this record, plus stop-wide ones not tied to a file.
  const own = capture.measurements.filter((m) => m.file_id === file.id || m.file_id == null);
  const lines = new Map<string, ApiMeasurementThreshold | null>();
  if (capture.project_slug && capture.waypoint_key) {
    for (const name of Array.from(new Set(own.map((m) => m.name)))) {
      try {
        const series = await getWaypointMeasurements(capture.project_slug, capture.waypoint_key, name);
        lines.set(name, series.threshold);
      } catch {
        lines.set(name, null);
      }
    }
  }
  // A reading taken by another payload at the same stop names it ("Max temperature (FLIR Lepton 3.5)").
  const names = new Map<string, string>();
  for (const p of capture.payloads) {
    const id = typeof p?.id === 'string' ? p.id : null;
    const name = typeof p?.name === 'string' ? p.name : null;
    if (id && name) names.set(id, name);
  }
  const readings = own.map((m) => ({
    label: m.payload_id && m.payload_id !== payload?.id && names.has(m.payload_id)
      ? `${measurementLabel(m.name)} (${names.get(m.payload_id)})`
      : measurementLabel(m.name),
    value: formatMeasurement(m.value, m.unit),
    alert: alertFor(m.value, m.unit, lines.get(m.name) ?? null),
    checked: Boolean(lines.get(m.name)),
  }));
  const settings = Object.entries(payload?.settings ?? {}).map(([k, v]) => `${humanise(k)}: ${String(v)}`);
  if (!payload && readings.length === 0) return null;
  return {
    payloadName: payload ? deviceName(payload.name || payload.model || '') || humanise(payload.kind || payload.id || 'Payload') : null,
    settings,
    waypointName: capture.waypoint_name,
    capturedAt: capture.captured_at,
    readings,
  };
}

export function writePayloadSection(w: PdfWriter, num: string, section: PdfPayloadSection): void {
  w.writeSectionHeading(num, 'PAYLOAD DATA');
  if (section.payloadName) w.metaRow('Captured by', section.payloadName);
  if (section.waypointName) w.metaRow('Waypoint', section.waypointName);
  const when = new Date(section.capturedAt);
  w.metaRow('Captured at', Number.isNaN(when.getTime()) ? section.capturedAt : when.toLocaleString());
  if (section.settings.length > 0) w.metaRow('Settings used', section.settings.join('; '));
  if (section.readings.length === 0) {
    w.writeParagraph('The payload reported no readings for this record.', 10, 'italic');
    return;
  }
  for (const r of section.readings) {
    w.metaRow(r.label, r.alert ? `${r.value}  (${r.alert})` : r.value);
  }
  const flagged = section.readings.filter((r) => r.alert).length;
  if (!section.readings.some((r) => r.checked)) return;
  w.writeParagraph(
    flagged > 0
      ? `${flagged} reading${flagged === 1 ? ' is' : 's are'} outside the alert lines set for this waypoint.`
      : 'All readings with alert lines are inside them.',
    10,
    flagged > 0 ? 'bold' : 'normal',
  );
}

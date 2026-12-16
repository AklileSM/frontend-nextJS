/** Plain-English names for the measurement vocabulary in PAYLOAD_DATA_PLAN.md
 *  ("Phase 0 decisions"). Unknown names are shown humanised, so a new payload
 *  needs no frontend change. */

const LABELS: Record<string, string> = {
  temperature_max: 'Max temperature',
  temperature_avg: 'Average temperature',
  temperature_min: 'Min temperature',
  sound_peak: 'Peak sound level',
  dominant_frequency: 'Main sound frequency',
  leak_rate: 'Leak rate',
  blur_laplacian_var: 'Photo sharpness',
  mean_luminance: 'Photo brightness',
  rms_contrast: 'Photo contrast',
  clipped_highlight_frac: 'Too bright',
  clipped_shadow_frac: 'Too dark',
  pose_deviation_m: 'Distance from planned spot',
  pose_deviation_deg: 'Turned away by',
  point_count: 'Points in the scan',
  bbox_max_extent_m: 'Longest side of the scan',
};

export function measurementLabel(name: string): string {
  if (LABELS[name]) return LABELS[name];
  const text = name.replace(/[_-]+/g, ' ').trim();
  return text ? text[0].toUpperCase() + text.slice(1) : name;
}

export function formatMeasurement(value: number, unit: string | null | undefined): string {
  const abs = Math.abs(value);
  const digits = abs >= 1000 ? 0 : abs >= 100 ? 1 : abs >= 1 ? 2 : 3;
  const text = value.toLocaleString(undefined, { maximumFractionDigits: digits });
  if (!unit || unit === 'score') return text;
  if (unit === '0-255') return `${text} of 255`;
  if (unit === 'fraction') return `${(value * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
  if (unit === '°' || unit === '°C') return `${text}${unit}`;
  return `${text} ${unit}`;
}

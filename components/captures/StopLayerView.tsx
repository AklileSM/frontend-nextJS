'use client';

/** One robot stop's images as layers: the 360 photo as the base, and any other image (a
 *  thermal picture, an acoustic map, ...) laid over it where its payload points, with an
 *  opacity slider and, for value images, a colour scale.
 *
 *  The base is shown flat (the whole equirectangular panorama); each overlay is placed from its
 *  payload's mounting values (yaw, pitch, field of view), saved with the file. This is a flat
 *  approximation, good for the narrow fields of view of thermal and acoustic cameras. A payload
 *  without mounting values is shown on its own instead of over the photo. */

import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Layers } from 'lucide-react';
import type { ApiMeasurement, ApiMediaFile, ApiPayloadMount } from '@/types/api';
import { deviceName } from '@/lib/deviceName';
import { formatMeasurement } from '@/components/measurements/measurementLabels';

type Props = {
  files: ApiMediaFile[];
  measurements: ApiMeasurement[];
};

const PALETTE_GRADIENTS: Record<string, string> = {
  iron: 'linear-gradient(to right, #000000, #3c006e, #b41e5a, #f07814, #fff0a0)',
  rainbow: 'linear-gradient(to right, #00008c, #00a0ff, #00dc50, #ffe600, #e61414)',
  grey: 'linear-gradient(to right, #000000, #ffffff)',
};

function isImageFile(file: ApiMediaFile): boolean {
  return file.type === 'image' || file.type === 'image360';
}

function isBasePhoto(file: ApiMediaFile): boolean {
  // Robot 360 photos are stored as "image" (or "image360") by the camera.
  return isImageFile(file) && (file.type === 'image360' || !file.payload || ['camera', 'camera_360'].includes(String(file.payload.id)) || file.payload.kind === 'camera_360');
}

function mountOf(file: ApiMediaFile): ApiPayloadMount | null {
  const mount = file.payload?.mount;
  if (!mount || typeof mount.hfov_deg !== 'number' || typeof mount.vfov_deg !== 'number') return null;
  return mount;
}

/** Where an overlay sits on the flat panorama, as percentages of its width and height. */
export function overlayBox(mount: ApiPayloadMount): { left: number; top: number; width: number; height: number } {
  const width = (mount.hfov_deg / 360) * 100;
  const height = (mount.vfov_deg / 180) * 100;
  // The panorama's centre column is the camera's front; yaw + turns left, pitch + looks up.
  let centre = 50 - ((mount.yaw_deg ?? 0) / 360) * 100;
  centre = ((centre % 100) + 100) % 100;
  const middle = 50 - ((mount.pitch_deg ?? 0) / 180) * 100;
  return { left: centre - width / 2, top: middle - height / 2, width, height };
}

/** The box, plus a copy shifted by a full turn when it crosses the panorama's left or right edge
 *  (a payload pointing backwards straddles the seam). */
export function overlayBoxes(mount: ApiPayloadMount) {
  const box = overlayBox(mount);
  const boxes = [box];
  if (box.left < 0) boxes.push({ ...box, left: box.left + 100 });
  if (box.left + box.width > 100) boxes.push({ ...box, left: box.left - 100 });
  return boxes;
}

function layerLabel(file: ApiMediaFile): string {
  return deviceName(String(file.payload?.name || file.payload?.id || (file.type === 'image360' ? '360 image' : 'Image')));
}

export function StopLayerView({ files, measurements }: Props) {
  const images = useMemo(() => files.filter(isImageFile), [files]);
  const base = useMemo(() => images.find(isBasePhoto) ?? null, [images]);
  const overlays = useMemo(() => images.filter((f) => f !== base), [images, base]);
  const [visible, setVisible] = useState<Set<string>>(new Set());
  const [opacity, setOpacity] = useState(0.7);
  const [solo, setSolo] = useState<string | null>(null);

  useEffect(() => {
    setVisible(new Set(overlays.filter((f) => mountOf(f)).map((f) => f.id)));
    setSolo(base ? null : overlays[0]?.id ?? null);
  }, [base, overlays]);

  if (!images.length) return null;

  const soloFile = solo ? images.find((f) => f.id === solo) ?? null : null;
  const shownOverlays = overlays.filter((f) => visible.has(f.id) && mountOf(f));

  const scaleFor = (file: ApiMediaFile) => {
    const own = measurements.filter((m) => m.file_id === file.id);
    const low = own.find((m) => m.name === 'temperature_min');
    const high = own.find((m) => m.name === 'temperature_max');
    if (!low || !high) return null;
    const palette = String(file.payload?.settings?.palette ?? 'iron');
    return { low, high, gradient: PALETTE_GRADIENTS[palette] ?? PALETTE_GRADIENTS.iron };
  };
  const scaled = (soloFile ? [soloFile] : shownOverlays).map((f) => ({ file: f, scale: scaleFor(f) })).filter((x) => x.scale);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
      <div className="min-w-0">
        <div className="relative w-full overflow-hidden rounded-xl border border-base-800 bg-black" style={{ aspectRatio: soloFile ? undefined : '2 / 1' }}>
          {soloFile ? (
            <img src={soloFile.full_src || soloFile.src} alt={soloFile.file_name} className="mx-auto block max-h-[70vh]" />
          ) : base ? (
            <>
              <img src={base.full_src || base.src} alt={base.file_name} className="absolute inset-0 h-full w-full object-fill" />
              {shownOverlays.flatMap((file) =>
                overlayBoxes(mountOf(file) as ApiPayloadMount).map((box, copy) => (
                  <img
                    key={`${file.id}-${copy}`}
                    src={file.full_src || file.src}
                    alt={copy ? '' : layerLabel(file)}
                    data-testid="stop-overlay"
                    className="absolute object-fill"
                    style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%`, opacity }}
                  />
                )),
              )}
            </>
          ) : null}
        </div>
        {!soloFile && shownOverlays.length > 0 ? (
          <label className="mt-3 flex items-center gap-3 text-[12px] text-ink-300">
            Overlay opacity
            <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="w-48 accent-amber-500" />
            <span className="font-mono text-[11px] text-ink-500">{Math.round(opacity * 100)}%</span>
          </label>
        ) : null}
        {scaled.map(({ file, scale }) => (
          <div key={file.id} className="mt-3 max-w-md">
            <p className="text-[11px] text-ink-400">{layerLabel(file)}: colour scale</p>
            <div className="mt-1 h-2.5 rounded-sm" style={{ background: scale!.gradient }} />
            <div className="mt-1 flex justify-between font-mono text-[10px] text-ink-400">
              <span>{formatMeasurement(scale!.low.value, scale!.low.unit)}</span>
              <span>{formatMeasurement(scale!.high.value, scale!.high.unit)}</span>
            </div>
          </div>
        ))}
        {!soloFile && overlays.some((f) => mountOf(f)) ? (
          <p className="mt-2 text-[11px] text-ink-500">Overlays are placed from each payload&apos;s mounting values; the alignment is approximate.</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <p className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-500">
          <Layers size={12} /> Layers
        </p>
        {base ? (
          <button
            type="button"
            onClick={() => setSolo(null)}
            className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-[12px] ${!solo ? 'border-amber-500/50 bg-amber-500/5 text-white' : 'border-base-800 text-ink-300 hover:border-base-600'}`}
          >
            <span>{layerLabel(base)} <span className="text-ink-500">(base)</span></span>
          </button>
        ) : null}
        {overlays.map((file) => {
          const mount = mountOf(file);
          const on = visible.has(file.id);
          return (
            <div key={file.id} className={`rounded-lg border px-3 py-2 text-[12px] ${solo === file.id ? 'border-amber-500/50 bg-amber-500/5' : 'border-base-800'}`}>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setSolo(solo === file.id ? null : file.id)} className="min-w-0 flex-1 truncate text-left text-white" title="Show this layer on its own">
                  {layerLabel(file)}
                </button>
                {base && mount ? (
                  <button
                    type="button"
                    aria-label={on ? `Hide ${layerLabel(file)}` : `Show ${layerLabel(file)}`}
                    onClick={() => {
                      setSolo(null);
                      setVisible((current) => {
                        const next = new Set(current);
                        if (next.has(file.id)) next.delete(file.id);
                        else next.add(file.id);
                        return next;
                      });
                    }}
                    className="rounded p-1 text-ink-400 hover:text-white"
                  >
                    {on ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                ) : null}
              </div>
              {!mount ? <p className="mt-1 text-[10px] text-ink-500">No mounting values: shown on its own.</p> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

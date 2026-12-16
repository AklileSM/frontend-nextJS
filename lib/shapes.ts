/** Shapes: the kinds of data SiteScope stores, and how each is shown.
 *
 *  The backend owns the registry (backend/app/services/shapes.py, served at
 *  GET /api/shapes). `DEFAULT_SHAPE_REGISTRY` mirrors it so the explorer still
 *  works before the request returns or against an older server. Any stored
 *  type not listed counts as "other" (Download only). */
import {
  AudioLines,
  Box,
  FileQuestion,
  FileText,
  Image as ImageIcon,
  LineChart,
  Orbit,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { deviceName } from '@/lib/deviceName';
import type { ApiMediaFile, ApiRoomMediaGroup, ApiShapeRegistry } from '@/types/api';

export const CORE_GROUPS = ['images', 'videos', 'pointclouds', 'pdfs'] as const;
export type CoreGroup = (typeof CORE_GROUPS)[number];

export const MEASUREMENTS_GROUP = 'measurements';
export const DOWNLOAD_ONLY_GROUP = 'other';

export const DEFAULT_SHAPE_REGISTRY: ApiShapeRegistry = {
  shapes: [
    { key: 'image', label: 'Image', group: 'images', viewer: 'image', has_viewer: true, canonical_extension: '.jpg', bucket: 'images' },
    { key: 'image360', label: '360° image', group: 'images', viewer: 'panorama', has_viewer: true, canonical_extension: '.jpg', bucket: 'images' },
    { key: 'video', label: 'Video', group: 'videos', viewer: 'video', has_viewer: true, canonical_extension: '.mp4', bucket: 'images' },
    { key: 'video360', label: '360° video', group: 'videos', viewer: 'video', has_viewer: true, canonical_extension: '.mp4', bucket: 'images' },
    { key: 'pointcloud', label: '3D scan', group: 'pointclouds', viewer: 'pointcloud', has_viewer: true, canonical_extension: '.laz', bucket: 'pointclouds' },
    { key: 'pdf', label: 'Document', group: 'pdfs', viewer: 'pdf', has_viewer: true, canonical_extension: '.pdf', bucket: 'pdfs' },
    { key: 'audio', label: 'Audio', group: 'audio', viewer: 'audio', has_viewer: true, canonical_extension: '.wav', bucket: 'images' },
    { key: 'measurements', label: 'Measurement file', group: 'measurements', viewer: 'measurements', has_viewer: true, canonical_extension: '.csv', bucket: 'images' },
    { key: 'other', label: 'Download only', group: 'other', viewer: null, has_viewer: false, canonical_extension: '.bin', bucket: 'images' },
  ],
  groups: [
    { key: 'images', label: 'Images', always_show: true, download_only: false },
    { key: 'videos', label: 'Videos', always_show: true, download_only: false },
    { key: 'pointclouds', label: '3D scans', always_show: true, download_only: false },
    { key: 'pdfs', label: 'PDFs', always_show: true, download_only: false },
    { key: 'audio', label: 'Audio', always_show: false, download_only: false },
    { key: 'measurements', label: 'Measurements', always_show: false, download_only: false },
    { key: 'other', label: 'Download only', always_show: false, download_only: true },
  ],
};

/** The server's registry with this file's names for the types it knows ("3D scan", not "Point cloud"). */
export function withPlainLabels(registry: ApiShapeRegistry): ApiShapeRegistry {
  const named = <T extends { key: string; label: string }>(items: T[], known: Array<{ key: string; label: string }>): T[] =>
    items.map((item) => ({ ...item, label: known.find((k) => k.key === item.key)?.label ?? item.label }));
  return {
    ...registry,
    shapes: named(registry.shapes, DEFAULT_SHAPE_REGISTRY.shapes),
    groups: named(registry.groups, DEFAULT_SHAPE_REGISTRY.groups),
  };
}

export function isCoreGroup(group: string): group is CoreGroup {
  return (CORE_GROUPS as readonly string[]).includes(group);
}

export function groupForType(type: string, registry: ApiShapeRegistry = DEFAULT_SHAPE_REGISTRY): string {
  return registry.shapes.find((s) => s.key === type)?.group ?? DOWNLOAD_ONLY_GROUP;
}

/** True when SiteScope has a viewer page for this type. "other" and unknown
 *  types are download only; audio and measurement files open their details
 *  (which play / download them) until their dedicated viewers exist. */
export function opensInViewer(type: string): boolean {
  return ['image', 'image360', 'video', 'video360', 'pointcloud', 'pdf'].includes(type);
}

/** Files of one explorer group (one of the four named lists, or `extra`). */
export function filesInGroup(group: ApiRoomMediaGroup, key: string): ApiMediaFile[] {
  if (isCoreGroup(key)) return group[key];
  return group.extra?.[key] ?? [];
}

/** Number of files in every group of a room/date, including `extra`. */
export function groupCounts(group: ApiRoomMediaGroup): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of CORE_GROUPS) counts[key] = group[key].length;
  for (const [key, files] of Object.entries(group.extra ?? {})) counts[key] = (counts[key] ?? 0) + files.length;
  return counts;
}

export function totalFiles(group: ApiRoomMediaGroup): number {
  return Object.values(groupCounts(group)).reduce((a, b) => a + b, 0);
}

type ShapeVisual = { label: string; gradient: string; tint: string; Icon: LucideIcon };

const VISUALS: Record<string, ShapeVisual> = {
  image:        { label: 'IMG',  gradient: 'from-amber-500/20 via-amber-500/5 to-base-900',     tint: 'text-amber-500',   Icon: ImageIcon },
  image360:     { label: '360',  gradient: 'from-amber-500/20 via-amber-500/5 to-base-900',     tint: 'text-amber-500',   Icon: Orbit },
  video:        { label: 'VID',  gradient: 'from-steel-500/25 via-steel-500/5 to-base-900',     tint: 'text-steel-400',   Icon: Video },
  video360:     { label: '360V', gradient: 'from-steel-500/25 via-steel-500/5 to-base-900',     tint: 'text-steel-400',   Icon: Video },
  pointcloud:   { label: '3D',  gradient: 'from-violet-500/25 via-violet-500/5 to-base-900',   tint: 'text-violet-300',  Icon: Box },
  pdf:          { label: 'PDF',  gradient: 'from-base-700/60 via-base-800 to-base-900',          tint: 'text-ink-200',     Icon: FileText },
  audio:        { label: 'AUD',  gradient: 'from-emerald-500/20 via-emerald-500/5 to-base-900', tint: 'text-emerald-300', Icon: AudioLines },
  measurements: { label: 'DATA', gradient: 'from-sky-500/20 via-sky-500/5 to-base-900',         tint: 'text-sky-300',     Icon: LineChart },
  other:        { label: 'FILE', gradient: 'from-base-800 via-base-900 to-base-950',            tint: 'text-ink-300',     Icon: FileQuestion },
};

export function visualForType(type: string): ShapeVisual {
  return VISUALS[type] ?? VISUALS.other;
}

/** "1.2 MB" style sizes for file cards. */
export function formatFileSize(bytes: number | null | undefined): string | null {
  if (bytes == null || !Number.isFinite(bytes)) return null;
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

/** A short human name for the payload that produced a file. */
export function payloadLabel(file: Pick<ApiMediaFile, 'payload'>): string | null {
  const p = file.payload;
  if (!p) return null;
  const name = p.name || p.model;
  return (name ? deviceName(name) : null) || p.id || p.kind || null;
}

'use client';

/** Explorer tabs built from data: the four original tabs always show; any
 *  other group (Audio, Measurements, Download only, ...) only when the rooms
 *  and date on screen have something in it. */

import { useEffect, useMemo, useState } from 'react';
import { getShapeRegistry } from '@/services/api/captures';
import type { ApiRoomMediaGroup, ApiShapeRegistry } from '@/types/api';
import { DEFAULT_SHAPE_REGISTRY, MEASUREMENTS_GROUP, groupCounts } from '@/lib/shapes';
import type { MediaTab, MediaTabSpec } from './MediaTabs';

let cachedRegistry: ApiShapeRegistry | null = null;
let pendingRegistry: Promise<ApiShapeRegistry> | null = null;

/** The backend's shape registry, fetched once per page load. Falls back to the
 *  built-in copy (older server, offline, error). */
export function useShapeRegistry(): ApiShapeRegistry {
  const [registry, setRegistry] = useState<ApiShapeRegistry>(cachedRegistry ?? DEFAULT_SHAPE_REGISTRY);
  useEffect(() => {
    if (cachedRegistry) return;
    let cancelled = false;
    pendingRegistry ??= getShapeRegistry()
      .then((r) => (cachedRegistry = r))
      .catch(() => DEFAULT_SHAPE_REGISTRY);
    pendingRegistry.then((r) => { if (!cancelled) setRegistry(r); });
    return () => { cancelled = true; };
  }, []);
  return registry;
}

function titleCase(key: string): string {
  return key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function buildExplorerTabs(
  groups: ApiRoomMediaGroup[],
  registry: ApiShapeRegistry,
): { tabs: MediaTabSpec[]; counts: Record<MediaTab, number> } {
  const counts: Record<MediaTab, number> = {};
  for (const g of registry.groups) counts[g.key] = 0;
  for (const group of groups) {
    for (const [key, n] of Object.entries(groupCounts(group))) counts[key] = (counts[key] ?? 0) + n;
    counts[MEASUREMENTS_GROUP] = (counts[MEASUREMENTS_GROUP] ?? 0) + (group.measurement_count ?? 0);
  }
  const tabs: MediaTabSpec[] = registry.groups
    .filter((g) => g.always_show || (counts[g.key] ?? 0) > 0)
    .map((g) => ({ id: g.key, label: g.label, downloadOnly: g.download_only }));
  // A newer server may send a group this page doesn't know yet: still show it.
  for (const key of Object.keys(counts)) {
    if (counts[key] > 0 && !tabs.some((t) => t.id === key)) tabs.push({ id: key, label: titleCase(key) });
  }
  // Keep Download only last.
  tabs.sort((a, b) => Number(!!a.downloadOnly) - Number(!!b.downloadOnly));
  return { tabs, counts };
}

export function useExplorerTabs(groups: ApiRoomMediaGroup[]) {
  const registry = useShapeRegistry();
  return useMemo(() => buildExplorerTabs(groups, registry), [groups, registry]);
}

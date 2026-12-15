/** Small pure helpers shared between the explorer page and its
 *  sub-components. */

import type { ApiMediaFile, ApiRoom, ApiRoomMediaGroup } from '@/types/api';
import type { MediaTab } from '@/components/explorer/MediaTabs';
import { filesInGroup, groupForType } from '@/lib/shapes';

/** The explorer endpoint may key rooms by name OR slug — try both. */
export function pickGroup(
  rooms: Record<string, ApiRoomMediaGroup>,
  room: ApiRoom,
): ApiRoomMediaGroup | null {
  return rooms[room.name] ?? rooms[room.slug] ?? null;
}

export function emptyGroup(): ApiRoomMediaGroup {
  return { images: [], videos: [], pointclouds: [], pdfs: [], extra: {}, measurement_count: 0 };
}

export function filesForTab(group: ApiRoomMediaGroup, tab: MediaTab): ApiMediaFile[] {
  return filesInGroup(group, tab);
}

/** Map the API's file type to the explorer's tab id. Used by the uploader's
 *  `onUploaded` callback so the user lands on the tab containing their new
 *  file. */
export function tabForType(type: ApiMediaFile['type']): MediaTab {
  return groupForType(type);
}

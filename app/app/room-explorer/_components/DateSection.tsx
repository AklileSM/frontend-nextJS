'use client';

/** A single date block in the room explorer: heading + media-type pills +
 *  the file grid for the active media tab. Mirrors `RoomSection` from the
 *  per-project page but groups files by date rather than by room. */

import { format, parseISO } from 'date-fns';
import { FileGrid } from '@/components/explorer/FileGrid';
import { GroupPills } from '@/components/explorer/GroupPills';
import type { ApiMediaFile, ApiRoomMediaGroup } from '@/types/api';

type Props = {
  date: string;
  group: ApiRoomMediaGroup;
  roomSlug: string;
  projectSlug: string;
  files: ApiMediaFile[];
  canDelete: boolean;
  onDelete: (file: ApiMediaFile) => void;
  batchActive?: boolean;
  selectedIds?: ReadonlySet<string>;
  onToggleSelect?: (file: ApiMediaFile, opts: { range: boolean }) => void;
};

export function DateSection({
  date,
  group,
  roomSlug,
  projectSlug,
  files,
  canDelete,
  onDelete,
  batchActive,
  selectedIds,
  onToggleSelect,
}: Props) {
  return (
    <section>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-[20px] font-semibold tracking-tight text-white">
            {format(parseISO(date), 'EEE, MMM d, yyyy')}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <GroupPills group={group} />
          </div>
        </div>
      </div>
      <FileGrid
        files={files}
        roomSlug={roomSlug}
        projectSlug={projectSlug}
        date={date}
        origin="room"
        canDelete={canDelete}
        onDelete={onDelete}
        batchActive={batchActive}
        selectedIds={selectedIds}
        onToggleSelect={onToggleSelect}
      />
    </section>
  );
}

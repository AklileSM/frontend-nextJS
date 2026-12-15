'use client';

/** A single room block in the date-grouped file explorer: heading + media
 *  type pills + the file grid for the currently-active media tab. */

import { FileGrid } from '@/components/explorer/FileGrid';
import { GroupPills } from '@/components/explorer/GroupPills';
import type { ApiMediaFile, ApiRoomMediaGroup } from '@/types/api';

type Props = {
  roomName: string;
  roomSlug: string;
  projectSlug: string;
  date: string;
  group: ApiRoomMediaGroup;
  files: ApiMediaFile[];
  canDelete: boolean;
  onDelete: (f: ApiMediaFile) => void;
  batchActive?: boolean;
  selectedIds?: ReadonlySet<string>;
  onToggleSelect?: (file: ApiMediaFile, opts: { range: boolean }) => void;
};

export function RoomSection({
  roomName,
  roomSlug,
  projectSlug,
  date,
  group,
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
          <h2 className="font-display text-[20px] font-semibold tracking-tight text-white">{roomName}</h2>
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
        origin="project"
        canDelete={canDelete}
        onDelete={onDelete}
        batchActive={batchActive}
        selectedIds={selectedIds}
        onToggleSelect={onToggleSelect}
      />
    </section>
  );
}

'use client';

import { useMemo } from 'react';
import type { ApiProject, ApiRobotSummary } from '@/types/api';
import { formatQuietFor, robotPresence } from '../_lib/presence';

type Props = {
  projects: ApiProject[];
  projectSlug: string;
  onProjectChange: (slug: string) => void;
  robots: ApiRobotSummary[];
  robotId: string;
  onRobotChange: (robotId: string) => void;
};

export function RobotContextBar({
  projects,
  projectSlug,
  onProjectChange,
  robots,
  robotId,
  onRobotChange,
}: Props) {
  const robot = useMemo(
    () => robots.find((candidate) => candidate.username === robotId) ?? null,
    [robotId, robots],
  );

  /* Presence comes from the robot's own heartbeat, so it stays honest even when the ROS
   * stack (and therefore live position) is down. What the robot is doing is on the Progress tab. */
  const health = useMemo(() => {
    if (!robot) return 'No robot selected';
    const { online, ageSeconds } = robotPresence(robot, Date.now());
    return online ? null : `Offline, ${formatQuietFor(ageSeconds)}`;
  }, [robot]);

  return (
    <>
      <label className="min-w-[180px] flex-1">
        <span className="sr-only">Project</span>
        <select
          value={projectSlug}
          onChange={(event) => onProjectChange(event.target.value)}
          className="w-full rounded-xl border border-base-700 bg-base-950 px-3 py-2.5 text-[14px] text-white outline-none transition focus:border-amber-500"
        >
          <option value="">Select project</option>
          {projects.map((project) => (
            <option key={project.id} value={project.slug}>{project.name}</option>
          ))}
        </select>
      </label>

      <label className="min-w-[180px] flex-1">
        <span className="sr-only">Robot</span>
        <select
          value={robotId}
          onChange={(event) => onRobotChange(event.target.value)}
          className="w-full rounded-xl border border-base-700 bg-base-950 px-3 py-2.5 text-[14px] text-white outline-none transition focus:border-amber-500"
        >
          <option value="">Select robot</option>
          {robots.map((candidate) => (
            <option key={candidate.robot_id} value={candidate.username}>{candidate.username}</option>
          ))}
        </select>
      </label>

      {health ? (
        <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-base-800 bg-base-950 px-3 py-2 text-[12px] text-ink-400">
          {health}
        </span>
      ) : null}
    </>
  );
}

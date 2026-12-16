'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { getSafetyAlerts, type SafetyAlerts } from '@/services/api/safetyDashboard';

const POLL_MS = 60_000;
export const SAFETY_REVIEWED_EVENT = 'sitescope:safety-reviewed';

/**
 * The in-app safety alert (BPMN 11 "Alert supervisor in the app"): how many people in the
 * project's latest safety checks are waiting for a reviewer. Polled once a minute. When the count
 * goes up after the first load (a check just found someone), a toast links to the dashboard.
 * Errors are swallowed: an older backend without the endpoint simply shows no badge.
 */
export function useSafetyAlerts(projectId: string | null | undefined, projectSlug: string | null | undefined) {
  const [alerts, setAlerts] = useState<SafetyAlerts | null>(null);
  const last = useRef<{ projectId: string; awaiting: number } | null>(null);

  useEffect(() => {
    if (!projectId) {
      setAlerts(null);
      return;
    }
    let cancelled = false;
    const poll = () => {
      getSafetyAlerts(projectId)
        .then((next) => {
          if (cancelled) return;
          const before = last.current?.projectId === projectId ? last.current.awaiting : null;
          if (before !== null && next.awaiting_review > before) {
            const added = next.awaiting_review - before;
            toast.warning(
              next.suspected > 0
                ? `Safety check: ${added} new ${added === 1 ? 'person needs' : 'people need'} review (possible missing PPE)`
                : `Safety check: ${added} new ${added === 1 ? 'person needs' : 'people need'} review`,
              {
                // One alert per project on screen: a repeat replaces it instead of stacking a copy.
                id: `safety-alert-${projectId}`,
                ...(projectSlug
                  ? {
                      action: {
                        label: 'Open',
                        onClick: () => window.location.assign(`/app/projects/${projectSlug}/safety`),
                      },
                    }
                  : {}),
              },
            );
          }
          last.current = { projectId, awaiting: next.awaiting_review };
          setAlerts(next);
        })
        .catch(() => {
          if (!cancelled) setAlerts(null);
        });
    };
    poll();
    const timer = window.setInterval(poll, POLL_MS);
    // the dashboard sends this after a review, so the badge doesn't wait for the next poll
    window.addEventListener(SAFETY_REVIEWED_EVENT, poll);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(SAFETY_REVIEWED_EVENT, poll);
    };
  }, [projectId, projectSlug]);

  return alerts;
}

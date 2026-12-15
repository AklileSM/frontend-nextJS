'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { getExplorerByRoom, getExplorerDatesSummaryForProject, listProjects } from '@/services/apiClient';
import { setViewerContext, viewerHrefFor } from '@/components/explorer/viewerContext';
import { useSelectedDate } from '@/context/SelectedDateContext';
import type { ApiProject, ApiRobotMission, ApiRobotSummary } from '@/types/api';
import type { RobotAssistantAction, RobotAssistantDraft, RobotAssistantTab } from '@/services/api/robotAssistant';
import { AssistantLauncher } from '@/app/app/robots/_components/AssistantLauncher';
import { useRobotAssistant } from '@/app/app/robots/_hooks/useRobotAssistant';
import { useRobotConnection } from '@/app/app/robots/_hooks/useRobotConnection';
import { useRobotMissions } from '@/app/app/robots/_hooks/useRobotMissions';
import { useSpeech } from '@/app/app/robots/_hooks/useSpeech';
import { deriveCurrentConnection } from '@/app/app/robots/_lib/connection';
import { robotPresence } from '@/app/app/robots/_lib/presence';
import { parseUtcTimestamp } from '@/app/app/robots/_lib/robotMap';
import { pageHref, pageOf, projectInAddress } from './assistantPages';

/** What a page that shows the robot (the robots page) does with the assistant's replies. */
export type AssistantPageHandlers = {
  onAction: (action: RobotAssistantAction) => void;
  onDraft: (draft: RobotAssistantDraft | null) => void;
};

type RobotWorkspace = {
  projects: ApiProject[];
  projectSlug: string;
  setProjectSlug: (slug: string) => void;
  robotId: string;
  setRobotId: (robotId: string) => void;
  robots: ApiRobotSummary[];
  missions: ApiRobotMission[];
  activeMission: ApiRobotMission | null;
  loading: boolean;
  refresh: (options?: { partial?: boolean }) => Promise<void>;
  connection: ReturnType<typeof useRobotConnection>;
  connectionState: ReturnType<typeof deriveCurrentConnection>;
  isConnected: boolean;
  selectedRobot: ApiRobotSummary | null;
  presence: ReturnType<typeof robotPresence>;
  /** The route or schedule the chat is building, kept while no robots page is open to show it. */
  draft: RobotAssistantDraft | null;
  /** The tab the chat asked for from another page; the robots page opens on it. */
  takePendingTab: () => RobotAssistantTab | null;
  registerPage: (handlers: AssistantPageHandlers | null) => void;
};

const WorkspaceContext = createContext<RobotWorkspace | null>(null);

const PROJECT_KEY = 'sitescope-assistant-project';
const ROBOT_KEY = 'sitescope-assistant-robot';
const SIDEBAR_PROJECT_KEY = 'sidebar.lastProjectSlug';
// The sidebar calendar's date scope (components/layout/MiniCalendar.tsx).
const CALENDAR_SCOPE = 'home';
const CONNECTION_RECONCILE_MS = 5 * 60 * 1000;
const CONNECTION_RECONCILE_POLL_MS = 2000;

function readStored(storage: 'local' | 'session', key: string): string {
  try {
    return (storage === 'local' ? window.localStorage : window.sessionStorage).getItem(key) || '';
  } catch {
    return '';
  }
}

function writeStored(key: string, value: string) {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // Storage can be unavailable (private windows); the choice then lasts until the page reloads.
  }
}

/**
 * The robot, its missions and connection, and the assistant conversation, for every page of the
 * app. One copy, above the pages, so the chat carries on as you move around and the robot is
 * polled once. The robots page reads all of it from here instead of keeping its own.
 */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const page = pageOf(pathname);

  const { robots, missions, activeMission, loading, refresh } = useRobotMissions();
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [projectSlug, setProjectSlugState] = useState('');
  const [robotId, setRobotIdState] = useState('');
  const connection = useRobotConnection(robotId);
  const speech = useSpeech();

  const setProjectSlug = useCallback((slug: string) => {
    setProjectSlugState(slug);
    writeStored(PROJECT_KEY, slug);
  }, []);
  const setRobotId = useCallback((id: string) => {
    setRobotIdState(id);
    writeStored(ROBOT_KEY, id);
  }, []);

  const addressProject = projectInAddress(pathname, searchParams.get('project'));

  useEffect(() => {
    listProjects()
      .then((data) => {
        setProjects(data);
        setProjectSlugState((current) => {
          if (current) return current;
          const known = (slug: string) => (slug && data.some((project) => project.slug === slug) ? slug : '');
          return known(addressProject ?? '') || known(readStored('local', PROJECT_KEY))
            || known(readStored('session', SIDEBAR_PROJECT_KEY)) || data[0]?.slug || '';
        });
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Could not load projects'));
    // Only once: later address changes are followed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!robots.length) return;
    setRobotIdState((current) => {
      if (current) return current;
      const stored = readStored('local', ROBOT_KEY);
      return robots.some((robot) => robot.username === stored) ? stored : robots[0].username;
    });
  }, [robots]);

  const selectedProject = useMemo(
    () => projects.find((project) => project.slug === projectSlug) ?? null,
    [projectSlug, projects],
  );
  const selectedRobot = useMemo(
    () => robots.find((candidate) => candidate.username === robotId) ?? null,
    [robotId, robots],
  );
  /* Recomputed whenever the mission poll refreshes `robots`, which carries last_seen_at. */
  const presence = useMemo(() => robotPresence(selectedRobot, Date.now()), [selectedRobot]);

  /* Physical state comes from the robot heartbeat. A newer command temporarily wins so connect
   * and disconnect feedback is immediate; the next heartbeat repairs cancellation races. */
  const connectionState = deriveCurrentConnection(
    connection.command,
    selectedRobot?.connection,
    selectedRobot?.last_seen_at,
    presence.online,
  );
  const lifecycleTargetReached = connection.busy && (
    (connection.command?.kind === 'connect' && connectionState === 'connected')
    || (connection.command?.kind === 'disconnect' && connectionState === 'disconnected')
  );
  const disconnectStillRunning = connection.busy
    && connection.command?.kind === 'disconnect'
    && !lifecycleTargetReached;
  const isConnected = connectionState === 'connected' && !disconnectStillRunning;

  // The command poll and presence poll are independent. While a connect may still converge
  // locally (including after an early failure response), refresh presence quickly so a confirmed
  // physical connection repairs the UI without waiting for the normal idle polling interval.
  useEffect(() => {
    const command = connection.command;
    if (!robotId || !command || command.kind !== 'connect' || connectionState === 'connected') return;
    const startedAt = parseUtcTimestamp(command.created_at);
    if (startedAt === null) return;
    const remaining = startedAt + CONNECTION_RECONCILE_MS - Date.now();
    if (remaining <= 0) return;

    void refresh({ partial: true });
    const interval = window.setInterval(
      () => void refresh({ partial: true }),
      CONNECTION_RECONCILE_POLL_MS,
    );
    const deadline = window.setTimeout(() => window.clearInterval(interval), remaining);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(deadline);
    };
  }, [connection.command, connectionState, refresh, robotId]);

  // The Files page shows one day and is blank without one, so open it the way the sidebar
  // calendar does: on the day the user named (the backend checked it has captures), else on the
  // day picked there if this project has captures that day, otherwise on its latest captured day.
  const { getDateForScope, setDateForScope } = useSelectedDate();
  const openFiles = async (asked?: string) => {
    const slug = projectSlug;
    let date: string | null = asked ?? null;
    if (!date && selectedProject) {
      try {
        const summary = await getExplorerDatesSummaryForProject(selectedProject.id);
        const days = Object.entries(summary.dates)
          .filter(([, c]) => c.images + c.videos + c.pointclouds + c.pdfs
            + Object.values(c.extra ?? {}).reduce((sum, n) => sum + n, 0) > 0)
          .map(([day]) => day)
          .sort();
        const picked = getDateForScope(CALENDAR_SCOPE);
        date = picked && days.includes(picked) ? picked : days[days.length - 1] ?? null;
      } catch {
        date = null;
      }
    }
    if (date) setDateForScope(CALENDAR_SCOPE, date);
    const href = pageHref('files', slug, { date });
    if (href) router.push(href);
  };

  // A file the backend picked ("open the first image"): found in its room's listing, then shown
  // in its viewer the way the explorers and search open one.
  const openFile = async (action: RobotAssistantAction) => {
    const { file_id: fileId, room, date } = action;
    if (!fileId || !room || !date || !selectedProject) return;
    try {
      const listing = await getExplorerByRoom(room, selectedProject.id);
      const group = listing.dates[date];
      const file = group
        ? [...group.images, ...group.videos, ...group.pointclouds, ...group.pdfs, ...Object.values(group.extra ?? {}).flat()]
            .find((f) => f.id === fileId)
        : undefined;
      if (!file) throw new Error('not listed');
      setViewerContext({ file, roomSlug: room, projectSlug, date, origin: 'room' });
      router.push(viewerHrefFor(file));
    } catch {
      toast.error("That file couldn't be opened.");
    }
  };

  // What the page on screen shows, sent with each message so "open the first image" knows which.
  const getView = () => {
    if (page === 'room_explorer') {
      let room = searchParams.get('room') ?? '';
      if (!room && projectSlug) {
        try {
          room = localStorage.getItem(`sitescope.lastRoom.${projectSlug}`) ?? '';
        } catch {
          room = '';
        }
      }
      return room && room.length <= 100 ? { room } : {};
    }
    if (page === 'files') {
      const date = searchParams.get('date') ?? '';
      return /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date } : {};
    }
    return {};
  };

  const pageHandlers = useRef<AssistantPageHandlers | null>(null);
  const [draft, setDraft] = useState<RobotAssistantDraft | null>(null);
  const draftRef = useRef<RobotAssistantDraft | null>(null);
  const pendingTab = useRef<RobotAssistantTab | null>(null);

  const assistant = useRobotAssistant({
    projectSlug,
    projectName: selectedProject?.name,
    robotId,
    page,
    getView,
    connected: isConnected,
    latestCommand: connection.command,
    missions,
    onAction: (action) => {
      // Pages are opened from here, whichever page the chat is on.
      if (action.type === 'open_file') {
        void openFile(action);
        return;
      }
      if (action.type === 'open_page') {
        if (action.page === 'files') {
          void openFiles(action.date);
          return;
        }
        const href = action.page ? pageHref(action.page, projectSlug, { room: action.room }) : null;
        if (href) router.push(href);
        return;
      }
      const handlers = pageHandlers.current;
      if (handlers) {
        handlers.onAction(action);
        return;
      }
      // No robots page open: a tab means going there; everything else just refreshes what's kept here.
      if (action.type === 'open_tab' && action.tab) {
        pendingTab.current = action.tab;
        router.push('/app/robots');
      } else if (action.type === 'robot_connecting' || action.type === 'robot_disconnecting') {
        void connection.refresh();
      } else if (action.type.startsWith('mission_')) {
        void refresh();
      }
    },
    onDraft: (next) => {
      draftRef.current = next;
      setDraft(next);
      pageHandlers.current?.onDraft(next);
    },
    // Requests made by voice get their reply spoken as well as written.
    onReply: (reply, voice) => {
      if (voice) speech.speak(reply);
    },
  });

  // The chat follows the project being looked at, but never in the middle of something: a
  // question open, a message on its way or a capture it will report on stay with their project.
  const idleRef = useRef(assistant.idle);
  idleRef.current = assistant.idle;
  useEffect(() => {
    if (!addressProject || addressProject === projectSlug) return;
    if (projects.length && !projects.some((project) => project.slug === addressProject)) return;
    if (projectSlug && !idleRef.current()) return;
    setProjectSlug(addressProject);
    // Only when the address changes, not when the chat goes idle later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressProject]);

  const registerPage = useCallback((handlers: AssistantPageHandlers | null) => {
    pageHandlers.current = handlers;
    // A draft started on another page shows as soon as the robots page is open.
    if (handlers && draftRef.current) handlers.onDraft(draftRef.current);
  }, []);
  const takePendingTab = useCallback(() => {
    const tab = pendingTab.current;
    pendingTab.current = null;
    return tab;
  }, []);

  const workspace: RobotWorkspace = {
    projects,
    projectSlug,
    setProjectSlug,
    robotId,
    setRobotId,
    robots,
    missions,
    activeMission,
    loading,
    refresh,
    connection,
    connectionState,
    isConnected,
    selectedRobot,
    presence,
    draft,
    takePendingTab,
    registerPage,
  };

  return (
    <WorkspaceContext.Provider value={workspace}>
      {children}
      <AssistantLauncher
        messages={assistant.messages}
        sending={assistant.sending}
        onSend={(text) => void assistant.send(text)}
        onReset={assistant.reset}
        disabled={!projectSlug || !robotId}
        // The robots page has its own project and robot pickers; elsewhere they're in the chat.
        selection={page === 'robots' ? undefined : {
          projects,
          projectSlug,
          onProjectChange: setProjectSlug,
          robots,
          robotId,
          onRobotChange: setRobotId,
        }}
        voice={{
          supported: speech.supported,
          listening: speech.listening,
          interim: speech.interim,
          error: speech.error,
          onStart: () => speech.listen((text) => void assistant.send(text, { voice: true })),
          onStop: speech.stopListening,
        }}
      />
    </WorkspaceContext.Provider>
  );
}

export function useRobotWorkspace(): RobotWorkspace {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('useRobotWorkspace needs AssistantProvider (components/layout/AppShell).');
  return workspace;
}

/** For the robots page: the assistant's tab changes and drafts go to it while it's open. */
export function useAssistantPage(handlers: AssistantPageHandlers) {
  const { registerPage } = useRobotWorkspace();
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    registerPage({
      onAction: (action) => latest.current.onAction(action),
      onDraft: (next) => latest.current.onDraft(next),
    });
    return () => registerPage(null);
  }, [registerPage]);
}

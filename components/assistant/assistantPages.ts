/**
 * The app pages the assistant knows about. The backend only ever names a page by its id
 * (robot_assistant.PAGE_LABELS); the addresses live here. Pages outside the app's frame (the
 * project list at /projects, project settings) aren't among them: the chat isn't on those.
 */
export type AssistantPage =
  | 'home'
  | 'files'
  | 'robots'
  | 'compare'
  | 'room_explorer'
  | 'profile'
  | 'admin'
  | 'other';

/** Which page an address is, as the assistant names it. */
export function pageOf(pathname: string): AssistantPage {
  if (pathname === '/app/robots') return 'robots';
  const project = pathname.match(/^\/app\/projects\/[^/]+(\/[^/]+)?\/?$/);
  if (project) {
    if (!project[1]) return 'home';
    if (project[1] === '/files') return 'files';
    return 'other';
  }
  if (pathname.startsWith('/app/compare')) return 'compare';
  if (pathname.startsWith('/app/room-explorer')) return 'room_explorer';
  if (pathname.startsWith('/app/profile')) return 'profile';
  if (pathname.startsWith('/app/admin')) return 'admin';
  return 'other';
}

/** Where a page is. Project pages need a project; null when there's none to go to. */
export function pageHref(page: AssistantPage, projectSlug: string): string | null {
  const slug = encodeURIComponent(projectSlug);
  switch (page) {
    case 'home':
      return projectSlug ? `/app/projects/${slug}` : null;
    case 'files':
      return projectSlug ? `/app/projects/${slug}/files` : null;
    case 'robots':
      return '/app/robots';
    case 'compare':
      return projectSlug ? `/app/compare?project=${slug}` : '/app/compare';
    case 'room_explorer':
      return projectSlug ? `/app/room-explorer?project=${slug}` : '/app/room-explorer';
    case 'profile':
      return '/app/profile';
    case 'admin':
      return '/app/admin';
    default:
      return null;
  }
}

/** The project an address shows, when it names one (the path, or ?project=). */
export function projectInAddress(pathname: string, project: string | null): string | null {
  const inPath = pathname.match(/^\/app\/projects\/([^/]+)/)?.[1];
  if (inPath) {
    try {
      return decodeURIComponent(inPath);
    } catch {
      return inPath;
    }
  }
  return project || null;
}

export const pages = ['get-started', 'providers', 'routing', 'agents', 'gateway', 'proxy', 'proxy/new', 'logs', 'settings'] as const;
export type Page = typeof pages[number];

function knownPage(value: string): Page | null {
  if (value === 'quick-start') return 'gateway';
  if (value === 'models') return 'providers';
  if (value === 'call-logs' || value === 'system-logs') return 'logs';
  return pages.find(page => page === value) ?? null;
}

export function resolveRoute(location: Pick<Location, 'pathname' | 'search' | 'hash'>): { page: Page | null; canonicalHref?: string } {
  if (location.pathname === '/') {
    const hashValue = location.hash.slice(1);
    const legacyPage = knownPage(hashValue);
    const page = legacyPage ?? 'providers';
    return { page, canonicalHref: `/${page}${location.search}${legacyPage ? '' : location.hash}` };
  }
  const trimmed = location.pathname.endsWith('/') ? location.pathname.slice(1, -1) : location.pathname.slice(1);
  const page = knownPage(trimmed);
  if (!page) return { page: null };
  if (location.pathname !== `/${page}`) {
    return { page, canonicalHref: `/${page}${location.search}${location.hash}` };
  }
  return { page };
}

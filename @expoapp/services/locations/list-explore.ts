import { runApi } from '@neup/core/infrastructure/api';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

export type ExploreLocation = {
  id: string;
  slug?: string | null;
  title: string;
  parent?: { title?: string | null } | null;
  image?: unknown;
  imageUrl?: unknown;
};

// Load active location records used by the Explore destination cards.
export function listExploreLocations() {
  const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  return runApi<{ data?: ExploreLocation[]; success?: boolean; error?: unknown }>({
    baseUrl: new URL(apiBase).origin,
    path: `${apiBase}/bridge/api.v1/locations`,
    query: { status: 'active', limit: 10, full: true },
  });
}

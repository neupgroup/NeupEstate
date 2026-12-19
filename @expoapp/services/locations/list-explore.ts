import { runApi } from '@neup/core/infrastructure/api';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

export type ExploreLocation = {
  id: string;
  slug?: string | null;
  title: string;
  parent?: { title?: string | null } | null;
  images?: unknown;
  image?: unknown;
  imageUrl?: unknown;
};

type MostListedLocationsResponse = { data?: ExploreLocation[]; pagination?: { limit: number; offset: number; total: number; hasMore: boolean }; success?: boolean; error?: unknown };

// Load locations ranked by their total listing counts.
export function listMostListedExploreLocations() {
  const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  return runApi<MostListedLocationsResponse>({
    baseUrl: new URL(apiBase).origin,
    path: `${apiBase}/bridge/api.v1/locations/most-listed`,
  });
}

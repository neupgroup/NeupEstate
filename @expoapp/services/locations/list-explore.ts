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

type TrendingLocationsResponse = { data?: Array<{ timespan: string; locations: ExploreLocation[] }>; success?: boolean; error?: unknown };

// Load locations with the most listings created during a recent time window.
export function listTrendingExploreLocations(timespan: '1d' | '10d' | '20d' | '100d' = '10d') {
  const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  return runApi<TrendingLocationsResponse>({
    baseUrl: new URL(apiBase).origin,
    path: `${apiBase}/bridge/api.v1/locations/trending`,
    query: { timespan },
  });
}

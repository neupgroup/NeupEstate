import { runApi } from '@neup/core/infrastructure/api';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

export type LocationRepresentativeRank = { slug: string | null; name: string; image: string | null; type: 'Agency' | 'Developer' | 'Agent'; listingCount: number };
type LocationRepresentativesResponse = { success?: boolean; representatives?: LocationRepresentativeRank[]; error?: string | { description?: string } };

// Fetch the frequency-ranked representatives for a canonical location slug--id.
export async function listLocationRepresentatives(slug: string): Promise<LocationRepresentativeRank[]> {
  const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const response = await runApi<LocationRepresentativesResponse>({
    baseUrl: new URL(apiBase).origin,
    path: `${apiBase}/bridge/api.v1/locations/${encodeURIComponent(slug)}/representatives`,
  });
  if (!response.ok || response.body?.success !== true) throw new Error('Unable to load location representatives.');
  return Array.isArray(response.body.representatives) ? response.body.representatives : [];
}

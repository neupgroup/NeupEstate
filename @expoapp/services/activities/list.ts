import * as SecureStore from 'expo-secure-store';
import { getAuthAccountToken } from '@neup/core/auth/session';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

export type AccountActivity = {
  id: string;
  title: string;
  details: unknown;
  activityOn: string;
};

export type AccountActivityType = 'listing' | 'inquiry' | 'search';

// Fetch the signed-in user's newest account activity from the activity API.
export async function listAccountActivities(input: { limit?: number; offset?: number; type?: AccountActivityType } = {}) {
  const token = await getAuthAccountToken() ?? await SecureStore.getItemAsync('auth_account');
  if (!token) return { activities: [], totalCount: 0 };
  const apiBaseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const query = new URLSearchParams({ limit: String(input.limit ?? 50), offset: String(input.offset ?? 0) });
  if (input.type) query.set('type', input.type);
  const response = await fetch(`${apiBaseUrl}/bridge/api.v1/activities?${query}`, { headers: { 'x-auth': token } });
  const body = await response.json() as { success?: boolean; result?: { activities?: AccountActivity[]; totalCount?: number }; error?: { description?: string } };
  if (!response.ok || body.success !== true) throw new Error(body.error?.description ?? 'Unable to load account activity.');
  return { activities: body.result?.activities ?? [], totalCount: body.result?.totalCount ?? 0 };
}

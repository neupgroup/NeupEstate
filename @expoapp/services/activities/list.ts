import * as SecureStore from 'expo-secure-store';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

export type AccountActivity = {
  id: string;
  title: string;
  details: unknown;
  activityOn: string;
};

// Fetch the signed-in user's newest account activity from the activity API.
export async function listAccountActivities(input: { limit?: number; offset?: number } = {}) {
  const token = await SecureStore.getItemAsync('auth_account');
  if (!token) return [];
  const apiBaseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const query = new URLSearchParams({ limit: String(input.limit ?? 50), offset: String(input.offset ?? 0) });
  const response = await fetch(`${apiBaseUrl}/bridge/api.v1/activities?${query}`, { headers: { 'x-auth': token } });
  const body = await response.json() as { success?: boolean; result?: { activities?: AccountActivity[] }; error?: { description?: string } };
  if (!response.ok || body.success !== true) throw new Error(body.error?.description ?? 'Unable to load account activity.');
  return body.result?.activities ?? [];
}

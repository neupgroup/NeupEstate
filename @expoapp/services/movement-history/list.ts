import * as SecureStore from 'expo-secure-store';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

export type ServerMovementRecord = {
  id: string;
  ownerId: string;
  deviceId: string;
  coordinates: string;
  recordedAt: string;
  receivedAt: string;
};

// Load server-synced movement records for the requested owner's profile.
export async function listMovementHistory(ownerId: string): Promise<ServerMovementRecord[]> {
  const token = await SecureStore.getItemAsync('auth_account');
  if (!token) return [];
  const apiBaseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const response = await fetch(`${apiBaseUrl}/bridge/api.v1/movement-history?ownerId=${encodeURIComponent(ownerId)}`, { headers: { 'x-auth': token } });
  const body = await response.json() as { success?: boolean; result?: { records?: ServerMovementRecord[] } };
  if (!response.ok || body.success !== true) throw new Error('Unable to load server location activity.');
  return body.result?.records ?? [];
}

// Delete a movement record from the authenticated account's server history.
export async function deleteServerMovementHistory(id: string) {
  const token = await SecureStore.getItemAsync('auth_account');
  if (!token) throw new Error('Sign in to delete server location activity.');
  const apiBaseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const response = await fetch(`${apiBaseUrl}/bridge/api.v1/movement-history?id=${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'x-auth': token } });
  const body = await response.json() as { success?: boolean };
  if (!response.ok || body.success !== true) throw new Error('Unable to delete server location activity.');
}

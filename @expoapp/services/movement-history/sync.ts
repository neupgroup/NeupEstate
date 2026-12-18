import * as SecureStore from 'expo-secure-store';
import { getUnsentMovementHistory, markMovementHistorySent } from '@/data/movement-history';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';
const AUTH_TOKEN_KEY = 'auth_account';

// Upload a bounded batch and mark it sent only after the API acknowledges its IDs.
export async function syncMovementHistory(accountId: string) {
  const token = await SecureStore.getItemAsync(AUTH_TOKEN_KEY);
  if (!token) return;

  const samples = getUnsentMovementHistory(accountId);
  if (!samples.length) return;

  const apiBaseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  try {
    const response = await fetch(`${apiBaseUrl}/bridge/api.v1/movement-history`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-auth': token,
      },
      body: JSON.stringify(samples),
    });
    const body = await response.json() as {
      success?: boolean;
      result?: { ids?: unknown; received_at?: string };
    };
    if (!response.ok || body.success !== true || !Array.isArray(body.result?.ids)) {
      console.warn('[movement] Upload was not accepted; samples remain queued.', response.status);
      return;
    }

    const acceptedIds = body.result.ids.filter((id): id is string => typeof id === 'string');
    markMovementHistorySent(acceptedIds, body.result.received_at || new Date().toISOString());
  } catch (error) {
    console.warn('[movement] Unable to upload samples; they remain queued.', error);
  }
}

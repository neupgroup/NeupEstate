import { getAuthAccountToken } from '@neup/core/auth/session';
import * as SecureStore from 'expo-secure-store';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

type ListingViewResponse = { success?: boolean; result?: { id?: string; activeFor?: number }; error?: { description?: string } };

// Send a signed-in listing view to the activity API and return its update ID.
export async function createListingViewActivity(listingSlug: string) {
  const token = await getAuthAccountToken() ?? await SecureStore.getItemAsync('auth_account');
  if (!token || !listingSlug) throw new Error('Sign in to record listing activity.');
  const apiBaseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const response = await fetch(`${apiBaseUrl}/bridge/api.v1/activities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-auth': token },
    body: JSON.stringify({ activity: 'estate.listings.view', details: { slug: listingSlug } }),
  });
  const body = await response.json() as ListingViewResponse;
  if (!response.ok || body.success !== true || typeof body.result?.id !== 'string') throw new Error(body.error?.description ?? 'Unable to record listing activity.');
  return body.result.id;
}

// Send cumulative active milliseconds for a recent listing view activity.
export async function updateListingViewDuration(activityId: string, activeFor: number) {
  const token = await getAuthAccountToken() ?? await SecureStore.getItemAsync('auth_account');
  if (!token || !activityId) return false;
  const apiBaseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const response = await fetch(`${apiBaseUrl}/bridge/api.v1/activities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-auth': token },
    body: JSON.stringify({ activity: activityId, activeFor }),
  });
  const body = await response.json() as ListingViewResponse;
  return response.ok && body.success === true;
}

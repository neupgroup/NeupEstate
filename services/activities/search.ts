import { logActivity } from '@/services/activities/log';

// Record one submitted listing search for its authenticated account.
export async function logSearchActivity(accountId: string) {
  if (!accountId) return;
  await logActivity({
    userId: accountId,
    activity: 'estate.search.make',
    activityOn: new Date().toISOString(),
  });
}

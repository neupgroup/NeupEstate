import { logActivity } from '@/services/activities/log';

// Record one submitted listing search for its authenticated account.
export async function logSearchActivity(input: { accountId: string; query: string; filters: Record<string, unknown> }) {
  const { accountId, query, filters } = input;
  if (!accountId) return;
  await logActivity({
    userId: accountId,
    activity: 'estate.search.make',
    activityOn: new Date().toISOString(),
    details: { query, filters },
  });
}

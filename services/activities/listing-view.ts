import { Prisma } from '@/prisma/client';
import { prisma } from '@neup/core/database/prisma';
import { logActivity } from '@/services/activities/log';
import { getListingSlugId, listingSlugWhere, parseListingSlugId } from '@/services/listings/slug';

const ACTIVITY_UPDATE_WINDOW_MS = 2 * 60 * 1000;

type ListingViewUpdateResult = { success: true } | { success: false; code: 'invalid_activity' | 'expired' | 'duration_regression'; description: string };
type ListingViewRow = { accountId: string; title: string; details: unknown; activityOn: Date };

// Convert listing-view details into Prisma's accepted JSON input type.
function toActivityDetailsJson(value: Record<string, unknown>): Prisma.InputJsonValue {
  const serializedValue = JSON.stringify(value);
  if (serializedValue === undefined) throw new Error('Listing activity details must be JSON serializable.');
  return JSON.parse(serializedValue) as Prisma.InputJsonValue;
}

// Create a listing view record and return its activity ID for duration updates.
export async function createListingViewActivity(accountId: string, listingSlug: string) {
  const parsedSlug = parseListingSlugId(listingSlug);
  const listingWhere = listingSlugWhere(listingSlug);
  if (!accountId || !parsedSlug || !listingSlug.includes('--') || !listingWhere) return null;
  const listing = await prisma.listing.findFirst({
    where: listingWhere,
    select: { id: true, slug: true, title: true },
  });
  if (!listing) return null;
  const activityId = await logActivity({
    userId: accountId,
    activity: 'estate.listings.view',
    activityOn: new Date().toISOString(),
    details: { id: listing.id, slug: getListingSlugId(listing), title: listing.title, activeFor: 0, lastUpdated: new Date().toISOString() },
  });
  return activityId || null;
}

// Update cumulative active viewing time only while the owned activity remains recent.
export async function updateListingViewActivity(accountId: string, activityId: string, activeFor: number): Promise<ListingViewUpdateResult> {
  if (!accountId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(activityId) || !Number.isSafeInteger(activeFor) || activeFor < 0) {
    return { success: false, code: 'invalid_activity', description: 'activity must be an activity UUID and activeFor must be a non-negative number of milliseconds.' };
  }

  return prisma.$transaction(async (transaction) => {
    const rows = await transaction.$queryRaw<ListingViewRow[]>(Prisma.sql`
      SELECT "accountId", "title", "details", "activityOn"
      FROM "activity"
      WHERE "id" = ${activityId}::uuid
      FOR UPDATE
    `);
    const activity = rows[0];
    if (!activity || activity.accountId !== accountId || activity.title !== 'estate.listings.view' || !activity.details || typeof activity.details !== 'object' || Array.isArray(activity.details)) {
      return { success: false, code: 'invalid_activity', description: 'This listing activity cannot be updated.' };
    }

    const details = activity.details as Record<string, unknown>;
    const previousActiveFor = typeof details.activeFor === 'number' ? details.activeFor : 0;
    const lastUpdated = typeof details.lastUpdated === 'string' ? Date.parse(details.lastUpdated) : activity.activityOn.getTime();
    const now = Date.now();
    if (!Number.isFinite(lastUpdated) || lastUpdated > now || now - lastUpdated >= ACTIVITY_UPDATE_WINDOW_MS) {
      return { success: false, code: 'expired', description: 'This listing activity can no longer be updated.' };
    }
    if (activeFor < previousActiveFor) {
      return { success: false, code: 'duration_regression', description: 'activeFor cannot be lower than the previously recorded duration.' };
    }
    if (activeFor === previousActiveFor) return { success: true };

    await transaction.activity.update({
      where: { id: activityId },
      data: { details: toActivityDetailsJson({ ...details, activeFor, lastUpdated: new Date(now).toISOString() }) },
    });
    return { success: true };
  });
}

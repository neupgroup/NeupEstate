import { prisma } from '@neup/core/database/prisma';

// List a bounded page of activity records belonging to one account.
export type AccountActivityType = 'listing' | 'inquiry' | 'search';

// Recognize both persisted listing view event names during the activity transition.
function isListingViewActivity(title: string) {
  return title === 'estate.listings.viewActivity' || title === 'estate.listings.view';
}

// Match an account activity to the requested activity category.
function getActivityTypeWhere(type?: AccountActivityType) {
  if (!type) return {};
  if (type === 'listing') return { OR: [{ title: { startsWith: 'estate.listing.' } }, { title: { startsWith: 'estate.listings.' } }, { title: { startsWith: 'property.' } }] };
  return { title: { contains: type, mode: 'insensitive' as const } };
}

// List a bounded page of activity records belonging to one account and category.
export async function listAccountActivities(accountId: string, input: { limit: number; offset: number; type?: AccountActivityType }) {
  const where = { accountId, ...getActivityTypeWhere(input.type) };
  const [activities, totalCount] = await Promise.all([
    prisma.activity.findMany({
      where,
      orderBy: [{ activityOn: 'desc' }, { id: 'desc' }],
      take: input.limit,
      skip: input.offset,
      select: { id: true, title: true, details: true, activityOn: true },
    }),
    prisma.activity.count({ where }),
  ]);
  if (input.type !== 'listing') return { activities, totalCount };

  const missingTitleIds = activities.flatMap((activity) => {
    if (!isListingViewActivity(activity.title) || !activity.details || typeof activity.details !== 'object' || Array.isArray(activity.details)) return [];
    const details = activity.details as Record<string, unknown>;
    return typeof details.title === 'string' && details.title.trim() ? [] : typeof details.id === 'string' ? [details.id] : [];
  });
  if (missingTitleIds.length === 0) return { activities, totalCount };

  const listings = await prisma.listing.findMany({ where: { id: { in: missingTitleIds } }, select: { id: true, title: true } });
  const listingTitles = new Map(listings.map((listing) => [listing.id, listing.title]));
  const titledActivities = activities.map((activity) => {
    if (!isListingViewActivity(activity.title) || !activity.details || typeof activity.details !== 'object' || Array.isArray(activity.details)) return activity;
    const details = activity.details as Record<string, unknown>;
    if (typeof details.title === 'string' && details.title.trim()) return activity;
    const title = typeof details.id === 'string' ? listingTitles.get(details.id) : undefined;
    return title ? { ...activity, details: { ...details, title } } : activity;
  });
  return { activities: titledActivities, totalCount };
}

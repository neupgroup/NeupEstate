import { prisma } from '@neup/core/database/prisma';

// List a bounded page of activity records belonging to one account.
export type AccountActivityType = 'listing' | 'inquiry' | 'search';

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
  return { activities, totalCount };
}

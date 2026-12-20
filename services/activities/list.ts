import { prisma } from '@neup/core/database/prisma';

// List a bounded page of activity records belonging to one account.
export async function listAccountActivities(accountId: string, input: { limit: number; offset: number }) {
  const where = { accountId };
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

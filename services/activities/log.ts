'use server';

import { prisma } from '@neup/core/database/prisma';
import type { CreateUserActivityInput } from '@/types';
import { Prisma } from '@/prisma/client';

// Convert an activity details object into Prisma's JSON input type.
function toPrismaJsonValue(value: Record<string, unknown>): Prisma.InputJsonValue {
  const serializedValue = JSON.stringify(value);
  if (serializedValue === undefined) throw new Error('Activity details must be JSON serializable.');
  return JSON.parse(serializedValue) as Prisma.InputJsonValue;
}

export async function logActivity(activityData: CreateUserActivityInput): Promise<string> {
  try {
    if (!activityData.userId) return '';
    const activity = await prisma.activity.create({
      data: {
        accountId: activityData.userId,
        title: activityData.activity,
        details: toPrismaJsonValue(activityData.details ?? { page: activityData.page ?? null, propertyId: activityData.propertyId ?? null, duration: activityData.duration ?? null }),
        activityOn: new Date(activityData.activityOn),
        ipAddress: 'unknown',
      },
    });
    return activity.id;
  } catch (error) {
    return '';
  }
}

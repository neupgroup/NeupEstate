import { prisma } from '@neup/core/database/prisma';
import { Prisma } from '@/prisma/client';
import { mapPurposeToEnum, mapTypeToEnum } from '@/inapp/database/adapters';

// Create a pending-creation listing row with its owner and complete current draft payload.
export async function createListingDraft(input: { ownerId: string; draftData: Record<string, unknown> }) {
  return prisma.listing.create({
    data: {
      status: 'pendingCreation',
      draftOwnerId: input.ownerId,
      draftData: JSON.parse(JSON.stringify(input.draftData)) as Prisma.InputJsonValue,
      ...(typeof input.draftData.category === 'string' ? { type: mapTypeToEnum(input.draftData.category) } : {}),
      ...(typeof input.draftData.purpose === 'string' ? { purpose: mapPurposeToEnum(input.draftData.purpose) } : {}),
    },
    select: { id: true },
  });
}

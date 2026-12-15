import { prisma } from '@neup/core/database/prisma';
import {
  ListingBaseTypeSchema,
  ListingPurposeSchema,
  ListingUsageTypeSchema,
} from '@/types/listing';
import { mapPurposeToEnum, mapTypeToEnum } from '@/inapp/database/adapters';
import type { CanvasContext } from './_shared';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

type ListingBasicsInput = Record<string, unknown>;

// Read a nested basics object when present, otherwise use the provided object.
function getBasicsInput(input: unknown): ListingBasicsInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Object.assign(new Error('Basics data must be an object.'), {
      code: 'invalid_data',
      status: 400,
    });
  }

  const outer = input as ListingBasicsInput;
  const basics = outer.basics;
  if (basics && typeof basics === 'object' && !Array.isArray(basics)) {
    return basics as ListingBasicsInput;
  }

  return outer;
}

// Keep existing listing detail fields while saving normalized basics values.
async function saveBasicsDetails(
  context: CanvasContext,
  input: { type: string; purpose: string; nature: string[] },
) {
  const listing = await prisma.listing.findUnique({
    where: { id: context.listingId },
    select: { details: true },
  });
  const details = listing?.details && typeof listing.details === 'object' && !Array.isArray(listing.details)
    ? listing.details as Record<string, unknown>
    : {};

  await prisma.listing.update({
    where: { id: context.listingId },
    data: {
      details: {
        ...details,
        category: input.type === 'Space' ? 'Commercial Space' : input.type,
        purpose: input.purpose,
        types: input.nature,
      } as never,
    },
  });
}

// Allow basics to be set only during listing initialization.
async function requireUninitializedBasics(listingId: string) {
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: { purpose: true, type: true },
  });

  if (!listing) {
    throw Object.assign(new Error('Listing was not found.'), {
      code: 'listing_not_found',
      status: 404,
    });
  }

  if (listing.purpose !== null || listing.type !== null) {
    throw Object.assign(new Error('Listing purpose, type, and nature can only be set during initialization.'), {
      code: 'basics_already_initialized',
      status: 409,
    });
  }
}

// Validate and save the listing purpose, type, and nature fields.
export async function saveBasics(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.create);
  const data = getBasicsInput(input);
  const type = ListingBaseTypeSchema.parse(data.type ?? data.category);
  const purpose = ListingPurposeSchema.parse(data.purpose);
  const nature = ListingUsageTypeSchema.array().min(1).parse(data.nature ?? data.types);
  await requireUninitializedBasics(context.listingId);

  await prisma.$transaction(async (transaction) => {
    await transaction.listing.update({
      where: { id: context.listingId },
      data: {
        type: mapTypeToEnum(type),
        purpose: mapPurposeToEnum(purpose),
      },
    });

    await saveBasicsDetails(context, { type, purpose, nature });
  });

  return {
    type,
    purpose,
    nature,
    listingId: context.listingId,
  };
}

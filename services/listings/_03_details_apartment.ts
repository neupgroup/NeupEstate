'use server';

import { prisma } from '@neup/core/database/prisma';
import { Prisma } from '@/prisma/client';
import { parseListingSlugId } from '@/services/listings/slug';

// Resolve an apartment listing before updating its area allocation fields.
async function findApartment(slug: string) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return null;
  return prisma.listing.findFirst({ where: { id: parsed.id, slug: parsed.slug, type: 'APARTMENT' }, select: { id: true, details: true } });
}

// Update one apartment area field, storing allocation metadata in listing details.
async function updateApartmentArea(slug: string, field: 'privateArea' | 'limitedCommonArea' | 'commonArea', value: number) {
  if (!Number.isFinite(value) || value < 0) throw new Error('Area must be a non-negative finite number.');
  const listing = await findApartment(slug);
  if (!listing) throw new Error('Apartment listing was not found.');
  const details = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details) ? listing.details as Record<string, unknown> : {};
  await prisma.listing.update({ where: { id: listing.id }, data: { details: ({ ...details, apartmentDetails: { ...((details.apartmentDetails as Record<string, unknown>) ?? {}), [field]: value } } as Prisma.InputJsonValue) } });
  return { slug };
}

// Update the apartment private area in square metres.
export async function updatePrivateArea(slug: string, value: number) { return updateApartmentArea(slug, 'privateArea', value); }
// Update the limited common area in square metres.
export async function updateLimitedCommonArea(slug: string, value: number) { return updateApartmentArea(slug, 'limitedCommonArea', value); }
// Update the common area in square metres.
export async function updateCommonArea(slug: string, value: number) { return updateApartmentArea(slug, 'commonArea', value); }

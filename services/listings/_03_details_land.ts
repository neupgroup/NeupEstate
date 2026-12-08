'use server';

import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';

// Resolve a land listing by its canonical slug and ID pair.
async function findLand(slug: string) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return null;
  return prisma.listing.findFirst({ where: { id: parsed.id, slug: parsed.slug, type: 'LAND' }, select: { id: true } });
}

// Update land area in square metres.
export async function updateLandArea(slug: string, value: number) {
  if (!Number.isFinite(value) || value < 0) throw new Error('Area must be a non-negative finite number.');
  const listing = await findLand(slug);
  if (!listing) throw new Error('Land listing was not found.');
  await prisma.propertyLandDetail.update({ where: { listingsId: listing.id }, data: { area: value } });
  return { slug };
}

// Update the land facing direction.
export async function updateLandFacing(slug: string, value: string) {
  const facing = value.trim();
  if (!['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'].includes(facing)) throw new Error('Choose a valid facing direction.');
  const listing = await findLand(slug);
  if (!listing) throw new Error('Land listing was not found.');
  await prisma.propertyLandDetail.update({ where: { listingsId: listing.id }, data: { facing } });
  return { slug };
}

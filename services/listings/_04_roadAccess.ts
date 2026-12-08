'use server';

import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';

// Resolve a listing and one of its road detail rows from the public slug.
async function findRoad(slug: string) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return null;
  return prisma.listing.findFirst({ where: { id: parsed.id, slug: parsed.slug }, select: { id: true, roadDetails: { select: { id: true } } } });
}

// Update which direction the road lies from the property.
export async function updateRoadFacing(slug: string, direction: string) {
  const normalized = direction.trim();
  if (!['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'].includes(normalized)) throw new Error('Choose a valid road direction.');
  const listing = await findRoad(slug);
  if (!listing) throw new Error('Listing was not found.');
  const current = await prisma.listingRoadDetail.findFirst({ where: { listingsId: listing.id }, select: { id: true } });
  if (current) await prisma.listingRoadDetail.update({ where: { id: current.id }, data: { directionFromProperty: normalized } });
  else await prisma.listingRoadDetail.create({ data: { listingsId: listing.id, directionFromProperty: normalized } });
  return { slug };
}

// Update road access width in metres.
export async function updateRoadSize(slug: string, widthMeters: number) {
  if (!Number.isFinite(widthMeters) || widthMeters < 0) throw new Error('Road width must be a non-negative finite number.');
  const listing = await findRoad(slug);
  if (!listing) throw new Error('Listing was not found.');
  const current = await prisma.listingRoadDetail.findFirst({ where: { listingsId: listing.id }, select: { id: true } });
  if (current) await prisma.listingRoadDetail.update({ where: { id: current.id }, data: { width: widthMeters } });
  else await prisma.listingRoadDetail.create({ data: { listingsId: listing.id, width: widthMeters } });
  return { slug };
}

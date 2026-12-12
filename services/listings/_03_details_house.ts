'use server';

import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';

// Resolve listing identity and confirm the stored category before a detail update.
async function findHouseListing(slug: string) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return null;
  return prisma.listing.findFirst({ where: { id: parsed.id, slug: parsed.slug, type: 'HOUSE' }, select: { id: true, houseDetail: true, details: true } });
}

// Update one numeric house detail and return the canonical listing slug.
async function updateHouseNumber(slug: string, field: 'area' | 'landArea' | 'floors', value: number) {
  if (!Number.isFinite(value) || value < 0) throw new Error('Value must be a non-negative finite number.');
  const listing = await findHouseListing(slug);
  if (!listing) throw new Error('House listing was not found.');
  const table = field === 'landArea' ? 'land' : 'house';
  if (table === 'house') {
    await prisma.listingHouse.update({ where: { listingsId: listing.id }, data: field === 'area' ? { area: value } : { floors: Math.trunc(value) } });
  } else {
    await prisma.propertyLandDetail.update({ where: { listingsId: listing.id }, data: { area: value } });
  }
  return { slug };
}

// Update the house built-up area in square metres.
export async function updateBuiltUpArea(slug: string, value: number) { return updateHouseNumber(slug, 'area', value); }
// Update the land area for a house listing in square metres.
export async function updateLandArea(slug: string, value: number) { return updateHouseNumber(slug, 'landArea', value); }
// Update the house building facing direction.
export async function updateBuildingFacing(slug: string, value: string) { return updateHouseText(slug, 'facing', value); }
// Update the underlying land facing direction.
export async function updateLandFacing(slug: string, value: string) {
  const listing = await findHouseListing(slug);
  if (!listing) throw new Error('House listing was not found.');
  await prisma.propertyLandDetail.update({ where: { listingsId: listing.id }, data: { facing: requireFacing(value) } });
  return { slug };
}
// Update the construction start year.
export async function updateConstructionStartDate(slug: string, value: number) { return updateConstructionDate(slug, 'startedOn', value); }
// Update the construction completion year.
export async function updateConstructionEndDate(slug: string, value: number) { return updateConstructionDate(slug, 'endedOn', value); }
// Update the number of floors.
export async function updateFloorCount(slug: string, value: number) { return updateHouseNumber(slug, 'floors', value); }

// Update a persisted house field not exposed as a dedicated area operation.
async function updateHouseText(slug: string, field: 'facing', value: string | number) {
  const listing = await findHouseListing(slug);
  if (!listing) throw new Error('House listing was not found.');
  if (field === 'facing') await prisma.listingHouse.update({ where: { listingsId: listing.id }, data: { facing: requireFacing(String(value)) } });
  return { slug };
}

// Store a year as the first day of that year and preserve its declared precision.
async function updateConstructionDate(slug: string, field: 'startedOn' | 'endedOn', value: number) {
  if (!Number.isInteger(value) || value < 1 || value > 9999) throw new Error('Construction year must be a valid four-digit year.');
  const listing = await findHouseListing(slug);
  if (!listing) throw new Error('House listing was not found.');
  const date = new Date(Date.UTC(value, 0, 1));
  await prisma.listingConstructions.upsert({
    where: { listingId: listing.id },
    create: { listingId: listing.id, [field]: date, [field === 'startedOn' ? 'startedOnType' : 'endedOnType']: 'YYYY' },
    update: { [field]: date, [field === 'startedOn' ? 'startedOnType' : 'endedOnType']: 'YYYY' },
  });
  return { slug };
}

// Validate a facing value against the directions accepted by listing forms.
function requireFacing(value: string): string {
  const normalized = value.trim();
  if (!['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'].includes(normalized)) throw new Error('Choose a valid facing direction.');
  return normalized;
}

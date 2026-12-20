import { prisma } from '@neup/core/database/prisma';
import { getPaginatedListings } from '@/services/listings/list';
import { identifyAccountRequirement } from '@/services/requirements/identify';
import { listingSlugWhere } from '@/services/listings/slug';
import { getListingSlugId } from '@/services/listings/slug';
import { mapRecord } from '@/services/listings/shared';
import type { PropertyPurpose, PropertyType } from '@/inapp/database/adapters';
import type { Listing } from '@/types';

type RelatedListing = Listing & { id: string; slug: string };
type ListingMatch = { listing: RelatedListing; score: number };
const RELATED_LISTING_LIMIT = 10;

// Return up to ten similar listings, then requirement based recommendations for the same listing.
export async function getListingRecommendations(slug: string, accountId?: string): Promise<{ similar: RelatedListing[]; recommended: RelatedListing[] }> {
  const targetWhere = listingSlugWhere(slug);
  if (!targetWhere) throw new Error('A canonical listing slug is required.');
  const target = await prisma.listing.findFirst({
    where: targetWhere,
    select: {
      id: true, slug: true, type: true, purpose: true, priceListed: true,
      landDetail: { select: { area: true } },
      locationRecord: { select: { id: true, childOf: true, parent: { select: { id: true, childOf: true } } } },
    },
  });
  if (!target) throw new Error('Listing not found.');

  const similar = await findSimilarListings(target);
  const targetSlug = getListingSlugId({ id: target.id, slug: target.slug });
  const recommended = await findRecommendedListings(accountId, targetSlug, new Set(similar.map((listing) => listing.slug)));
  return { similar, recommended };
}

// Return listings matched to the account's saved requirements, falling back to recent active listings.
export function getRecommendedListings(accountId?: string, limit = RELATED_LISTING_LIMIT): Promise<RelatedListing[]> {
  const boundedLimit = Math.max(1, Math.min(RELATED_LISTING_LIMIT, Math.floor(limit) || RELATED_LISTING_LIMIT));
  return findRecommendedListings(accountId, '', new Set(), boundedLimit);
}

// Apply increasingly broad location and price/area tiers, preserving the strongest matches first.
async function findSimilarListings(target: {
  id: string; type: PropertyType | null; purpose: PropertyPurpose | null; priceListed: unknown;
  landDetail: { area: unknown } | null;
  locationRecord: { id: string; childOf: string | null; parent: { id: string; childOf: string | null } | null } | null;
}): Promise<RelatedListing[]> {
  if (!target.type || !target.purpose) return [];
  const price = finiteNumber(target.priceListed);
  const area = finiteNumber(target.landDetail?.area);
  const isLandOrHouse = target.type === 'LAND' || target.type === 'HOUSE';
  const parentId = target.locationRecord?.childOf;
  const grandparentId = target.locationRecord?.parent?.childOf;
  const tiers: Array<{ location?: Record<string, unknown>; pricePercent?: number; areaPercent?: number }> = [];
  if (parentId) tiers.push({ location: { childOf: parentId }, pricePercent: 0.1, ...(isLandOrHouse ? { areaPercent: 0.1 } : {}) });
  if (grandparentId) tiers.push({ location: { parent: { childOf: grandparentId } }, pricePercent: 0.1, ...(isLandOrHouse ? { areaPercent: 0.1 } : {}) });
  if (grandparentId) tiers.push({ location: { parent: { childOf: grandparentId } }, pricePercent: 0.2, ...(isLandOrHouse ? { areaPercent: 0.2 } : {}) });

  const matches = new Map<string, ListingMatch>();
  for (const tier of tiers) {
    const priceRange = price !== null && tier.pricePercent !== undefined ? percentageRange(price, tier.pricePercent) : undefined;
    const areaRange = area !== null && tier.areaPercent !== undefined ? percentageRange(area, tier.areaPercent) : undefined;
    const records = await prisma.listing.findMany({
      where: {
        id: { not: target.id }, type: target.type, purpose: target.purpose,
        status: 'active', isApproved: true,
        ...(priceRange ? { priceListed: { gte: priceRange.min, lte: priceRange.max } } : {}),
        ...(areaRange ? { landDetail: { is: { area: { gte: areaRange.min, lte: areaRange.max } } } } : {}),
        ...(tier.location ? { locationRecord: tier.location } : {}),
      },
      include: { locationRecord: { include: { parent: true } }, houseDetail: true, construction: true, apartmentDetail: true, landDetail: true, roadDetails: true, commercialDetail: true, owners: true, documents: true, marketingContent: true, features: true, amenities: true, representatives: { include: { representative: { select: { id: true, accountType: true, displayName: true, displayImage: true } } } } },
      take: 100,
    });
    const sortedRecords = records.map((record) => ({ listing: mapRecommendedListing(record), score: listingSimilarityScore(record.priceListed, (record as any).landDetail?.area, price, area) }))
      .sort((left, right) => left.score - right.score);
    for (const match of sortedRecords) if (!matches.has(match.listing.slug)) matches.set(match.listing.slug, match);
    if (matches.size >= RELATED_LISTING_LIMIT) break;
  }
  return [...matches.values()].slice(0, RELATED_LISTING_LIMIT).map(({ listing }) => listing);
}

// Load listings matching each saved requirement and exclude the current and similar listings.
async function findRecommendedListings(accountId: string | undefined, listingSlug: string, excludedSlugs: Set<string>, limit = RELATED_LISTING_LIMIT): Promise<RelatedListing[]> {
  if (!accountId) return getLatestListings(listingSlug, excludedSlugs, limit);
  await identifyAccountRequirement(accountId);
  const requirements = await prisma.accountRequirement.findMany({
    where: { accountId },
    include: { requirement: true },
  });
  const identifiedLimit = Math.ceil(limit * 0.4);
  const manualLimit = limit - identifiedLimit;
  const identified = await findRequirementListings(requirements.filter((link) => link.type === 'identified').map((link) => link.requirement), listingSlug, excludedSlugs, identifiedLimit);
  const manual = await findRequirementListings(requirements.filter((link) => link.type === 'manual').map((link) => link.requirement), listingSlug, excludedSlugs, manualLimit);
  const recommended = new Map<string, RelatedListing>();
  for (const listing of identified.slice(0, identifiedLimit)) recommended.set(listing.slug, listing);
  for (const listing of manual.slice(0, manualLimit)) if (!recommended.has(listing.slug)) recommended.set(listing.slug, listing);
  if (recommended.size < limit) {
    for (const listing of [...identified, ...manual]) {
      if (!recommended.has(listing.slug)) recommended.set(listing.slug, listing);
      if (recommended.size >= limit) break;
    }
  }
  if (recommended.size < limit) {
    for (const listing of await getLatestListings(listingSlug, excludedSlugs, limit)) {
      if (!recommended.has(listing.slug)) recommended.set(listing.slug, listing);
      if (recommended.size >= limit) break;
    }
  }
  return [...recommended.values()].slice(0, limit);
}

// Match a group of requirements and return distinct listings in database order.
async function findRequirementListings(requirements: Array<{
  minBudget: number | null; maxBudget: number | null; minArea: unknown; maxArea: unknown; location: string | null;
  propertyType: string[]; purpose: string | null; minBedrooms: number | null; minBathrooms: number | null; nature: string[];
}>, listingSlug: string, excludedSlugs: Set<string>, limit: number): Promise<RelatedListing[]> {
  if (limit <= 0) return [];
  const recommended = new Map<string, RelatedListing>();
  for (const requirement of requirements) {
    const filters: Record<string, unknown> = {};
    if (requirement.minBudget !== undefined) filters.minPrice = requirement.minBudget;
    if (requirement.maxBudget !== undefined) filters.maxPrice = requirement.maxBudget;
    if (requirement.location) filters.location = requirement.location;
    if (requirement.propertyType?.length) filters.category = requirement.propertyType;
    if (requirement.purpose) filters.purpose = [requirement.purpose];
    if (requirement.minArea !== null && requirement.minArea !== undefined) filters.minArea = finiteNumber(requirement.minArea) ?? undefined;
    if (requirement.maxArea !== null && requirement.maxArea !== undefined) filters.maxArea = finiteNumber(requirement.maxArea) ?? undefined;
    if (requirement.minBedrooms !== undefined) filters.minBedrooms = requirement.minBedrooms;
    if (requirement.minBathrooms !== undefined) filters.minBathrooms = requirement.minBathrooms;
    const { listings } = await getPaginatedListings({ filters: filters as never, limit: Math.max(limit, 10), orderBy: 'newestFirst' });
    for (const rawListing of listings as RelatedListing[]) {
      const listing = withCanonicalListingSlug(rawListing);
      if (listing.slug === listingSlug || excludedSlugs.has(listing.slug)) continue;
      recommended.set(listing.slug, listing);
      if (recommended.size >= limit) return [...recommended.values()];
    }
  }
  return [...recommended.values()];
}

// Fill recommendations from the newest active listings when requirement matches are sparse.
async function getLatestListings(listingSlug: string, excludedSlugs: Set<string>, limit: number): Promise<RelatedListing[]> {
  const { listings } = await getPaginatedListings({ limit: limit + 1, orderBy: 'newestFirst' });
  return (listings as RelatedListing[]).map(withCanonicalListingSlug).filter((listing) => listing.slug !== listingSlug && !excludedSlugs.has(listing.slug)).slice(0, limit);
}

// Keep public listing identifiers in slug--id format without exposing the database ID separately.
function withCanonicalListingSlug(listing: RelatedListing): RelatedListing {
  const slug = listing.slug.includes('--') ? listing.slug : getListingSlugId({ slug: listing.slug, id: listing.id });
  return { ...listing, id: slug, slug };
}

// Convert mapped query results to the app's canonical public listing identifier shape.
function mapRecommendedListing(record: any): RelatedListing {
  const listing = mapRecord(record);
  const slug = getListingSlugId({ slug: listing.slug, id: record.id });
  return { ...listing, id: slug, slug } as RelatedListing;
}

// Return a finite numeric value for Prisma Decimal and numeric fields.
function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object' && 'toString' in value) {
    const converted = Number(String(value));
    return Number.isFinite(converted) ? converted : null;
  }
  return null;
}

// Build an inclusive percentage range around a positive listing value.
function percentageRange(value: number, percent: number) {
  return { min: value * (1 - percent), max: value * (1 + percent) };
}

// Prefer listings with the closest price and land area when both values exist.
function listingSimilarityScore(otherPriceValue: unknown, otherAreaValue: unknown, price: number | null, area: number | null): number {
  const otherPrice = finiteNumber(otherPriceValue);
  const otherArea = finiteNumber(otherAreaValue);
  const priceDistance = price && otherPrice !== null ? Math.abs(otherPrice - price) / price : 0;
  const areaDistance = area && otherArea !== null ? Math.abs(otherArea - area) / area : 0;
  return priceDistance + areaDistance;
}

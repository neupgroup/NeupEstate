'use server';

import { prisma } from '@neup/core/database/prisma';
import { ListingCategorySchema, ListingPurposeSchema, ListingUsageTypeSchema } from '@/types/listing';
import { mapPurposeToEnum, mapTypeToEnum } from '@/inapp/database/adapters';
import { parseListingSlugId } from '@/services/listings/slug';
import slugify from 'slugify';

type ListingBasics = {
  slug: string;
  purpose: string;
  category: string;
  types: string[];
};

type ListingBasicsResult = { success: true; result: ListingBasics } | {
  success: false;
  error: { code: string; description: string };
};

// Resolve a listing only when both parts of its public slug identity match.
async function findListingBySlug(slug: string) {
  const parsedSlug = parseListingSlugId(slug);
  if (!parsedSlug) return null;
  const listing = await prisma.listing.findFirst({
    where: { id: parsedSlug.id, slug: parsedSlug.slug },
    select: { id: true, slug: true, purpose: true, type: true, details: true },
  });
  if (listing || parsedSlug.slug !== '') return listing;
  return prisma.listing.findFirst({
    where: { id: parsedSlug.id, slug: null },
    select: { id: true, slug: true, purpose: true, type: true, details: true },
  });
}

// Keep the public slug synchronized when the category changes the listing title.
function getCategorySlug(category: string): string {
  return slugify(category, { lower: true, strict: true, trim: true });
}

// Read the persisted nature selections from listing details.
function readListingTypes(details: unknown): string[] {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return [];
  const types = (details as Record<string, unknown>).types;
  return Array.isArray(types) ? types.filter((value): value is string => typeof value === 'string') : [];
}

// Define the listing purpose once; purpose is intentionally immutable afterward.
export async function definePurpose(slug: string, purpose: string): Promise<ListingBasicsResult> {
  const parsedPurpose = ListingPurposeSchema.safeParse(purpose);
  if (!parsedPurpose.success) return { success: false, error: { code: 'invalid_purpose', description: 'Choose a valid listing purpose.' } };
  const listing = await findListingBySlug(slug);
  if (!listing) return { success: false, error: { code: 'listing_not_found', description: 'Listing was not found.' } };
  if (listing.purpose !== null) return { success: false, error: { code: 'purpose_already_defined', description: 'Listing purpose cannot be changed once defined.' } };
  const updated = await prisma.listing.update({
    where: { id: listing.id },
    data: { purpose: mapPurposeToEnum(parsedPurpose.data) },
    select: { id: true, slug: true, purpose: true, type: true, details: true },
  });
  return { success: true, result: toListingBasics(updated) };
}

// Update the property category while preserving the immutable purpose.
export async function updateCategory(slug: string, category: string): Promise<ListingBasicsResult> {
  const parsedCategory = ListingCategorySchema.safeParse(category);
  if (!parsedCategory.success) return { success: false, error: { code: 'invalid_category', description: 'Choose a valid property category.' } };
  const listing = await findListingBySlug(slug);
  if (!listing) return { success: false, error: { code: 'listing_not_found', description: 'Listing was not found.' } };
  const updated = await prisma.listing.update({
    where: { id: listing.id },
    data: { type: mapTypeToEnum(parsedCategory.data), slug: getCategorySlug(parsedCategory.data) },
    select: { id: true, slug: true, purpose: true, type: true, details: true },
  });
  return { success: true, result: toListingBasics(updated) };
}

// Replace a listing's property nature selections in its structured details.
export async function updateNature(slug: string, types: string[]): Promise<ListingBasicsResult> {
  const parsedTypes = ListingUsageTypeSchema.array().min(1).safeParse(types);
  if (!parsedTypes.success) return { success: false, error: { code: 'invalid_nature', description: 'Choose at least one valid property nature.' } };
  const listing = await findListingBySlug(slug);
  if (!listing) return { success: false, error: { code: 'listing_not_found', description: 'Listing was not found.' } };
  const details = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details)
    ? listing.details as Record<string, unknown>
    : {};
  const updated = await prisma.listing.update({
    where: { id: listing.id },
    data: { details: { ...details, types: parsedTypes.data } },
    select: { id: true, slug: true, purpose: true, type: true, details: true },
  });
  return { success: true, result: toListingBasics(updated) };
}

// Format listing basics without exposing its database ID.
function toListingBasics(listing: { slug: string | null; purpose: string | null; type: string | null; details: unknown }): ListingBasics {
  return {
    slug: listing.slug ?? '',
    purpose: listing.purpose ?? '',
    category: listing.type ?? '',
    types: readListingTypes(listing.details),
  };
}

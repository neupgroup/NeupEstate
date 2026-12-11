import { getPaginatedListings } from '@/services/listings/list';
import type { Listing, ListingFilters } from '@/types';

type LeadPropertyRequirements = {
  minBudget?: number;
  maxBudget?: number;
  location?: string;
  propertyType?: string[];
  purpose?: string;
  minBedrooms?: number;
  minBathrooms?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

function normalizeRequirements(value: unknown): LeadPropertyRequirements | null {
  if (!isRecord(value)) return null;

  const propertyType = Array.isArray(value.propertyType)
    ? value.propertyType.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : typeof value.propertyType === 'string' && value.propertyType.trim()
      ? [value.propertyType]
      : [];
  const requirements: LeadPropertyRequirements = {
    minBudget: toFiniteNumber(value.minBudget),
    maxBudget: toFiniteNumber(value.maxBudget),
    location: typeof value.location === 'string' ? value.location.trim() : undefined,
    propertyType,
    purpose: typeof value.purpose === 'string' ? value.purpose.trim() : undefined,
    minBedrooms: toFiniteNumber(value.minBedrooms),
    minBathrooms: toFiniteNumber(value.minBathrooms),
  };

  const hasCriteria = requirements.minBudget !== undefined
    || requirements.maxBudget !== undefined
    || Boolean(requirements.location)
    || Boolean(requirements.propertyType?.length)
    || Boolean(requirements.purpose)
    || requirements.minBedrooms !== undefined
    || requirements.minBathrooms !== undefined;

  return hasCriteria ? requirements : null;
}

function buildListingFilters(requirements: LeadPropertyRequirements): ListingFilters {
  const filters: ListingFilters = {};
  if (requirements.minBudget !== undefined) filters.minPrice = requirements.minBudget;
  if (requirements.maxBudget !== undefined) filters.maxPrice = requirements.maxBudget;
  if (requirements.location) filters.location = requirements.location;
  if (requirements.propertyType?.length) {
    filters.category = requirements.propertyType as NonNullable<ListingFilters['category']>;
  }
  if (requirements.purpose) filters.purpose = [requirements.purpose] as NonNullable<ListingFilters['purpose']>;
  if (requirements.minBedrooms !== undefined) filters.minBedrooms = requirements.minBedrooms;
  if (requirements.minBathrooms !== undefined) filters.minBathrooms = requirements.minBathrooms;
  return filters;
}

// Find active approved listings that match property-related criteria on a shared lead.
export async function getRecommendedLeadProperties(value: unknown): Promise<Listing[] | null> {
  const requirements = normalizeRequirements(value);
  if (!requirements) return null;

  const { listings } = await getPaginatedListings({
    filters: buildListingFilters(requirements),
    limit: 4,
    orderBy: 'newestFirst',
  });
  return listings;
}

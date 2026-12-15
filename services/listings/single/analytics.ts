import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';

export type ListingAnalyticsInterval = { from?: string; to?: string };
export type ListingAnalyticsMetrics = { views: number; inquiries: number; visitRequests: number; saves: number; shares: number };
export type ListingAnalyticsResult = {
  listing: { slug: string; title: string };
  interval: { from: string; to: string };
  metrics: ListingAnalyticsMetrics;
};

export class ListingAnalyticsError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
    this.name = 'ListingAnalyticsError';
  }
}

// Parse a date-only value and reject invalid calendar dates.
function parseIntervalDate(value: string | undefined, parameter: 'from' | 'to'): Date | null {
  if (value === undefined || value.trim() === '') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) throw new ListingAnalyticsError(`'${parameter}' must use YYYY-MM-DD format.`, 400, 'invalid_date');
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.toISOString().slice(0, 10) !== value.trim()) {
    throw new ListingAnalyticsError(`'${parameter}' must be a valid calendar date.`, 400, 'invalid_date');
  }
  return date;
}

// Resolve optional date bounds to inclusive UTC calendar days.
function resolveInterval(interval: ListingAnalyticsInterval, today = new Date()) {
  const fromDate = parseIntervalDate(interval.from, 'from');
  const toDate = parseIntervalDate(interval.to, 'to');
  const todayStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const from = fromDate ?? new Date(0);
  const inclusiveTo = toDate ?? todayStart;
  if (from > inclusiveTo) throw new ListingAnalyticsError("'from' must be on or before 'to'.", 400, 'invalid_interval');
  const toExclusive = new Date(inclusiveTo);
  toExclusive.setUTCDate(toExclusive.getUTCDate() + 1);
  return { from, toExclusive, fromLabel: from.toISOString().slice(0, 10), toLabel: inclusiveTo.toISOString().slice(0, 10) };
}

// Read engagement metrics for a listing and an inclusive date interval.
export async function getListingAnalytics(
  slug: string,
  accountId: string,
  interval: ListingAnalyticsInterval = {},
): Promise<ListingAnalyticsResult> {
  const parsedSlug = parseListingSlugId(slug);
  if (!parsedSlug) throw new ListingAnalyticsError('A canonical slug--id listing identifier is required.', 400, 'invalid_listing_slug');
  const listing = await prisma.listing.findFirst({
    where: { id: parsedSlug.id, slug: parsedSlug.slug, changes: { none: { isDeleted: true } } },
    select: {
      id: true,
      title: true,
      representatives: { where: { representativeId: accountId, role: 'listingOwner' }, select: { id: true } },
      owners: { where: { ownerClient: { belongsTo: accountId } }, select: { id: true } },
    },
  });
  if (!listing) throw new ListingAnalyticsError('Listing not found.', 404, 'listing_not_found');
  if (!listing.representatives.length && !listing.owners.length) {
    throw new ListingAnalyticsError('You do not have permission to view these analytics.', 403, 'forbidden');
  }

  const range = resolveInterval(interval);
  const [views, saves, inquiries, visitRequests, shares] = await Promise.all([
    prisma.listingsView.count({ where: { propertyId: listing.id, viewedAt: { gte: range.from, lt: range.toExclusive } } }),
    prisma.listingsSaved.count({ where: { propertyId: listing.id, savedAt: { gte: range.from, lt: range.toExclusive } } }),
    prisma.inquiry.count({ where: { type: 'property', propertyId: listing.id, createdAt: { gte: range.from, lt: range.toExclusive } } }),
    prisma.inquiry.count({ where: { type: 'visit_request', propertyId: listing.id, createdAt: { gte: range.from, lt: range.toExclusive } } }),
    prisma.activity.count({ where: { title: 'property.share', details: { path: ['propertyId'], equals: listing.id }, activityOn: { gte: range.from, lt: range.toExclusive } } }),
  ]);

  return {
    listing: { slug, title: listing.title ?? 'Listing' },
    interval: { from: range.fromLabel, to: range.toLabel },
    metrics: { views, inquiries, visitRequests, saves, shares },
  };
}

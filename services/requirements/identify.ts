'use server';

import { prisma } from '@neup/core/database/prisma';

const ACTIVITY_POINTS = { view: 15, save: 15, contact: 30, inquiry: 40 } as const;
const MAX_SIGNAL_LISTINGS = 250;

type ListingSignal = {
  id: string;
  type: string | null;
  purpose: string | null;
  priceListed: unknown;
  details: unknown;
  subType: unknown;
  metaTags: string[];
  location: string | null;
  landDetail: { area: unknown; usage: string | null; zoning: string | null } | null;
  houseDetail: { area: unknown } | null;
  apartmentDetail: { superArea: unknown; builtUpArea: unknown } | null;
  commercialDetail: { usableArea: unknown; buildingType: string } | null;
};

type WeightedSignal = { listing: ListingSignal; points: number };

// Rebuild one account's identified requirement from saved, viewed, and contacted listings.
export async function identifyAccountRequirement(accountId: string): Promise<string | null> {
  if (!accountId) return null;

  const [saved, inquiries, views, activities] = await Promise.all([
    prisma.listingsSaved.findMany({ where: { accountId }, select: { propertyId: true } }),
    prisma.inquiry.findMany({ where: { ownedBy: accountId, propertyId: { not: null } }, select: { propertyId: true } }),
    prisma.listingsView.findMany({ where: { accountId }, select: { propertyId: true, timeViewed: true } }),
    prisma.activity.findMany({ where: { accountId }, select: { title: true, details: true } }),
  ]);

  const pointsByListing = new Map<string, number>();
  for (const row of saved) addPoints(pointsByListing, row.propertyId, ACTIVITY_POINTS.save);
  for (const row of inquiries) if (row.propertyId) addPoints(pointsByListing, row.propertyId, ACTIVITY_POINTS.inquiry);
  for (const row of views) {
    const durationPoints = row.timeViewed > 0 ? ACTIVITY_POINTS.view : 0;
    addPoints(pointsByListing, row.propertyId, durationPoints);
  }
  for (const activity of activities) {
    const detail = activity.details && typeof activity.details === 'object' ? activity.details as Record<string, unknown> : {};
    const propertyId = typeof detail.propertyId === 'string' ? detail.propertyId : null;
    if (!propertyId) continue;
    const eventName = activity.title.toLowerCase();
    if (/(call|message|contact|click)/.test(eventName)) addPoints(pointsByListing, propertyId, ACTIVITY_POINTS.contact);
    else if (/(inquiry|visit_request)/.test(eventName)) addPoints(pointsByListing, propertyId, ACTIVITY_POINTS.inquiry);
  }

  const ids = [...pointsByListing.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_SIGNAL_LISTINGS).map(([id]) => id);
  if (!ids.length) {
    await prisma.accountRequirement.deleteMany({ where: { accountId, type: 'identified' } });
    return null;
  }

  const listings = await prisma.listing.findMany({
    where: { id: { in: ids }, status: { notIn: ['deleted', 'inactive', 'rejected'] } },
    select: {
      id: true, type: true, purpose: true, priceListed: true, details: true, subType: true, metaTags: true, location: true,
      landDetail: { select: { area: true, usage: true, zoning: true } },
      houseDetail: { select: { area: true } },
      apartmentDetail: { select: { superArea: true, builtUpArea: true } },
      commercialDetail: { select: { usableArea: true, buildingType: true } },
    },
  }) as ListingSignal[];
  const signalById = new Map(listings.map((listing) => [listing.id, { listing, points: pointsByListing.get(listing.id) ?? 0 }]));
  const signals = ids.map((id) => signalById.get(id)).filter((value): value is WeightedSignal => Boolean(value));
  if (!signals.length) return null;

  const totalPoints = signals.reduce((total, signal) => total + signal.points, 0);
  const average = (selectValue: (listing: ListingSignal) => number | null) => {
    const values = signals.map(({ listing, points }) => ({ value: selectValue(listing), points })).filter((item): item is { value: number; points: number } => item.value !== null && item.value > 0);
    const weight = values.reduce((sum, item) => sum + item.points, 0);
    return weight ? values.reduce((sum, item) => sum + item.value * item.points, 0) / weight : null;
  };
  const topValue = (values: Map<string, number>) => [...values.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const propertyType = topValue(sumBy(signals, (listing) => listing.type));
  const purpose = topValue(sumBy(signals, (listing) => listing.purpose));
  const location = topValue(sumBy(signals, (listing) => listing.location));
  const natureTotals = new Map<string, number>();
  for (const { listing, points } of signals) for (const value of listingNature(listing)) natureTotals.set(value, (natureTotals.get(value) ?? 0) + points);
  const nature = [...natureTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([value]) => value);
  const budget = average((listing) => finiteNumber(listing.priceListed));
  const area = average(listingArea);
  const budgetWindow = budget === null ? null : budget * 0.2;
  const areaWindow = area === null ? null : area * 0.2;

  const requirementData = {
    minBudget: budget !== null && budgetWindow !== null ? Math.max(0, Math.floor(budget - budgetWindow)) : null,
    maxBudget: budget !== null && budgetWindow !== null ? Math.ceil(budget + budgetWindow) : null,
    minArea: area !== null && areaWindow !== null ? Math.max(0, area - areaWindow) : null,
    maxArea: area !== null && areaWindow !== null ? area + areaWindow : null,
    propertyType: propertyType ? [propertyType] : [],
    purpose,
    location,
    nature,
    requestStatus: 'identified',
    requestRemarks: `Generated from ${signals.length} listing signals (${totalPoints} points).`,
  };

  const current = await prisma.accountRequirement.findFirst({ where: { accountId, type: 'identified' }, select: { requirementId: true } });
  if (current) {
    await prisma.requirement.update({ where: { id: current.requirementId }, data: requirementData });
    return current.requirementId;
  }

  const requirement = await prisma.requirement.create({ data: requirementData, select: { id: true } });
  await prisma.accountRequirement.create({ data: { accountId, requirementId: requirement.id, type: 'identified' } });
  return requirement.id;
}

// Add points to the history score for a listing.
function addPoints(scores: Map<string, number>, listingId: string, points: number): void {
  if (points > 0) scores.set(listingId, (scores.get(listingId) ?? 0) + points);
}

// Sum signal points by a listing attribute.
function sumBy(signals: WeightedSignal[], getValue: (listing: ListingSignal) => string | null): Map<string, number> {
  const totals = new Map<string, number>();
  for (const { listing, points } of signals) {
    const value = getValue(listing);
    if (value) totals.set(value, (totals.get(value) ?? 0) + points);
  }
  return totals;
}

// Read a listing's usable area from its type-specific detail row.
function listingArea(listing: ListingSignal): number | null {
  return finiteNumber(listing.landDetail?.area ?? listing.houseDetail?.area ?? listing.apartmentDetail?.builtUpArea ?? listing.apartmentDetail?.superArea ?? listing.commercialDetail?.usableArea);
}

// Collect the listing's nature labels from its subtype and type-specific details.
function listingNature(listing: ListingSignal): string[] {
  const values = [listing.landDetail?.usage, listing.landDetail?.zoning, listing.commercialDetail?.buildingType, ...listing.metaTags];
  const subtype = listing.subType;
  if (typeof subtype === 'string') values.push(subtype);
  else if (Array.isArray(subtype)) values.push(...subtype.filter((item): item is string => typeof item === 'string'));
  else if (subtype && typeof subtype === 'object') values.push(...Object.values(subtype).filter((item): item is string => typeof item === 'string'));
  return values.filter((value): value is string => Boolean(value)).map((value) => value.trim()).filter(Boolean);
}

// Convert Prisma numeric values and JSON values into finite numbers.
function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object' && 'toString' in value) {
    const converted = Number(String(value));
    return Number.isFinite(converted) ? converted : null;
  }
  return null;
}

import { prisma } from '@neup/core/database/prisma';
import type { Prisma } from '@/prisma/client';
import { CurrencySchema, PricingBasisSchema } from '@/types/listing';
import type { CanvasContext } from './_shared';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

// Read a nested pricing object when present, otherwise use the supplied fields.
function getPricingInput(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Object.assign(new Error('Pricing data must be an object.'), {
      code: 'invalid_data',
      status: 400,
    });
  }

  const outer = input as Record<string, unknown>;
  const pricing = outer.pricing;
  if (pricing && typeof pricing === 'object' && !Array.isArray(pricing)) {
    return pricing as Record<string, unknown>;
  }

  return outer;
}

// Validate each optional pricing field while retaining supported partial updates.
function validatePricing(data: Record<string, unknown>) {
  const listed = data.listed ?? data.price;

  if (listed !== undefined && (typeof listed !== 'number' || !Number.isFinite(listed) || listed < 0)) {
    throw Object.assign(new Error('Listing price must be a non-negative number.'), {
      code: 'invalid_price',
      status: 400,
    });
  }

  if (data.priceCurrency !== undefined && !CurrencySchema.safeParse(data.priceCurrency).success) {
    throw Object.assign(new Error('Currency must be NPR, USD, or INR.'), {
      code: 'invalid_currency',
      status: 400,
    });
  }

  if (data.basis !== undefined && !PricingBasisSchema.safeParse(data.basis).success) {
    throw Object.assign(new Error('Provide a supported listing price basis.'), {
      code: 'invalid_price_basis',
      status: 400,
    });
  }

  return { listed };
}

// Read current details to preserve fields outside the pricing section.
async function getListingDetails(listingId: string) {
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: { details: true },
  });

  if (listing?.details && typeof listing.details === 'object' && !Array.isArray(listing.details)) {
    return listing.details as Record<string, unknown>;
  }

  return {};
}

// Read pricing details and their canonical listing-column values.
export async function getPricing(context: CanvasContext) {
  const listing = await prisma.listing.findUnique({
    where: { id: context.listingId },
    select: { details: true, priceListed: true, priceBasis: true, priceCurrency: true, priceNegotiable: true },
  });
  if (!listing) {
    throw Object.assign(new Error('Listing was not found.'), { code: 'listing_not_found', status: 404 });
  }

  const details = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details)
    ? listing.details as Record<string, unknown>
    : {};
  const savedPricing = details.pricing && typeof details.pricing === 'object' && !Array.isArray(details.pricing)
    ? details.pricing as Record<string, unknown>
    : {};

  return {
    listingId: context.listingId,
    pricing: {
      ...savedPricing,
      listed: listing.priceListed == null ? savedPricing.listed ?? null : Number(listing.priceListed),
      basis: listing.priceBasis ?? savedPricing.basis ?? null,
      priceCurrency: listing.priceCurrency ?? savedPricing.priceCurrency ?? null,
      negotiable: listing.priceNegotiable == null ? savedPricing.negotiable ?? null : Number(listing.priceNegotiable),
    },
  };
}

// Validate and save price, currency, and price basis fields.
export async function savePricing(context: CanvasContext, input: unknown) {
  const data = getPricingInput(input);
  const { listed } = validatePricing(data);
  const details = await getListingDetails(context.listingId);

  await prisma.listing.update({
    where: { id: context.listingId },
    data: {
      ...(typeof listed === 'number' ? { priceListed: listed } : {}),
      ...(typeof data.priceCurrency === 'string' ? { priceCurrency: data.priceCurrency } : {}),
      ...(typeof data.basis === 'string' ? { priceBasis: data.basis as never } : {}),
      details: { ...details, pricing: data } as never,
    },
  });

  return {
    listingId: context.listingId,
    pricing: data,
  };
}

// Validate and store requested pricing values on the caller's pending change log.
export async function requestPricingUpdate(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const pricing = getPricingInput(input);
  validatePricing(pricing);
  const change = await prisma.listingChange.findFirst({
    where: {
      propertyId: context.listingId,
      accountId: context.accountId,
      isApproved: null,
      status: { in: ['creation_draft', 'creation_pending', 'creating'] },
    },
    orderBy: { modifiedOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending listing creation change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const previousPricing = data.pricing && typeof data.pricing === 'object' && !Array.isArray(data.pricing)
    ? data.pricing as Record<string, unknown>
    : {};
  const nextPricing = { ...previousPricing, ...pricing };
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, pricing: nextPricing, pricingApproved: false } as Prisma.InputJsonValue,
      modifiedOn: new Date(),
    },
  });

  return { listingId: context.listingId, changeId: change.id, pricing: nextPricing };
}

// Approve and apply the pricing values stored on a pending change log.
export async function approvePricingUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, accountId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending pricing change was not found.'), { code: 'change_not_found', status: 404 });
  }
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!data.pricing || typeof data.pricing !== 'object' || Array.isArray(data.pricing)) {
    throw Object.assign(new Error('The change log does not contain a pricing update.'), {
      code: 'pricing_update_not_found',
      status: 400,
    });
  }
  const pricing = data.pricing as Record<string, unknown>;
  const context = { listingId: change.propertyId, accountId: change.accountId ?? reviewerId };
  await savePricing(context, pricing);
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, pricingApproved: true, pricingRejected: false } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, pricing, approved: true };
}

// Reject the pricing portion of a pending change without applying it.
export async function rejectPricingUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending pricing change was not found.'), { code: 'change_not_found', status: 404 });
  }
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!data.pricing || typeof data.pricing !== 'object' || Array.isArray(data.pricing)) {
    throw Object.assign(new Error('The change log does not contain a pricing update.'), {
      code: 'pricing_update_not_found',
      status: 400,
    });
  }

  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, pricingApproved: false, pricingRejected: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, rejected: true };
}

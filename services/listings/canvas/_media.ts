import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';
import type { Prisma } from '@/prisma/client';
import type { CanvasContext } from './_shared';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

export type ListingMedia = {
  type: string;
  url: string;
  alt: string;
  meta?: unknown;
};

export type ListingMediaResult =
  | { success: true; result: { media: ListingMedia[] } }
  | { success: false; error: { code: string; description: string } };

type ListingMediaInput = {
  type: string;
  meta: unknown;
  url: string;
  alt: string;
};

// Find a listing by its canonical public slug and load its stored media.
async function findListingMedia(slug: string) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return null;

  return prisma.listing.findFirst({
    where: { id: parsed.id, slug: parsed.slug },
    select: { id: true, media: true },
  });
}

// Create a consistent input error for invalid canvas section data.
function invalidMediaInput(code: string, message: string) {
  return Object.assign(new Error(message), { code, status: 400 });
}

// Select media entries from the supported canvas payload shapes.
function getMediaItems(input: unknown): unknown[] {
  if (typeof input === 'string') {
    return input.split(',').map((url) => url.trim()).filter(Boolean);
  }

  if (!input || typeof input !== 'object') {
    throw invalidMediaInput('invalid_data', 'Media data must be an object or array.');
  }

  if (Array.isArray(input)) return input;

  const outer = input as Record<string, unknown>;
  if (Array.isArray(outer.media)) return outer.media;
  if (Array.isArray(outer.images)) return outer.images;

  throw invalidMediaInput('invalid_media', 'Provide media as an array.');
}

// Check the media URL format and its approved storage host.
function getApprovedMediaUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalidMediaInput('invalid_media_url', 'Every media URL must be a valid approved HTTPS URL.');
  }

  const host = url.hostname.toLowerCase();
  const approvedHost = host === 'lalpurjanepal.com.np' ||
    host === 'neupgroup.com' ||
    host.endsWith('.neupgroup.com');

  if (url.protocol !== 'https:' || !approvedHost) {
    throw invalidMediaInput('invalid_media_url', 'Every media URL must use an approved media host.');
  }

  return url.toString();
}

// Validate one media entry and normalize its optional descriptive fields.
function normalizeMediaItem(value: unknown): ListingMediaInput {
  if (typeof value === 'string') {
    return {
      type: 'image',
      meta: {},
      url: getApprovedMediaUrl(value.trim()),
      alt: '',
    };
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw invalidMediaInput('invalid_media', 'Each media item must be an object.');
  }

  const item = value as Record<string, unknown>;
  const urlValue = typeof item.resource === 'string'
    ? item.resource.trim()
    : typeof item.url === 'string'
      ? item.url.trim()
      : '';

  return {
    type: typeof item.type === 'string' ? item.type : 'image',
    meta: item.meta ?? {},
    url: getApprovedMediaUrl(urlValue),
    alt: typeof item.alt === 'string' ? item.alt : '',
  };
}

// Validate media values before storing them for a listing.
function normalizeMediaItems(input: unknown): ListingMediaInput[] {
  return getMediaItems(input).map(normalizeMediaItem);
}

// Normalize legacy media strings and objects to the public listing media shape.
function normalizeStoredMedia(value: unknown): ListingMedia[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item): ListingMedia[] => {
    if (typeof item === 'string' && item.trim()) {
      return [{ type: 'image', url: item.trim(), alt: '' }];
    }

    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];

    const record = item as Record<string, unknown>;
    if (typeof record.url !== 'string' || !record.url.trim()) return [];

    return [{
      type: typeof record.type === 'string' && record.type.trim() ? record.type.trim() : 'image',
      url: record.url.trim(),
      alt: typeof record.alt === 'string' ? record.alt : '',
      ...(record.meta !== undefined ? { meta: record.meta } : {}),
    }];
  });
}

// List stored media in display order by the listing's canonical public slug.
export async function listMedia(slug: string): Promise<ListingMediaResult> {
  const listing = await findListingMedia(slug);
  if (!listing) {
    return { success: false, error: { code: 'listing_not_found', description: 'Listing was not found.' } };
  }

  return { success: true, result: { media: normalizeStoredMedia(listing.media) } };
}

// Read the first media item as the cover image when one is available.
export async function getCoverImage(slug: string) {
  const result = await listMedia(slug);
  if (!result.success) return result;

  return {
    success: true as const,
    result: { coverImage: result.result.media[0] ?? null },
  };
}

// Return the cover media entry using the media-section terminology.
export async function getCoverMedia(slug: string) {
  return getCoverImage(slug);
}

// Apply only the media additions and removals needed to reach the requested list.
export async function updateMedia(listingId: string, input: unknown): Promise<ListingMedia[]> {
  const desiredMedia = normalizeMediaItems(input);
  const listing = await prisma.listing.findUnique({ where: { id: listingId }, select: { media: true } });
  if (!listing) throw Object.assign(new Error('Listing was not found.'), { code: 'listing_not_found', status: 404 });

  const currentMedia = normalizeStoredMedia(listing.media);
  const desiredUrls = new Set(desiredMedia.map((item) => item.url));
  const currentUrls = new Set(currentMedia.map((item) => item.url));
  const additions = desiredMedia.filter((item) => !currentUrls.has(item.url));
  const removals = currentMedia.filter((item) => !desiredUrls.has(item.url));
  const updatedMedia = [
    ...currentMedia.filter((item) => !removals.some((removed) => removed.url === item.url)),
    ...additions,
  ];

  await prisma.listing.update({
    where: { id: listingId },
    data: { media: updatedMedia as unknown as Prisma.InputJsonValue },
  });
  return updatedMedia;
}

// Store the proposed media list on the caller's listing creation change log.
export async function requestMediaUpdate(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const media = normalizeMediaItems(input);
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
  if (!change) throw Object.assign(new Error('Pending listing creation change was not found.'), { code: 'change_not_found', status: 404 });

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, images: media, mediaApproved: false } as Prisma.InputJsonValue,
      modifiedOn: new Date(),
    },
  });

  return { listingId: context.listingId, changeId: change.id, media };
}

// Approve the media portion of a pending creation change and apply its URL diff.
export async function approveMediaUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending media change was not found.'), { code: 'change_not_found', status: 404 });

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!Array.isArray(data.images)) {
    throw Object.assign(new Error('The change log does not contain a media update.'), { code: 'media_update_not_found', status: 400 });
  }

  const media = await updateMedia(change.propertyId, data.images);
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, images: media, mediaApproved: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, media };
}

// Reject the media portion of a pending creation change without changing saved media.
export async function rejectMediaUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending media change was not found.'), { code: 'change_not_found', status: 404 });

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!Array.isArray(data.images)) {
    throw Object.assign(new Error('The change log does not contain a media update.'), { code: 'media_update_not_found', status: 400 });
  }

  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, mediaApproved: false, mediaRejected: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, rejected: true };
}

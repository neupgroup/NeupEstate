import { prisma } from '@neup/core/database/prisma';
import { getCanvasListing, saveCanvasPayload, saveCanvasSection } from '@/services/listings/canvas';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

const nonCanvasSections = ['documents', 'listing-copy'] as const;

// Save staged non-canvas fields inside the pending listing creation snapshot.
async function saveCreationDraftSection(listingId: string, accountId: string, section: typeof nonCanvasSections[number], value: Record<string, unknown>) {
  const change = await prisma.listingChange.findFirst({
    where: { propertyId: listingId, accountId, requestType: 'creation', status: 'creating' },
    orderBy: { createdOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending listing creation change was not found.'), { code: 'change_not_found', status: 404 });
  const existing = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const next = section === 'listing-copy'
    ? { ...existing, ...value }
    : { ...existing, documents: value.documents ?? value };
  await prisma.listingChange.update({ where: { id: change.id }, data: { data: next as never } });
  return { slug: listingId, section };
}

// Authorize a staged listing and split a complete payload across its owning section services.
export async function saveStagedListingPayload(input: { slug: string; accountId: string; data: unknown }) {
  const listing = await getCanvasListing({ slug: input.slug, accountId: input.accountId });
  const context = { listingId: listing.id, accountId: listing.accountId };
  const payload = input.data && typeof input.data === 'object' && !Array.isArray(input.data)
    ? input.data as Record<string, unknown>
    : {};
  const result: Record<string, unknown> = {};
  for (const [section, permission] of [
    ['owner', PERMISSIONS.estate.listings.editOwner],
    ['representative', PERMISSIONS.estate.listings.editRepresentatives],
  ] as const) {
    if (payload[section] === undefined) continue;
    await requirePermission(permission);
  }
  result.canvas = await saveCanvasPayload(context, input.data);
  if (input.data && typeof input.data === 'object' && !Array.isArray(input.data)) {
    const listingCopy = payload.listingCopy ?? payload['listing-copy'];
    if (listingCopy !== undefined) {
      result['listing-copy'] = await saveStagedListingSection({
        slug: input.slug,
        accountId: listing.accountId,
        section: 'listing-copy',
        data: listingCopy,
      });
    }
    if (payload.documents !== undefined) {
      result.documents = await saveStagedListingSection({
        slug: input.slug,
        accountId: listing.accountId,
        section: 'documents',
        data: payload.documents,
      });
    }
  }
  return { slug: input.slug, result };
}

// Authorize a staged listing and delegate each canvas section to its owning service.
export async function saveStagedListingSection(input: { slug: string; accountId: string; section: string; data: unknown }) {
  if (input.section === 'owner') await requirePermission(PERMISSIONS.estate.listings.editOwner);
  if (input.section === 'representative') await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
  const listing = await getCanvasListing({ slug: input.slug, accountId: input.accountId });
  if (nonCanvasSections.includes(input.section as typeof nonCanvasSections[number])) {
    if (!input.data || typeof input.data !== 'object' || Array.isArray(input.data)) {
      throw Object.assign(new Error('Section data must be an object.'), {
        code: 'invalid_data',
        status: 400,
      });
    }

    const data = input.data as Record<string, unknown>;
    if (input.section === 'listing-copy') {
      if (data.title !== undefined && (typeof data.title !== 'string' || data.title.length > 255)) {
        throw Object.assign(new Error('Listing title must be text up to 255 characters.'), {
          code: 'invalid_title',
          status: 400,
        });
      }
      if (data.description !== undefined && typeof data.description !== 'string') {
        throw Object.assign(new Error('Listing description must be text.'), {
          code: 'invalid_description',
          status: 400,
        });
      }

      await saveCreationDraftSection(listing.id, listing.accountId, 'listing-copy', {
        ...(typeof data.title === 'string' ? { title: data.title } : {}),
        ...(typeof data.description === 'string' ? { description: data.description } : {}),
      });
    } else {
      await saveCreationDraftSection(listing.id, listing.accountId, 'documents', data);
    }
  } else {
    await saveCanvasSection({ listingId: listing.id, accountId: listing.accountId }, input.section, input.data);
  }
  return { slug: input.slug, section: input.section };
}

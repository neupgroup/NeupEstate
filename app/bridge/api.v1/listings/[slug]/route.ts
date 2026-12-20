/*
::neup.documentation::bridge-listings-item
::api GET|PATCH|DELETE /bridge/api.v1/listings/[slug]

::public

GET returns the detailed public payload for one approved property. An authenticated listing owner
can also read their own pending or draft property. The `slug` path parameter must be the canonical
`slug--id` identifier. Property area and facing fields are returned under
`specifics.builtUp` as a flat object; `basics.type` identifies the property type.
`location` is returned as the selected active location's `id`, `type`, `title`, and direct parent;
it is omitted when the listing has no active location record.
Documents, representatives, and change logs are omitted from this endpoint response.
Owners are returned as `owner` entries with id, name, contact methods, and primary status;
marketing links are returned in `marketingContent` from the `marketing_content` table.

PATCH accepts `{ mode: 'editSection', section, data }` for both approved listings and pending
creation requests. Approved edits update the account's latest pending request for that listing
and section or create one; pending creation edits update the matching creation request.
PATCH also accepts `{ key, payload }` for staged listing section saves.
Initialized basics are immutable and ignored by full-payload updates. DELETE removes
the property identified by the canonical slug--id value.
GET returns the primary price as one `price` object with `currency`, `basis`,
and `amount`; multi-price basis maps are not part of the listing response.

::public end

::private

The item route supplies the canonical path `slug` to the bridge property view/edit
handlers; clients no longer need `/view` or `/edit` endpoints.

::private end

::end
*/
import { NextRequest } from 'next/server';
import { getListing } from '@/services/listings/single/get';
import { getAuthenticatedAccount } from '@/services/auth/account';
import { requireIdentity } from '@/services/listings/action-helpers';
import { deleteListing, requestListingChange, requestListingSectionChange } from '@/services/listings/review';
import { saveStagedListingPayload, saveStagedListingSection } from '@/services/listings/create';
import { parseListingSlugId } from '@/services/listings/slug';
import { getListingLocationsById } from '@/services/listings/location-response';
import { prisma } from '@neup/core/database/prisma';
import { logger } from '@neup/logica/logger';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ slug: string }> };

// Send listing API failures through the shared Logica logger without changing the API response.
function logListingRouteFailure(error: unknown, operation: string, slug?: string) {
  try {
    void logger.error({ error, application: 'nextjs', area: 'listing-api', operation, ...(slug ? { listingSlug: slug } : {}) })
      .catch((loggingError) => console.error('[Listings API] Failed to send error log.', loggingError));
  } catch (loggingError) {
    console.error('[Listings API] Failed to initialize error logging.', loggingError);
  }
}

// Resolve an ID-only edit reference to the canonical slug--id value used internally.
async function resolveListingReference(reference: string): Promise<string> {
  if (parseListingSlugId(reference) || !/^[0-9a-f-]{36}$/i.test(reference)) return reference;
  const listing = await prisma.listing.findUnique({ where: { id: reference }, select: { id: true, slug: true } });
  return listing ? `${listing.slug || listing.id}--${listing.id}` : reference;
}

// Split the include expression into its top-level selections.
function splitInclude(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character === '(') depth += 1;
    else if (character === ')') {
      depth -= 1;
      if (depth < 0) throw new Error('Malformed include expression.');
    } else if (character === ',' && depth === 0) {
      const part = value.slice(start, index).trim();
      if (!part) throw new Error('Malformed include expression.');
      parts.push(part);
      start = index + 1;
    }
  }
  if (depth !== 0) throw new Error('Malformed include expression.');
  const tail = value.slice(start).trim();
  if (!tail) throw new Error('Malformed include expression.');
  parts.push(tail);
  return parts;
}

// Validate property include selections and derive the requested fields.
function parseListingIncludes(value?: string | null): string[] | undefined {
  if (!value) return undefined;
  const propertyFields: string[] = [];
  for (const selection of splitInclude(value)) {
    if (selection.startsWith('representatives.')) {
      throw new Error('Representatives are not returned by this endpoint.');
    }
    if (/^(agent|agents|listingAgent|supportingAgents|agency)(?:\.|\(|$)/.test(selection)) {
      throw new Error(`Include '${selection.split(/[.(]/, 1)[0]}' is not supported by this endpoint.`);
    }
    const match = /^([A-Za-z][A-Za-z0-9_.]*)(?:\((.*)\))?$/.exec(selection);
    if (!match) throw new Error(`Invalid include selection: ${selection}`);
    const [, field, nested] = match;
    if (nested !== undefined) throw new Error(`Nested includes are not supported for ${field}.`);
    propertyFields.push(field);
  }
  return propertyFields.length ? propertyFields : undefined;
}

// Return area and facing values in one builtUp object for the listing's property type.
function buildPropertySpecifics(property: Record<string, any>) {
  const category = String(property.category ?? '').toLowerCase();
  const type = category === 'land' ? 'land'
    : ['apartment', 'penthouse', 'flat'].includes(category) ? 'apartment'
      : ['commercial', 'commercial space', 'shop space', 'space'].includes(category) ? 'space'
        : 'house';
  const area = property.area ?? null;
  const facing = property.facing ?? null;
  const landDetails = property.landDetails && typeof property.landDetails === 'object' ? property.landDetails : {};
  const builtUp = type === 'land'
    ? {
        landArea: landDetails.area ?? area,
        landFacing: landDetails.facing ?? facing,
      }
    : {
        propertyArea: area,
        propertyFacing: facing,
        ...(type === 'house' ? {
          landArea: landDetails.area ?? null,
          landFacing: landDetails.facing ?? null,
        } : {}),
      };
  return {
    ...(typeof property.subType === 'string' ? { subType: property.subType } : {}),
    builtUp,
  };
}

// Return only defined spacing values using the flat dot-key payload convention.
function buildListingSpacings(property: Record<string, any>): Record<string, number> {
  const stored = property.distancing && typeof property.distancing === 'object' && !Array.isArray(property.distancing)
    ? property.distancing as Record<string, unknown>
    : {};
  const spacings: Record<string, number> = {};
  for (const [key, value] of Object.entries(stored)) {
    if (typeof value === 'number' && Number.isFinite(value)) spacings[key] = value;
  }
  const mappedValues: Record<string, unknown> = {
    bedroom: property.bedrooms,
    bathroom: property.bathrooms,
    kitchen: property.kitchens,
    dining: property.diningRooms,
    livingRoom: property.livingRooms,
    'bedroom.attachedBathroom': property.attachedBathrooms,
    poojaRoom: property.poojaRooms,
    studyRoom: property.studyRooms,
    storeRoom: property.storeRooms,
  };
  for (const [key, value] of Object.entries(mappedValues)) {
    if (!(key in spacings) && typeof value === 'number' && Number.isFinite(value)) spacings[key] = value;
  }
  return spacings;
}

// Resolve a property code from supported query and header aliases.
function readListingCode(request: NextRequest): string | undefined {
  const params = request.nextUrl.searchParams;
  const headers = request.headers;
  return params.get('propertyCode')?.trim()
    || params.get('property_code')?.trim()
    || params.get('customId')?.trim()
    || headers.get('propertyCode')?.trim()
    || headers.get('property_code')?.trim()
    || headers.get('customId')?.trim();
}

/* ::neup.documentation::bridge-listings-id-get-handler
::function GET property details by canonical slug--id
::end */
const getHandler = async (req: NextRequest, context: Context) => {
  try {
    const slug = await resolveListingReference((await context.params).slug);
    const parsedSlug = parseListingSlugId(slug);
    const propertyCode = readListingCode(req);
    const includeParam = req.nextUrl.searchParams.get('include') ?? req.nextUrl.searchParams.get('fields');
    let includes: ReturnType<typeof parseListingIncludes>;
    try {
      includes = parseListingIncludes(includeParam);
    } catch (error) {
      return Response.json({ success: false, error: error instanceof Error ? error.message : 'Invalid include expression.' }, { status: 400 });
    }
    const fields = [...new Set([...(includes ?? []), 'category', 'area', 'facing', 'landDetails', 'subType', 'locationId', 'owners', 'marketingContent'])];
    let property = await getListing({ slug: parsedSlug ? slug : undefined, propertyCode, fields });
    if (!property && parsedSlug) {
      try {
        const accountId = await requireIdentity();
        property = await getListing({ slug, fields, accountId });
      } catch {
        // Unpublished listings remain unavailable when the viewer is not an authorized owner.
      }
    }
    if (!property) return Response.json({ success: false, error: 'Property not found.' }, { status: 404 });
    const canonicalSlug = typeof property.slug === 'string' ? property.slug : null;
    if (!canonicalSlug || !parseListingSlugId(canonicalSlug)) return Response.json({ success: false, error: 'A canonical slug--id listing identifier is required.' }, { status: 400 });
    const propertyFields: Record<string, unknown> = { ...property };
    delete propertyFields.id;
    propertyFields.slug = canonicalSlug;
    delete propertyFields.agent;
    delete propertyFields.listingAgent;
    delete propertyFields.listingAgentId;
    delete propertyFields.listingAgentImage;
    delete propertyFields.supportingAgents;
    delete propertyFields.agency;
    const listingOwners = Array.isArray(property.owners) ? property.owners as Array<Record<string, unknown>> : [];
    propertyFields.owner = listingOwners.map((owner) => ({
      id: owner.ownerClientId ?? null,
      name: owner.clientName ?? null,
      contact: [
        ...(typeof owner.clientPhone === 'string' && owner.clientPhone ? [{ type: 'phone', value: owner.clientPhone }] : []),
        ...(typeof owner.clientEmail === 'string' && owner.clientEmail ? [{ type: 'email', value: owner.clientEmail }] : []),
      ],
      isPrimary: Boolean(owner.isPrimaryOwner),
    }));
    delete propertyFields.owners;
    delete propertyFields.documents;
    delete propertyFields.representatives;
    delete propertyFields.changeLog;
    delete propertyFields.area;
    delete propertyFields.facing;
    delete propertyFields.roadAccess;
    delete propertyFields.roadAccessDetails;
    delete propertyFields.landDetails;
    delete propertyFields.subType;
    delete propertyFields.bedrooms;
    delete propertyFields.bathrooms;
    delete propertyFields.kitchens;
    delete propertyFields.diningRooms;
    delete propertyFields.livingRooms;
    delete propertyFields.attachedBathrooms;
    delete propertyFields.poojaRooms;
    delete propertyFields.studyRooms;
    delete propertyFields.storeRooms;
    const locationId = typeof property.locationId === 'string' ? property.locationId : null;
    const locations = await getListingLocationsById([locationId]);
    delete propertyFields.locationId;
    delete propertyFields.location;
    const location = locationId ? locations.get(locationId) : undefined;
    const responseListing = {
      ...propertyFields,
      roadAccess: Array.isArray(property.roadAccessRows)
        ? property.roadAccessRows
        : property.roadAccessDetails ? [property.roadAccessDetails] : [],
      spacings: buildListingSpacings(property),
      ...(location ? { location } : {}),
      specifics: buildPropertySpecifics(property),
    };
    delete (responseListing as Record<string, unknown>).roadAccessRows;
    return Response.json({ success: true, listing: responseListing });
  }
  catch (err) {
    logListingRouteFailure(err, 'get-listing', (await context.params).slug);
    return Response.json({ success: false, error: 'Internal server error.' }, { status: 500 });
  }
};

/* ::neup.documentation::bridge-listings-id-patch-handler
::function PATCH edit property by slug
::end */
const patchHandler = async (req: NextRequest, context: Context) => {
  try {
    const authResult = await getAuthenticatedAccount();
    if (!authResult.success || !authResult.account.aid.trim()) {
      return Response.json({ success: false, error: { code: 'unauthenticated', description: 'A valid signed-in account is required.' } }, { status: 401 });
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return Response.json({ success: false, error: { code: 'invalid_payload', description: 'Request body must be an object.' } }, { status: 400 });
    }
    const slug = await resolveListingReference((await context.params).slug);
    const accountId = authResult.account.aid;
    const record = body as Record<string, unknown>;
    if (record.mode === 'editSection') {
      if (typeof record.section !== 'string' || !record.data || typeof record.data !== 'object' || Array.isArray(record.data)) {
        return Response.json({ success: false, error: { code: 'invalid_payload', description: 'A section name and section data object are required.' } }, { status: 400 });
      }
      const result = await requestListingSectionChange({ slug, accountId, section: record.section, data: record.data as Record<string, unknown> });
      return Response.json({ success: true, requestId: result.requestId });
    }
    if (record.mode === 'submitChanges') {
      const data = record.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return Response.json({ success: false, error: { code: 'invalid_payload', description: 'Change data must be an object.' } }, { status: 400 });
      }
      const result = await requestListingChange({ slug, accountId, data: data as Record<string, unknown> });
      return Response.json({ success: true, requestId: result.requestId });
    }
    const sectionKey = typeof record.key === 'string' ? record.key : typeof record.section === 'string' ? record.section : null;
    const sectionPayload = record.payload ?? record.data;
    const result = sectionKey
      ? await saveStagedListingSection({ slug, section: sectionKey, accountId, data: sectionPayload })
      : await saveStagedListingPayload({ slug, accountId, data: record.listing ?? record.data ?? record });
    return Response.json({ success: true, result });
  }
  catch (error) {
    const failure = error as Error & { code?: string; status?: number };
    logListingRouteFailure(error, 'save-or-submit-listing', (await context.params).slug);
    return Response.json({ success: false, error: { code: failure.code ?? 'listing_update_failed', description: failure.message } }, { status: failure.status ?? 400 });
  }
};

export const GET = getHandler;
export const PATCH = patchHandler;
export const POST = patchHandler;

// Submit a property deletion request for the authenticated account.
const deleteHandler = async (req: NextRequest, context: Context) => {
  try {
    const body = await req.json().catch(() => ({}));
    const actorAccountId = typeof body?.accountId === 'string'
      ? body.accountId.trim()
      : req.nextUrl.searchParams.get('accountId')?.trim() || req.headers.get('accountId')?.trim();
    if (!actorAccountId) return Response.json({ success: false, error: 'Provide accountId in the request body, query, or headers.' }, { status: 400 });
    await deleteListing({ slug: (await context.params).slug }, { actorAccountId });
    return Response.json({ success: true }, { status: 200 });
  } catch (err) {
    logListingRouteFailure(err, 'delete-listing', (await context.params).slug);
    return Response.json({ success: false, error: 'Failed to delete property.' }, { status: 500 });
  }
};

export const DELETE = deleteHandler;

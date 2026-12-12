/*
::neup.documentation::bridge-listings-item
::api GET|PATCH|DELETE /bridge/api.v1/listings/[slug]

::public

GET returns the detailed public payload for one approved property. An authenticated listing owner
can also read their own pending or draft property. The `slug` path parameter must be the canonical
`slug--id` identifier. Property area and facing fields are returned under
`propertySpecifics.builtUp`, grouped as `house`, `apartment`, `land`, and `space`.
Documents, representatives, and change logs are omitted from this endpoint response.

PATCH submits an edit request for the property identified by `slug`. DELETE removes the property identified by the canonical slug--id value. The body
may include `accountId`, posting context fields, and a `property` or `data`
object. Edits are submitted for review and return a `requestId` and status.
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
import { requireIdentity } from '@/services/listings/action-helpers';
import { requestListingChange as updateListing } from '@/services/listings/review';
import { deleteListing } from '@/services/listings/review';
import { parseListingSlugId } from '@/services/listings/slug';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ slug: string }> };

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

// Group area and facing values into the stable property-type-specific API response shape.
function buildPropertySpecifics(property: Record<string, any>) {
  const category = String(property.category ?? '').toLowerCase();
  const type = category === 'land' ? 'land'
    : ['apartment', 'penthouse', 'flat'].includes(category) ? 'apartment'
      : ['commercial', 'commercial space', 'shop space', 'space'].includes(category) ? 'space'
        : 'house';
  const area = property.area ?? null;
  const facing = property.facing ?? null;
  const landDetails = property.landDetails && typeof property.landDetails === 'object' ? property.landDetails : {};
  return {
    ...(typeof property.subType === 'string' ? { subType: property.subType } : {}),
    builtUp: {
      house: {
        propertyArea: type === 'house' ? area : null,
        propertyFacing: type === 'house' ? facing : null,
        landArea: type === 'house' ? landDetails.area ?? null : null,
        landFacing: type === 'house' ? landDetails.facing ?? null : null,
      },
      apartment: {
        propertyArea: type === 'apartment' ? area : null,
        propertyFacing: type === 'apartment' ? facing : null,
      },
      land: {
        landArea: type === 'land' ? landDetails.area ?? area : null,
        landFacing: type === 'land' ? landDetails.facing ?? facing : null,
      },
      space: {
        propertyArea: type === 'space' ? area : null,
        propertyFacing: type === 'space' ? facing : null,
      },
    },
  };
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
    const slug = (await context.params).slug;
    const parsedSlug = parseListingSlugId(slug);
    const propertyCode = readListingCode(req);
    const includeParam = req.nextUrl.searchParams.get('include') ?? req.nextUrl.searchParams.get('fields');
    let includes: ReturnType<typeof parseListingIncludes>;
    try {
      includes = parseListingIncludes(includeParam);
    } catch (error) {
      return Response.json({ success: false, error: error instanceof Error ? error.message : 'Invalid include expression.' }, { status: 400 });
    }
    const fields = [...new Set([...(includes ?? []), 'category', 'area', 'facing', 'landDetails', 'subType'])];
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
    const propertyFields = { ...property };
    delete propertyFields.id;
    propertyFields.slug = canonicalSlug;
    delete propertyFields.agent;
    delete propertyFields.listingAgent;
    delete propertyFields.listingAgentId;
    delete propertyFields.listingAgentImage;
    delete propertyFields.supportingAgents;
    delete propertyFields.agency;
    delete propertyFields.owner;
    delete propertyFields.owners;
    delete propertyFields.documents;
    delete propertyFields.representatives;
    delete propertyFields.changeLog;
    delete propertyFields.details;
    delete propertyFields.area;
    delete propertyFields.facing;
    delete propertyFields.landDetails;
    delete propertyFields.subType;
    const responseListing = {
      ...propertyFields,
      propertySpecifics: buildPropertySpecifics(property),
    };
    return Response.json({ success: true, listing: responseListing });
  }
  catch (err) {
    return Response.json({ success: false, error: 'Internal server error.' }, { status: 500 });
  }
};

/* ::neup.documentation::bridge-listings-id-patch-handler
::function PATCH edit property by slug
::end */
const patchHandler = async (req: NextRequest, context: Context) => {
  try {
    const body = await req.json().catch(() => ({}));
    const slug = (await context.params).slug;
    const accountId = typeof body?.accountId === 'string' ? body.accountId.trim() : req.headers.get('accountId')?.trim();
    const data = body?.listing && typeof body.listing === 'object' ? body.listing : body?.data && typeof body.data === 'object' ? body.data : body;
    if (!accountId) return Response.json({ success: false, error: 'Provide accountId in the request body or headers.' }, { status: 400 });
    const result = await updateListing({ slug, accountId, data });
    return Response.json({ success: true, requestId: result.requestId, status: 'awaiting review' });
  }
  catch (err) {
    return Response.json({ success: false, error: 'Internal server error.' }, { status: 500 });
  }
};

export const GET = getHandler;
export const PATCH = patchHandler;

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
    return Response.json({ success: false, error: 'Failed to delete property.' }, { status: 500 });
  }
};

export const DELETE = deleteHandler;

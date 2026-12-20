/*
::neup.documentation::bridge-requirements-collection
::api GET|POST /bridge/api.v1/requirements
::public

GET lists requirements with limit and offset pagination. `postedBy=me` lists
only the authenticated account's requirements. POST creates a requirement for
the authenticated account; userId in the body is ignored.

POST JSON may include purpose (Sale, Rent, Lease, Exchange), propertyType
(array of supported property categories), minBudget, maxBudget, location,
paymentMethod (Full Cash, Mortgage Support, Exchange), requiredTime, urgency,
and loan. All fields are optional.

::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@neup/core/database/prisma';
import { CreateRequirementSchema } from '@/types/requirements';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

export const dynamic = 'force-dynamic';

/**
 * GET /bridge/api.v1/requirements
 * List requirements. Use `postedBy=me` to list only the authenticated account's
 * requirements. `limit` defaults to 25 (maximum 100); `offset` defaults to 0.
 *
 * Example:
 * GET /bridge/api.v1/requirements?postedBy=me&limit=25&offset=0
 *
 * Response shape:
 * {
 *   "data": [{ "id": "requirement_id", "userId": "account_id", "purpose": "Rent", "propertyType": ["Apartment"], "minBudget": 10000, "maxBudget": 50000, "location": "Kathmandu", "paymentMethod": ["Full Cash"], "requiredTime": "within 3 months", "urgency": "within 3 months", "loan": false, "createdAt": "2026-01-01T00:00:00.000Z", "updatedAt": "2026-01-01T00:00:00.000Z" }],
 *   "pagination": { "limit": 25, "offset": 0, "total": 1, "hasMore": false }
 * }
 *
 * POST /bridge/api.v1/requirements
 * Create a requirement for the authenticated account. `userId` is optional and
 * ignored; the server takes the user ID from authentication. All other fields
 * are optional. `purpose`: Sale | Rent | Lease | Exchange. `propertyType` items:
 * House | Bungalow | Villa | Multiplex | Land | Apartment | Penthouse |
 * Commercial Space | Shop Space | Flat. `paymentMethod` items: Full Cash |
 * Mortgage Support | Exchange. `requiredTime` and `urgency`: within a month |
 * within 3 months | within 6 months | within a year | after a year.
 *
 * Example JSON body:
 * {
 *   "purpose": "Rent",
 *   "propertyType": ["Apartment"],
 *   "minBudget": 10000,
 *   "maxBudget": 50000,
 *   "location": "Kathmandu",
 *   "paymentMethod": ["Full Cash"],
 *   "requiredTime": "within 3 months",
 *   "urgency": "within 3 months",
 *   "loan": false
 * }
 *
 * Success: { "success": true, "data": { "id": "requirement_id", ... } }
 * Validation failure: { "success": false, "error": "Invalid requirement.", "details": { "purpose": ["Invalid option"] } }
 */

// Identify authentication failures so the route can return HTTP 401.
function isUnauthorized(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'UNAUTHENTICATED';
}

// Read validated pagination values from the request URL.
function getPagination(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const rawLimit = Number(params.get('limit') ?? 25);
  const rawOffset = Number(params.get('offset') ?? 0);
  return {
    // Cap requirement pages at 100 records.
    limit: Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 25,
    offset: Number.isSafeInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0,
  };
}

// Return the requested resource collection or item for a GET request.
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const postedBy = params.get('postedBy');
    if (postedBy && postedBy !== 'me') {
      return NextResponse.json({ success: false, error: "postedBy must be 'me'." }, { status: 400 });
    }
    const userId = postedBy === 'me' ? await requireIdentity() : undefined;
    const { limit, offset } = getPagination(request);
    const where = userId ? { accounts: { some: { accountId: userId } } } : {};
    const [requirements, total] = await Promise.all([
      prisma.requirement.findMany({ where, include: { accounts: { select: { accountId: true } } }, orderBy: { createdAt: 'desc' }, skip: offset, take: limit }),
      prisma.requirement.count({ where }),
    ]);
    const data = requirements.map(({ accounts, ...requirement }) => ({ ...requirement, userId: accounts[0]?.accountId ?? '' }));
    return NextResponse.json({ data, pagination: { limit, offset, total, hasMore: offset + data.length < total } });
  } catch (error) {
    const status = isUnauthorized(error) ? 401 : 500;
    return NextResponse.json({ success: false, error: status === 401 ? 'Authentication required.' : 'Internal server error.' }, { status });
  }
}

// Validate and process the resource submitted in a POST request.
export async function POST(request: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.estate.requirement.create);
    const userId = await requireIdentity();
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: 'Request body must be valid JSON.' }, { status: 400 });
    }
    const parsed = CreateRequirementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: 'Invalid requirement.', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }
    const { userId: _ignoredUserId, ...requirementData } = parsed.data;
    const created = await prisma.requirement.create({
      data: { ...requirementData, accounts: { create: { account: { connect: { id: userId } }, type: 'manual' } } },
      include: { accounts: { select: { accountId: true } } },
    });
    const { accounts, ...requirement } = created;
    const data = { ...requirement, userId: accounts[0]?.accountId ?? '' };
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error) {
    const unauthorized = isUnauthorized(error);
    const denied = error instanceof Error && error.message.startsWith('Permission denied:');
    const status = unauthorized ? 401 : denied ? 403 : 500;
    return NextResponse.json({ success: false, error: status === 401 ? 'Authentication required.' : status === 403 ? 'Forbidden.' : 'Internal server error.' }, { status });
  }
}

/*
::neup.documentation::bridge-requirement-item
::api GET|PATCH|DELETE /bridge/api.v1/requirements/[id]
::public

GET returns a requirement by id. PATCH updates it and DELETE removes it. PATCH
and DELETE require authentication and the authenticated account must own the
requirement. Missing requirements return 404; another account's requirements
are not disclosed.

::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@neup/core/database/prisma';
import { CreateRequirementSchema } from '@/types/requirements';
import { requireIdentity } from '@/services/listings/action-helpers';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };

/**
 * GET /bridge/api.v1/requirements/[id]
 * Fetch one requirement by ID. No request body or query parameters are used.
 * Example: GET /bridge/api.v1/requirements/requirement_id
 * Response: { "data": { "id": "requirement_id", "userId": "account_id", "purpose": "Rent", "propertyType": ["Apartment"], "minBudget": 10000, "maxBudget": 50000, "location": "Kathmandu", "paymentMethod": ["Full Cash"], "requiredTime": "within 3 months", "urgency": "within 3 months", "loan": false, "createdAt": "2026-01-01T00:00:00.000Z", "updatedAt": "2026-01-01T00:00:00.000Z" } }
 *
 * PATCH /bridge/api.v1/requirements/[id]
 * Update an owned requirement. JSON fields use the same format and enum values
 * as POST /bridge/api.v1/requirements. All fields are optional; `userId` is
 * ignored and ownership cannot be changed.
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
 * Success: { "success": true, "data": { "id": "requirement_id", ... } }
 *
 * DELETE /bridge/api.v1/requirements/[id]
 * Delete an owned requirement. No request body or query parameters are used.
 * Example: DELETE /bridge/api.v1/requirements/requirement_id
 * Response: { "success": true, "id": "requirement_id" }
 *
 * Errors: 400 includes `details` for invalid JSON or field values; 401 means
 * authentication is required; 404 means the requirement is missing or not
 * owned by the authenticated account.
 */

// Identify authentication failures so the route can return HTTP 401.
function isUnauthorized(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'UNAUTHENTICATED';
}

// Return the requested resource collection or item for a GET request.
export async function GET(_request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const record = await prisma.requirement.findUnique({ where: { id }, include: { accounts: { select: { accountId: true } } } });
    if (!record) return NextResponse.json({ success: false, error: 'Requirement not found.' }, { status: 404 });
    const { accounts, ...requirement } = record;
    return NextResponse.json({ data: { ...requirement, userId: accounts[0]?.accountId ?? '' } });
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Internal server error.' }, { status: 500 });
  }
}

// Validate and apply the requested partial update.
export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const userId = await requireIdentity();
    const { id } = await params;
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
    const { userId: _ignoredUserId, ...data } = parsed.data;
    const result = await prisma.requirement.updateMany({ where: { id, accounts: { some: { accountId: userId } } }, data });
    if (result.count === 0) return NextResponse.json({ success: false, error: 'Requirement not found.' }, { status: 404 });
    const updated = await prisma.requirement.findUnique({ where: { id }, include: { accounts: { select: { accountId: true } } } });
    if (!updated) return NextResponse.json({ success: false, error: 'Requirement not found.' }, { status: 404 });
    const { accounts, ...requirement } = updated;
    return NextResponse.json({ success: true, data: { ...requirement, userId: accounts[0]?.accountId ?? '' } });
  } catch (error) {
    const status = isUnauthorized(error) ? 401 : 500;
    return NextResponse.json({ success: false, error: status === 401 ? 'Authentication required.' : 'Internal server error.' }, { status });
  }
}

// Validate and apply the requested deletion.
export async function DELETE(_request: NextRequest, { params }: Context) {
  try {
    const userId = await requireIdentity();
    const { id } = await params;
    const requirement = await prisma.requirement.findFirst({ where: { id, accounts: { some: { accountId: userId } } }, select: { id: true } });
    if (!requirement) return NextResponse.json({ success: false, error: 'Requirement not found.' }, { status: 404 });
    await prisma.$transaction([
      prisma.accountRequirement.deleteMany({ where: { requirementId: id } }),
      prisma.requirement.delete({ where: { id } }),
    ]);
    return NextResponse.json({ success: true, id });
  } catch (error) {
    const status = isUnauthorized(error) ? 401 : 500;
    return NextResponse.json({ success: false, error: status === 401 ? 'Authentication required.' : 'Internal server error.' }, { status });
  }
}

/*
::neup.documentation::bridge-locations-collection
::api GET|POST /bridge/api.v1/locations
::public

GET supports exact `id`, `slug`, `type`,
and `status` filters, case-insensitive `query` matching against title and
postal code, `limit`/`offset` pagination, and `full=true` to include ancestors
through the county or country level. Limit defaults to 50 and is capped at 100.
Authenticated POST creates a location under a valid active parent,
or returns a case-insensitive match of the same type beneath that parent.

::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@neup/core/database/prisma';
import { getAuthenticatedAccount } from '@/services/auth/account';
import slugify from 'slugify';

export const dynamic = 'force-dynamic';

const ALLOWED_PARAMETERS = new Set(['id', 'slug', 'type', 'status', 'query', 'limit', 'offset', 'full']);
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const CREATABLE_LOCATION_TYPES = new Set([
  'area', 'municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity', 'ward', 'locality',
]);
const LOCATION_BASE_SELECT = {
  id: true,
  title: true,
  slug: true,
  type: true,
  childOf: true,
  postalCode: true,
  status: true,
} as const;
const LOCATION_DIRECT_PARENT_SELECT = {
  ...LOCATION_BASE_SELECT,
  parent: { select: {
    id: true,
    title: true,
    slug: true,
    type: true,
  } },
} as const;

type LocationAncestor = { id: string; title: string; slug: string | null; type: string; childOf: string | null; parent?: LocationAncestor | null };
type SerializedLocationAncestor = { id: string; title: string; slug: string | null; type: string; parent?: SerializedLocationAncestor };

// Parse an optional non-negative integer query parameter.
function readIntegerParameter(value: string | null, fallback: number): number | undefined {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) return undefined;
  const parsedValue = Number(value);
  return Number.isSafeInteger(parsedValue) ? parsedValue : undefined;
}

// Return filtered locations and pagination metadata for public callers.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const unknownParameter = [...params.keys()].find((parameter) => !ALLOWED_PARAMETERS.has(parameter));
  if (unknownParameter) {
    return NextResponse.json({ success: false, error: `Unknown parameter '${unknownParameter}'.` }, { status: 400 });
  }

  for (const parameter of ALLOWED_PARAMETERS) {
    if (params.getAll(parameter).length > 1) {
      return NextResponse.json({ success: false, error: `Parameter '${parameter}' must be provided once.` }, { status: 400 });
    }
  }

  const requestedLimit = readIntegerParameter(params.get('limit'), DEFAULT_LIMIT);
  const offset = readIntegerParameter(params.get('offset'), 0);
  if (requestedLimit === undefined || requestedLimit < 1 || offset === undefined) {
    return NextResponse.json({ success: false, error: 'limit must be a positive integer and offset must be a non-negative integer.' }, { status: 400 });
  }

  const limit = Math.min(requestedLimit, MAX_LIMIT);
  const fullValue = params.get('full');
  if (fullValue !== null && fullValue !== 'true' && fullValue !== 'false') {
    return NextResponse.json({ success: false, error: "Parameter 'full' must be 'true' or 'false'." }, { status: 400 });
  }
  const full = fullValue === 'true';
  const id = params.get('id')?.trim();
  const slug = params.get('slug');
  const type = params.get('type')?.trim();
  const status = params.get('status')?.trim();
  const query = params.get('query')?.trim();
  const where = {
    ...(id ? { id } : {}),
    ...(slug ? { slug } : {}),
    ...(type ? { type } : {}),
    ...(status ? { status } : {}),
    ...(query ? {
      OR: [
        { title: { contains: query, mode: 'insensitive' as const } },
        { slug: { contains: query, mode: 'insensitive' as const } },
        { postalCode: { contains: query, mode: 'insensitive' as const } },
      ],
    } : {}),
  };

  try {
    const [locations, total] = await Promise.all([
      prisma.location.findMany({
        where,
        orderBy: [{ type: 'asc' }, { title: 'asc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
        select: full ? LOCATION_BASE_SELECT : LOCATION_DIRECT_PARENT_SELECT,
      }),
      prisma.location.count({ where }),
    ]);

    const resultLocations = full
      ? await addFullLocationParentChains(locations as Array<LocationAncestor & { postalCode: string | null; status: string }>)
      : locations;

    return NextResponse.json({
      data: resultLocations,
      pagination: { limit, offset, total, hasMore: offset + locations.length < total },
    });
  } catch {
    return NextResponse.json({ success: false, error: 'Unable to retrieve locations.' }, { status: 500 });
  }
}

// Attach each location's ancestors until a county, country, or root location is reached.
async function addFullLocationParentChains<T extends LocationAncestor>(locations: T[]): Promise<Array<T & { parent: SerializedLocationAncestor | null }>> {
  const roots = locations as Array<T & { parent?: LocationAncestor | null }>;
  const nodesById = new Map<string, LocationAncestor>(roots.map((location) => [location.id, location]));
  const expandedIds = new Set<string>();
  let currentLocations: LocationAncestor[] = roots;

  for (let depth = 0; depth < 20; depth += 1) {
    const locationsToExpand = currentLocations.filter((location) => !expandedIds.has(location.id));
    if (!locationsToExpand.length) break;
    for (const location of locationsToExpand) expandedIds.add(location.id);
    const parentIds = [...new Set(locationsToExpand.map((location) => location.childOf).filter((id): id is string => id !== null))];
    const missingParentIds = parentIds.filter((id) => !nodesById.has(id));
    if (missingParentIds.length) {
      const parents = await prisma.location.findMany({
        where: { id: { in: missingParentIds } },
        select: { id: true, title: true, slug: true, type: true, childOf: true },
      });
      for (const parent of parents) nodesById.set(parent.id, { ...parent, parent: null });
    }
    for (const location of locationsToExpand) location.parent = location.childOf ? nodesById.get(location.childOf) ?? null : null;
    currentLocations = parentIds.map((id) => nodesById.get(id)).filter((parent): parent is LocationAncestor => parent !== undefined && !['county', 'country'].includes(parent.type));
  }

  return roots.map((location) => ({ ...location, parent: serializeLocationAncestor(location.parent) }));
}

// Remove parent IDs from nested records while preserving their location ancestry.
function serializeLocationAncestor(location: LocationAncestor | null | undefined): SerializedLocationAncestor | null {
  if (!location) return null;
  return {
    id: location.id,
    title: location.title,
    slug: location.slug,
    type: location.type,
    ...(location.parent ? { parent: serializeLocationAncestor(location.parent) ?? undefined } : {}),
  };
}

// Create a missing community or administrative location beneath an existing active parent.
export async function POST(request: NextRequest) {
  const authResult = await getAuthenticatedAccount();
  if (!authResult.success || !authResult.account.aid.trim()) {
    return NextResponse.json({ success: false, error: { code: 'unauthenticated', description: 'The x-auth token or auth cookie is invalid or expired.' } }, { status: 401 });
  }

  const body = await request.json().catch(() => null) as { title?: unknown; type?: unknown; parentId?: unknown } | null;
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const type = typeof body?.type === 'string' ? body.type : '';
  const parentId = typeof body?.parentId === 'string' ? body.parentId : '';
  if (title.length < 2 || title.length > 100 || !CREATABLE_LOCATION_TYPES.has(type) || !parentId) {
    return NextResponse.json({ success: false, error: { code: 'invalid_location', description: 'Provide a location name, supported type, and parent location.' } }, { status: 400 });
  }

  const parent = await prisma.location.findFirst({ where: { id: parentId, status: 'active' }, select: { id: true, type: true } });
  if (!parent || !isValidLocationParent(type, parent.type)) {
    return NextResponse.json({ success: false, error: { code: 'invalid_parent', description: 'Choose an active parent location at the correct administrative level.' } }, { status: 400 });
  }

  const existing = await prisma.location.findFirst({
    where: { status: 'active', type, childOf: parent.id, title: { equals: title, mode: 'insensitive' } },
    select: LOCATION_BASE_SELECT,
  });
  if (existing) {
    const [location] = await addFullLocationParentChains([existing]);
    return NextResponse.json({ success: true, data: location });
  }

  try {
    const location = await prisma.location.create({
      data: { title, type, childOf: parent.id, slug: slugify(title, { lower: true, strict: true, trim: true }), status: 'active' },
      select: LOCATION_BASE_SELECT,
    });
    const [locationWithParents] = await addFullLocationParentChains([location]);
    return NextResponse.json({ success: true, data: locationWithParents }, { status: 201 });
  } catch {
    return NextResponse.json({ success: false, error: { code: 'location_create_failed', description: 'Unable to add this location.' } }, { status: 500 });
  }
}

// Keep newly created locations within the existing administrative hierarchy.
function isValidLocationParent(type: string, parentType: string): boolean {
  if (type === 'province') return parentType === 'country';
  if (type === 'area') return parentType === 'province';
  if (['municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity'].includes(type)) return parentType === 'area';
  if (type === 'ward') return ['municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity'].includes(parentType);
  if (type === 'locality') return ['ward', 'municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity'].includes(parentType);
  return false;
}

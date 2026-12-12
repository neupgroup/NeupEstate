/*
::neup.documentation::bridge-location-search
::api GET /bridge/api.v1/location
::public

Search active locations by the required `query` parameter. Returns up to 20
matches with each location's id, type, title, and direct parent's id, type,
and title. Location types in the response are city, municipality, area, or
district; stored province-level areas are presented as districts.

::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@neup/core/database/prisma';

export const dynamic = 'force-dynamic';

const ALLOWED_PARAMETERS = new Set(['query']);
const MAX_RESULTS = 20;

type LocationResultType = 'city' | 'municipality' | 'area' | 'district';

// Map stored administrative location types into the public search vocabulary.
function getPublicLocationType(type: string, parentType?: string | null): LocationResultType | null {
  if (type === 'area') return parentType === 'province' ? 'district' : 'area';
  if (type === 'municipality' || type === 'ruralMunicipality') return 'municipality';
  if (type === 'subMetropolitanCity' || type === 'metropolitanCity') return 'city';
  return null;
}

// Search active city, municipality, district, and area records with their direct parents.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const unknownParameter = [...params.keys()].find((parameter) => !ALLOWED_PARAMETERS.has(parameter));
  if (unknownParameter) {
    return NextResponse.json({ success: false, error: { code: 'invalid_parameter', description: `Unknown parameter '${unknownParameter}'.` } }, { status: 400 });
  }
  if (params.getAll('query').length > 1) {
    return NextResponse.json({ success: false, error: { code: 'invalid_parameter', description: "Parameter 'query' must be provided once." } }, { status: 400 });
  }

  const query = params.get('query')?.trim();
  if (!query || query.length < 2 || query.length > 100) {
    return NextResponse.json({ success: false, error: { code: 'invalid_query', description: 'query must contain between 2 and 100 characters.' } }, { status: 400 });
  }

  try {
    const locations = await prisma.location.findMany({
      where: {
        status: 'active',
        type: { in: ['area', 'municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity'] },
        title: { contains: query, mode: 'insensitive' },
      },
      select: {
        id: true,
        title: true,
        type: true,
        parent: { select: { id: true, title: true, type: true } },
      },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      take: MAX_RESULTS,
    });

    const result = locations.flatMap((location) => {
      const type = getPublicLocationType(location.type, location.parent?.type);
      if (!type) return [];
      return [{
        id: location.id,
        type,
        title: location.title,
        parent: location.parent ? {
          id: location.parent.id,
          type: getPublicLocationType(location.parent.type) ?? location.parent.type,
          title: location.parent.title,
        } : null,
      }];
    });

    return NextResponse.json({ success: true, result });
  } catch {
    return NextResponse.json({ success: false, error: { code: 'location_search_failed', description: 'Unable to search locations.' } }, { status: 500 });
  }
}

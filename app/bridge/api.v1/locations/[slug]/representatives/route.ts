import { NextResponse } from 'next/server';
import { listLocationRepresentatives } from '@/services/locations/representatives/list';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ slug: string }> };

// Return location representatives ranked by how many active listings they represent.
export async function GET(_request: Request, context: RouteContext) {
  const { slug } = await context.params;
  try {
    const representatives = await listLocationRepresentatives(slug);
    if (!representatives) {
      return NextResponse.json({ success: false, error: { code: 'location_not_found', description: 'Location not found.' } }, { status: 404 });
    }
    return NextResponse.json({ success: true, representatives });
  } catch {
    return NextResponse.json({ success: false, error: { code: 'location_representatives_unavailable', description: 'Unable to load location representatives.' } }, { status: 500 });
  }
}

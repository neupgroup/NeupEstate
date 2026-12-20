import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@neup/core/database/prisma';

export const dynamic = 'force-dynamic';

// Return globally popular phrases and cached natural-language searches matching the user's input.
export async function GET(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams.get('query')?.trim() ?? '';
    const cachedSearches = await prisma.naturalSearch.findMany({
      where: query ? { title: { contains: query, mode: 'insensitive' } } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: { title: true },
    });
    const popular = await prisma.$queryRaw<Array<{ query: string; count: bigint }>>`
      SELECT details->>'query' AS query, COUNT(*) AS count
      FROM activity
      WHERE title = 'estate.search.make'
        AND COALESCE(details->>'query', '') <> ''
        AND (${query} = '' OR details->>'query' ILIKE '%' || ${query} || '%')
      GROUP BY details->>'query'
      ORDER BY COUNT(*) DESC, MAX("activityOn") DESC
      LIMIT 8
    `;
    return NextResponse.json({ success: true, result: {
      popular: popular.map(({ query: phrase, count }) => ({ query: phrase, count: Number(count) })),
      cached: cachedSearches.map(({ title }) => ({ query: title })),
    } });
  } catch (error) {
    console.error('[search-hints] Unable to load search hints.', error);
    return NextResponse.json({ success: false, error: { code: 'internal_error', description: 'Unable to load search hints.' } }, { status: 500 });
  }
}

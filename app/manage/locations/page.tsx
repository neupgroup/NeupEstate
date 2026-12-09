import { Suspense } from 'react';
import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { prisma } from '@neup/core/database/prisma';
import { Skeleton } from '@neup/components/ui/skeleton';
import { requirePagePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';
import { LocationsManager } from './locations-manager';
import { Pagination } from '@/components/manage/pagination';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';

const LOCATIONS_PER_PAGE = 50;

// Mirrors location result rows while their database records load.
function LocationsLoading() {
  return (
    <CardGroup>
      {Array.from({ length: 7 }, (_, index) => (
        <CardGroupItem key={index} className="flex items-center gap-4">
          <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-48 max-w-full" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
          <Skeleton className="h-3 w-16" />
        </CardGroupItem>
      ))}
    </CardGroup>
  );
}

// Keeps static page controls visible while location records load.
export default function ManageLocationsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <LocationsManager>
      <Suspense fallback={<LocationsLoading />}>
        <ManageLocationsContent searchParams={searchParams} />
      </Suspense>
    </LocationsManager>
  );
}

// Loads location records for users with the location management capability.
// Loads a bounded page of locations while retaining the hierarchy for parent selection.
async function ManageLocationsContent({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePagePermission(PERMISSIONS.manage.locationsManage);
  const resolvedSearchParams = await searchParams;
  const requestedPage = Array.isArray(resolvedSearchParams?.page)
    ? resolvedSearchParams.page[0]
    : resolvedSearchParams?.page;
  const searchQuery = Array.isArray(resolvedSearchParams?.area)
    ? resolvedSearchParams.area[0]?.trim() ?? ''
    : resolvedSearchParams?.area?.trim() ?? '';
  const parsedPage = Number(requestedPage ?? '1');
  const locationFilter = {
    ...(searchQuery ? {
      OR: [
        { title: { contains: searchQuery, mode: 'insensitive' as const } },
        { slug: { contains: searchQuery, mode: 'insensitive' as const } },
        { type: { contains: searchQuery, mode: 'insensitive' as const } },
        { postalCode: { contains: searchQuery, mode: 'insensitive' as const } },
      ],
    } : {}),
  };
  const totalLocations = await prisma.location.count({ where: locationFilter });
  const totalPages = Math.max(1, Math.ceil(totalLocations / LOCATIONS_PER_PAGE));
  const currentPage = Number.isInteger(parsedPage)
    ? Math.min(Math.max(1, parsedPage), totalPages)
    : 1;
  const [locations, allLocations] = await Promise.all([
    prisma.location.findMany({
      where: locationFilter,
      orderBy: [{ type: 'asc' }, { title: 'asc' }],
      skip: (currentPage - 1) * LOCATIONS_PER_PAGE,
      take: LOCATIONS_PER_PAGE,
      select: { id: true, title: true, slug: true, type: true, childOf: true, postalCode: true, status: true },
    }),
    prisma.location.findMany({
      orderBy: [{ type: 'asc' }, { title: 'asc' }],
      select: { id: true, title: true, slug: true, type: true, childOf: true, postalCode: true, status: true },
    }),
  ]);
  return (
    <>
      {locations.length === 0 ? (
        <p className="text-sm text-muted-foreground">No locations match this search.</p>
      ) : (
        <CardGroup>
          {locations.map((location) => (
            <CardGroupItem key={location.id} className="overflow-hidden p-0">
              <Link href={`/manage/locations/${location.id}`} className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/20">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-muted/50">
                  <MapPin className="h-5 w-5 text-muted-foreground transition-colors group-hover:text-primary" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold transition-colors group-hover:text-primary">{location.title}</span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {location.childOf ? `Parent: ${allLocations.find((item) => item.id === location.childOf)?.title ?? 'Unknown'} · ` : ''}{location.type}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{location.status}</span>
              </Link>
            </CardGroupItem>
          ))}
        </CardGroup>
      )}
      {totalPages > 1 && <Pagination currentPage={currentPage} totalPages={totalPages} />}
    </>
  );
}

import Link from 'next/link';
import { FilePlus2, MapPin } from 'lucide-react';
import { Skeleton } from '@neup/components/ui/skeleton';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';

// Keeps static location page content present during route-level loading.
export default function LocationsRouteLoading() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Locations</h1>
        <p className="mt-1 text-sm text-muted-foreground">Add and maintain the location hierarchy.</p>
      </div>
      <div className="management-card rounded-2xl bg-card p-6 text-card-foreground">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Skeleton className="h-10 flex-1" />
          <Skeleton className="h-10 w-full sm:w-24" />
        </div>
      </div>
      <CardGroup>
        <CardGroupItem className="overflow-hidden p-0">
          <Link href="/manage/locations/new" className="flex items-center gap-4 px-5 py-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-border bg-background">
              <FilePlus2 className="h-6 w-6 text-muted-foreground" />
            </span>
            <span className="min-w-0 flex-1 space-y-1">
              <span className="block text-sm font-semibold">Create new location</span>
              <span className="block text-xs text-muted-foreground">Add a location and optionally choose its parent</span>
            </span>
          </Link>
        </CardGroupItem>
        {Array.from({ length: 7 }, (_, index) => (
          <CardGroupItem key={index} className="overflow-hidden p-0">
            <div className="flex items-center gap-4 px-5 py-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-muted/50">
                <MapPin className="h-5 w-5 text-muted-foreground" />
              </span>
              <span className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-48 max-w-full" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </span>
              <Skeleton className="h-3 w-16" />
            </div>
          </CardGroupItem>
        ))}
      </CardGroup>
    </div>
  );
}

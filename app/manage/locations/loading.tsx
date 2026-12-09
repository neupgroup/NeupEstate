import { Skeleton } from '@neup/components/ui/skeleton';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';

// Shows placeholders for the location records while keeping the page shell visible.
export default function LocationsLoading() {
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

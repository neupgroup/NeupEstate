import { Skeleton } from '@neup/components/ui/skeleton';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';

// Keeps the inquiries heading and grouped card shape visible during loading.
export default function InquiriesLoading() {
    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-semibold tracking-tight">Listing Inquiries</h1>
                <p className="mt-1 text-sm text-muted-foreground">Recent questions from prospective buyers and renters.</p>
            </div>
            <CardGroup>
                {Array.from({ length: 5 }, (_, index) => (
                    <CardGroupItem key={index} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                        <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <Skeleton className="h-4 w-32" />
                                <Skeleton className="h-3 w-40 max-w-full" />
                                <Skeleton className="h-3 w-20" />
                            </div>
                            <Skeleton className="h-4 w-full" />
                            <Skeleton className="h-3 w-28" />
                        </div>
                        <Skeleton className="h-9 w-36 shrink-0" />
                    </CardGroupItem>
                ))}
            </CardGroup>
        </div>
    );
}

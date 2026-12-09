import { Inbox, UserRound } from 'lucide-react';
import { Skeleton } from '@neup/components/ui/skeleton';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';

// Keeps the sales request heading and grouped card layout visible while loading.
export default function SalesRequestsLoading() {
    return (
        <div className="space-y-6">
            <header>
                <div className="flex flex-col items-start gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                        <Inbox aria-hidden="true" className="h-6 w-6" />
                    </span>
                    <div>
                        <div className="flex items-center gap-3">
                            <h1 className="text-2xl font-semibold tracking-tight">Sales requests</h1>
                            <Skeleton className="h-4 w-6" />
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">Requests from people looking to sell their property.</p>
                    </div>
                </div>
            </header>
            <CardGroup>
                {Array.from({ length: 6 }, (_, index) => (
                    <CardGroupItem key={index} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <UserRound aria-hidden="true" className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1 space-y-2">
                            <Skeleton className="h-4 w-2/3 max-w-72" />
                            <Skeleton className="h-4 w-1/2 max-w-56" />
                        </span>
                    </CardGroupItem>
                ))}
            </CardGroup>
        </div>
    );
}

import type { ReactNode } from 'react';
import Link from 'next/link';
import { FilePlus2 } from 'lucide-react';
import { Skeleton } from '@neup/components/ui/skeleton';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';

// Renders an add-lead action and lead records as one grouped card list.
export function GroupedLeadList({ children }: { children: ReactNode }) {
    return (
        <CardGroup>
            <AddLeadCard />
            {children}
        </CardGroup>
    );
}

// Keeps the add action visible while the lead records are loading.
export function GroupedLeadListLoading() {
    return (
        <CardGroup>
            <AddLeadCard />
            {Array.from({ length: 6 }, (_, index) => (
                <CardGroupItem key={index} className="flex items-center gap-4">
                    <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
                    <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-48 max-w-full" />
                        <Skeleton className="h-3 w-64 max-w-full" />
                    </div>
                    <div className="flex gap-2">
                        <Skeleton className="h-6 w-16 rounded-full" />
                        <Skeleton className="h-6 w-20 rounded-full" />
                    </div>
                </CardGroupItem>
            ))}
        </CardGroup>
    );
}

// Provides the static create action used by every grouped lead list.
function AddLeadCard() {
    return (
        <CardGroupItem className="overflow-hidden p-0">
            <Link href="/manage/leads/add" className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/20">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-border bg-background transition-colors group-hover:border-primary">
                    <FilePlus2 className="h-6 w-6 text-muted-foreground transition-colors group-hover:text-primary" />
                </span>
                <span className="min-w-0 flex-1 space-y-1">
                    <span className="block text-sm font-semibold leading-snug transition-colors group-hover:text-primary">Add lead</span>
                    <span className="block text-xs text-muted-foreground">Create a new lead for your account</span>
                </span>
            </Link>
        </CardGroupItem>
    );
}

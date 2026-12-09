
import { getSalesRequests } from '@/services/inquiry/sales-requests';
import { Alert, AlertDescription, AlertTitle } from '@neup/components/ui/alert';
import { AlertCircle, Inbox, UserRound } from 'lucide-react';
import { Link } from '@neup/components/ui/link';
import { RelativeTime } from '@/components/manage/relative-time';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';

export default async function SalesRequestsPage() {
    const requests = await getSalesRequests();

    return (
        <div className="space-y-6">
            <header>
                <div className="flex flex-col items-start gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                        <Inbox aria-hidden="true" className="h-6 w-6" />
                    </span>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-3">
                            <h1 className="text-2xl font-semibold tracking-tight">Sales requests</h1>
                            <span className="text-sm text-muted-foreground">{requests.length}</span>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">Requests from people looking to sell their property.</p>
                    </div>
                </div>
            </header>
            <div>
                {requests.length > 0 ? (
                    <CardGroup>
                        {requests.map((request) => (
                            <CardGroupItem key={request.id} className="flex items-center gap-3 p-0">
                                <Link
                                    href={`/manage/sales-request/${request.id}`}
                                    className="group min-w-0 flex-1 rounded-[inherit] px-4 py-3 outline-none transition-colors hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                                >
                                    <div className="flex min-w-0 items-start gap-3">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-sm font-semibold text-primary transition-colors group-hover:border-primary/35 group-hover:bg-primary/15">
                                            {request.name.trim().charAt(0).toUpperCase() || <UserRound aria-hidden="true" className="h-5 w-5" />}
                                        </span>
                                        <span className="min-w-0 flex-1 space-y-1">
                                            <span className="line-clamp-2 block text-sm leading-snug">
                                                <span className="font-medium">{request.name}</span>
                                                <span className="text-muted-foreground">{' wrote '}</span>
                                                <span>{request.remarks || 'a sales request'}</span>
                                            </span>
                                            <span className="block truncate text-sm leading-snug text-muted-foreground">
                                                <span>on </span>
                                                <span>{[request.propertyType, request.propertyLocation].filter(Boolean).join(' · ') || 'their property'}, </span>
                                                <RelativeTime timestamp={request.createdAt} />
                                            </span>
                                        </span>
                                    </div>
                                </Link>
                            </CardGroupItem>
                        ))}
                    </CardGroup>
                ) : (
                    <Alert>
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>No sales requests yet</AlertTitle>
                        <AlertDescription>
                            New seller inquiries will appear here when someone submits a request.
                        </AlertDescription>
                    </Alert>
                )}
            </div>
        </div>
    );
}

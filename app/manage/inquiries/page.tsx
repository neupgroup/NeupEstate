import { listInquiries } from '@/services/inquiry/list';
import { Alert, AlertDescription, AlertTitle } from '@neup/components/ui/alert';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';
import { AlertCircle, UserRound } from 'lucide-react';
import { Link } from '@neup/components/ui/link';
import { RelativeTime } from '@/components/manage/relative-time';
import { Badge } from '@neup/components/ui/badge';

const inquiryTypeLabels: Record<string, string> = {
    property: 'Property inquiry',
    bridge: 'Property inquiry',
    property_request: 'Property request',
    sales_request: 'Sales request',
    visit_request: 'Visit request',
    mortgage_request: 'Mortgage request',
};

// Renders inquiry details in grouped cards that adapt to narrow screens.
export default async function InquiriesPage() {
    const inquiries = await listInquiries();

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-semibold tracking-tight">Inquiries and requests</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    {inquiries.length} {inquiries.length === 1 ? 'inquiry' : 'inquiries'} received. Newest first.
                </p>
            </div>
            {inquiries.length > 0 ? (
                <CardGroup>
                    {inquiries.map((inquiry) => (
                        <CardGroupItem key={inquiry.id} className="flex items-center gap-3 p-0">
                            <Link
                                href={`/manage/inquiries/${inquiry.id}`}
                                className="min-w-0 flex-1 space-y-1 rounded-[inherit] px-4 py-3 outline-none transition-colors hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                            >
                                <div className="flex min-w-0 items-start gap-3">
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-sm font-semibold text-primary transition-colors group-hover:border-primary/35 group-hover:bg-primary/15">
                                        {inquiry.name.trim().charAt(0).toUpperCase() || <UserRound className="h-5 w-5" />}
                                    </span>
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <p className="line-clamp-2 text-sm leading-snug">
                                            <span className="font-medium">{inquiry.name}</span>
                                            <span className="text-muted-foreground">{' · '}</span>
                                            <span>{inquiry.question || inquiry.propertyTitle || inquiryTypeLabels[inquiry.type] || 'Request submitted'}</span>
                                        </p>
                                        <p className="truncate text-sm leading-snug text-muted-foreground">
                                            <Badge variant="secondary" className="mr-2">{inquiryTypeLabels[inquiry.type] ?? inquiry.type.replaceAll('_', ' ')}</Badge>
                                            {inquiry.propertyTitle ? <span>{inquiry.propertyTitle}{', '}</span> : null}
                                            <RelativeTime timestamp={inquiry.createdAt} />
                                        </p>
                                    </div>
                                </div>
                            </Link>
                        </CardGroupItem>
                    ))}
                </CardGroup>
            ) : (
                <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>No Inquiries Found</AlertTitle>
                    <AlertDescription>No inquiries or requests have been submitted yet.</AlertDescription>
                </Alert>
            )}
        </div>
    );
}

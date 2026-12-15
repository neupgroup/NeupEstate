import { notFound } from 'next/navigation';
import { ArrowLeft, Building2, Clock3, Mail, Phone, UserRound } from 'lucide-react';
import { viewInquiry } from '@/services/inquiry/view';
import { InquiryStatusUpdater } from '@/components/manage/inquiry-status-updater';
import { RelativeTime } from '@/components/manage/relative-time';
import { Badge } from '@neup/components/ui/badge';
import { Link } from '@neup/components/ui/link';

const inquiryTypeLabels: Record<string, string> = {
    property: 'Property inquiry', bridge: 'Property inquiry', property_request: 'Property request',
    sales_request: 'Sales request', visit_request: 'Visit request', mortgage_request: 'Mortgage request',
};

function formatDetailValue(value: unknown): string {
    if (Array.isArray(value)) return value.map(String).join(', ');
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return String(value);
}

// Shows the full message and contact details for one listing inquiry.
export default async function InquiryDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const inquiry = await viewInquiry(id);
    if (!inquiry) notFound();

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <Link href="/manage/inquiries" type="ghost" className="pl-0 text-muted-foreground hover:bg-transparent hover:text-foreground hover:underline">
                <ArrowLeft className="mr-2 h-4 w-4" /> Back to inquiries
            </Link>

            <header className="flex flex-col gap-4 rounded-2xl bg-gradient-to-br from-primary/15 via-primary/10 to-primary/5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
                <div className="flex min-w-0 items-center gap-4">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                        {inquiry.name.trim().charAt(0).toUpperCase() || <UserRound className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 space-y-1">
                        <h1 className="break-words text-2xl font-semibold tracking-tight">{inquiry.name}</h1>
                        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                            <Clock3 className="h-4 w-4" />
                            <span>Received <RelativeTime timestamp={inquiry.createdAt} /></span>
                            <Badge variant="outline">{inquiryTypeLabels[inquiry.type] ?? inquiry.type.replaceAll('_', ' ')}</Badge>
                            <Badge variant={inquiry.status === 'new' ? 'default' : 'secondary'}>{inquiry.status}</Badge>
                        </div>
                    </div>
                </div>
                {['new', 'replied', 'closed'].includes(inquiry.status) && (
                    <InquiryStatusUpdater inquiryId={inquiry.id} currentStatus={inquiry.status as 'new' | 'replied' | 'closed'} />
                )}
            </header>

            <section className="space-y-3" aria-labelledby="inquiry-message">
                <h2 id="inquiry-message" className="text-lg font-semibold">Inquiry message</h2>
                <div className="whitespace-pre-wrap break-words rounded-2xl bg-card p-5 leading-relaxed text-card-foreground sm:p-6">
                    {inquiry.question}
                </div>
            </section>

            <section className="space-y-3" aria-labelledby="inquiry-contact">
                <h2 id="inquiry-contact" className="text-lg font-semibold">Contact information</h2>
                <dl className="grid gap-4 rounded-2xl bg-card p-5 text-sm text-card-foreground sm:grid-cols-2 sm:p-6">
                    <div className="min-w-0">
                        <dt className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><Mail className="h-4 w-4" />Email</dt>
                        <dd><a className="break-all underline hover:text-primary" href={`mailto:${inquiry.email}`}>{inquiry.email}</a></dd>
                    </div>
                    <div className="min-w-0">
                        <dt className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><Phone className="h-4 w-4" />Phone</dt>
                        <dd>{inquiry.phone ? <a className="break-words underline hover:text-primary" href={`tel:${inquiry.phone}`}>{inquiry.phone}</a> : 'Not provided'}</dd>
                    </div>
                </dl>
            </section>

            {inquiry.propertyTitle && (
                <section className="space-y-3" aria-labelledby="inquiry-listing">
                    <h2 id="inquiry-listing" className="text-lg font-semibold">Related listing</h2>
                    <div className="flex items-center gap-3 rounded-2xl bg-card p-5 text-card-foreground sm:p-6">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"><Building2 className="h-5 w-5" /></span>
                        {inquiry.propertyId ? <Link href={`/manage/listings/${inquiry.propertyId}/edit`} className="min-w-0 break-words font-medium hover:text-primary hover:underline">{inquiry.propertyTitle}</Link> : <span className="min-w-0 break-words font-medium">{inquiry.propertyTitle}</span>}
                    </div>
                </section>
            )}
            {Object.entries(inquiry.details).filter(([key, value]) => value !== null && value !== undefined && !['propertyId', 'propertyTitle', 'agentName', 'name', 'email', 'phone', 'question'].includes(key)).length > 0 && (
                <section className="space-y-3" aria-labelledby="request-details">
                    <h2 id="request-details" className="text-lg font-semibold">Request details</h2>
                    <dl className="grid gap-4 rounded-2xl bg-card p-5 text-sm sm:grid-cols-2 sm:p-6">
                        {Object.entries(inquiry.details)
                            .filter(([key, value]) => value !== null && value !== undefined && !['propertyId', 'propertyTitle', 'agentName', 'name', 'email', 'phone', 'question'].includes(key))
                            .map(([key, value]) => <div key={key} className="min-w-0"><dt className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{key.replaceAll(/([A-Z])/g, ' $1').replaceAll('_', ' ')}</dt><dd className="break-words">{formatDetailValue(value)}</dd></div>)}
                    </dl>
                </section>
            )}
        </div>
    );
}

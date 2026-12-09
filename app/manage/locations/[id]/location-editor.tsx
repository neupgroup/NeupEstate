'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@neup/components/ui/button';
import { Input } from '@neup/components/ui/input';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';
import { updateLocationAction } from '../actions';

type LocationRecord = {
    id: string;
    title: string;
    slug: string | null;
    type: string;
    childOf: string | null;
    postalCode: string | null;
    status: string;
};
type ParentLocation = { id: string; title: string; type: string };

const locationTypes = [
    'country', 'province', 'area', 'municipality', 'ruralMunicipality',
    'subMetropolitanCity', 'metropolitanCity', 'locality',
];

// Edit a location and preserve its hierarchy through the existing server action.
export function LocationEditor({ location, parentLocations }: { location: LocationRecord; parentLocations: ParentLocation[] }) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    function saveLocation(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setMessage(null);
        setError(null);
        startTransition(async () => {
            try {
                await updateLocationAction(location.id, formData);
                setMessage('Location updated.');
                router.refresh();
            } catch (saveError) {
                setError(saveError instanceof Error ? saveError.message : 'Unable to update location.');
            }
        });
    }

    return (
        <div className="space-y-6">
            <Link href="/manage/locations" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-4 w-4" /> Locations
            </Link>
            <header>
                <h1 className="text-2xl font-semibold tracking-tight">{location.title}</h1>
                <p className="mt-1 text-sm text-muted-foreground">Edit location details and hierarchy.</p>
            </header>
            {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
            {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
            <CardGroup>
                <CardGroupItem>
                    <form onSubmit={saveLocation} className="grid gap-5 sm:grid-cols-2">
                        <label className="space-y-2 text-sm font-medium">
                            Location title
                            <Input name="title" defaultValue={location.title} required />
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Slug
                            <Input name="slug" defaultValue={location.slug ?? ''} />
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Location type
                            <select name="type" defaultValue={location.type} required className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm">
                                {locationTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                            </select>
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Parent location
                            <select name="childOf" defaultValue={location.childOf ?? ''} className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm">
                                <option value="">No parent</option>
                                {parentLocations.filter((parent) => parent.id !== location.id).map((parent) => (
                                    <option key={parent.id} value={parent.id}>{parent.title} ({parent.type})</option>
                                ))}
                            </select>
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Postal code
                            <Input name="postalCode" defaultValue={location.postalCode ?? ''} />
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Status
                            <select name="status" defaultValue={location.status} required className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm">
                                <option value="active">active</option>
                                <option value="inactive">inactive</option>
                            </select>
                        </label>
                        <div className="flex gap-2 sm:col-span-2">
                            <Button htmlType="submit" type="solid" disabled={isPending}>{isPending ? 'Saving…' : 'Save changes'}</Button>
                            <Button asChild type="outlined"><Link href="/manage/locations">Cancel</Link></Button>
                        </div>
                    </form>
                </CardGroupItem>
            </CardGroup>
        </div>
    );
}

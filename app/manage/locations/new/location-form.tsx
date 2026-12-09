'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@neup/components/ui/button';
import { Input } from '@neup/components/ui/input';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';
import { createLocationAction } from '../actions';

type ParentLocation = { id: string; title: string; type: string };

const LOCATION_TYPES = [
    'country', 'province', 'area', 'municipality', 'ruralMunicipality',
    'subMetropolitanCity', 'metropolitanCity', 'locality',
];

// Create a location and return to the locations index after it is saved.
export function NewLocationForm({ parentLocations }: { parentLocations: ParentLocation[] }) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [error, setError] = useState<string | null>(null);

    function submitLocation(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setError(null);
        startTransition(async () => {
            try {
                await createLocationAction(formData);
                router.push('/manage/locations');
                router.refresh();
            } catch (submitError) {
                setError(submitError instanceof Error ? submitError.message : 'Unable to create location.');
            }
        });
    }

    return (
        <div className="space-y-6">
            <Link href="/manage/locations" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-4 w-4" /> Locations
            </Link>
            <header>
                <h1 className="text-2xl font-semibold tracking-tight">Create new location</h1>
                <p className="mt-1 text-sm text-muted-foreground">Add a location to the address hierarchy.</p>
            </header>
            {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
            <CardGroup>
                <CardGroupItem>
                    <form onSubmit={submitLocation} className="grid gap-5 sm:grid-cols-2">
                        <label className="space-y-2 text-sm font-medium">
                            Location title
                            <Input name="title" placeholder="e.g. Kathmandu" required />
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Slug
                            <Input name="slug" placeholder="e.g. kathmandu" />
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Location type
                            <select name="type" defaultValue="" required className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm">
                                <option value="" disabled>Select a type</option>
                                {LOCATION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                            </select>
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Parent location
                            <select name="childOf" defaultValue="" className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm">
                                <option value="">No parent</option>
                                {parentLocations.map((location) => <option key={location.id} value={location.id}>{location.title} ({location.type})</option>)}
                            </select>
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Postal code
                            <Input name="postalCode" placeholder="Optional" />
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Status
                            <select name="status" defaultValue="active" required className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm">
                                <option value="active">active</option>
                                <option value="inactive">inactive</option>
                            </select>
                        </label>
                        <div className="flex gap-2 sm:col-span-2">
                            <Button htmlType="submit" type="solid" disabled={isPending}>{isPending ? 'Creating…' : 'Create location'}</Button>
                            <Button asChild type="outlined"><Link href="/manage/locations">Cancel</Link></Button>
                        </div>
                    </form>
                </CardGroupItem>
            </CardGroup>
        </div>
    );
}

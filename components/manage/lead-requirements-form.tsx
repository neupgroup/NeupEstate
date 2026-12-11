'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@neup/components/ui/button';
import { Input } from '@neup/components/ui/input';
import { Textarea } from '@neup/components/ui/textarea';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';
import { saveSharedLeadRequirementsAction } from '@/services/leads/shared/requirements';

const PROPERTY_TYPES = ['House', 'Bungalow', 'Villa', 'Multiplex', 'Land', 'Apartment', 'Penthouse', 'Commercial Space', 'Shop Space', 'Flat'] as const;

type InitialRequirements = {
    minBudget?: number;
    maxBudget?: number;
    location?: string;
    propertyType?: string[];
    purpose?: string;
    minBedrooms?: number;
    minBathrooms?: number;
    notes?: string;
};

// Collect property criteria for a shared lead and save them through the authorized server action.
export function LeadRequirementsForm({ leadId, initialRequirements, onSaved }: { leadId: string; initialRequirements?: InitialRequirements; onSaved?: () => void }) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [error, setError] = useState<string | null>(null);
    const [propertyType, setPropertyType] = useState<string[]>(initialRequirements?.propertyType ?? []);

    // Validate and submit the form values while keeping the page responsive.
    function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError(null);
        const formData = new FormData(event.currentTarget);
        const numberValue = (name: string) => {
            const value = String(formData.get(name) ?? '').trim();
            return value ? Number(value) : undefined;
        };

        startTransition(async () => {
            const result = await saveSharedLeadRequirementsAction({
                leadId,
                requirements: {
                    minBudget: numberValue('minBudget'),
                    maxBudget: numberValue('maxBudget'),
                    location: String(formData.get('location') ?? '').trim(),
                    propertyType,
                    purpose: String(formData.get('purpose') ?? ''),
                    minBedrooms: numberValue('minBedrooms'),
                    minBathrooms: numberValue('minBathrooms'),
                    notes: String(formData.get('notes') ?? '').trim(),
                },
            });
            if (!result.success) {
                setError(result.error ?? 'Could not save requirements.');
                return;
            }
            if (onSaved) onSaved();
            else router.push(`/manage/leads/shared/${leadId}/requirements`);
            router.refresh();
        });
    }

    // Keep selected property categories synchronized with their checkboxes.
    function togglePropertyType(type: string, checked: boolean) {
        setPropertyType((current) => checked ? [...new Set([...current, type])] : current.filter((item) => item !== type));
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-5">
            <CardGroup>
                <CardGroupItem className="space-y-2">
                    <label htmlFor="location" className="text-sm font-medium">Location</label>
                    <Input id="location" name="location" defaultValue={initialRequirements?.location ?? ''} placeholder="City, area, or neighborhood" />
                </CardGroupItem>
                <CardGroupItem className="space-y-3">
                    <fieldset>
                        <legend className="mb-2 text-sm font-medium">Property type</legend>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                            {PROPERTY_TYPES.map((type) => (
                                <label key={type} className="flex items-center gap-2 text-sm">
                                    <input
                                        type="checkbox"
                                        checked={propertyType.includes(type)}
                                        onChange={(event) => togglePropertyType(type, event.target.checked)}
                                        className="h-4 w-4 accent-primary"
                                    />
                                    {type}
                                </label>
                            ))}
                        </div>
                    </fieldset>
                </CardGroupItem>
                <CardGroupItem className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                        <label htmlFor="purpose" className="text-sm font-medium">Purpose</label>
                        <select id="purpose" name="purpose" defaultValue={initialRequirements?.purpose === 'Buy' ? 'Sale' : initialRequirements?.purpose ?? ''} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                            <option value="">Any purpose</option>
                            <option value="Sale">Buy</option>
                            <option value="Rent">Rent</option>
                            <option value="Lease">Lease</option>
                            <option value="Exchange">Exchange</option>
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                            <label htmlFor="minBedrooms" className="text-sm font-medium">Min bedrooms</label>
                            <Input id="minBedrooms" name="minBedrooms" type="number" min="0" defaultValue={initialRequirements?.minBedrooms ?? ''} />
                        </div>
                        <div className="space-y-2">
                            <label htmlFor="minBathrooms" className="text-sm font-medium">Min bathrooms</label>
                            <Input id="minBathrooms" name="minBathrooms" type="number" min="0" defaultValue={initialRequirements?.minBathrooms ?? ''} />
                        </div>
                    </div>
                </CardGroupItem>
                <CardGroupItem className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                        <label htmlFor="minBudget" className="text-sm font-medium">Minimum budget</label>
                        <Input id="minBudget" name="minBudget" type="number" min="0" defaultValue={initialRequirements?.minBudget ?? ''} />
                    </div>
                    <div className="space-y-2">
                        <label htmlFor="maxBudget" className="text-sm font-medium">Maximum budget</label>
                        <Input id="maxBudget" name="maxBudget" type="number" min="0" defaultValue={initialRequirements?.maxBudget ?? ''} />
                    </div>
                </CardGroupItem>
                <CardGroupItem className="space-y-2">
                    <label htmlFor="notes" className="text-sm font-medium">Additional notes</label>
                    <Textarea id="notes" name="notes" defaultValue={initialRequirements?.notes ?? ''} placeholder="Any other property preferences" className="min-h-24" />
                </CardGroupItem>
            </CardGroup>
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            <Button htmlType="submit" disabled={isPending}>{isPending ? 'Saving…' : 'Save requirements'}</Button>
        </form>
    );
}

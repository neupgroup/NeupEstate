"use client";

import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { Link } from '@neup/components/ui/link';
import { DisplayBudget } from '@/components/display-preferences';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';
import { LeadRequirementsForm } from '@/components/manage/lead-requirements-form';

type RequirementSummary = Record<string, unknown>;

// Convert supported JSON requirement values into short display strings.
function getRequirementText(value: unknown): string | null {
    if (typeof value === 'string') return value.trim() || null;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (Array.isArray(value)) {
        const items = value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
        return items.length ? items.join(', ') : null;
    }
    return null;
}

// Render a concise criteria preview with a grouped card linking to the full requirements page.
export function LeadRequirementsSummary({ leadId, requirements: rawRequirements }: { leadId: string; requirements: unknown }) {
    const [isFormOpen, setIsFormOpen] = useState(false);
    const requirements = rawRequirements && typeof rawRequirements === 'object' && !Array.isArray(rawRequirements)
        ? rawRequirements as RequirementSummary
        : null;
    const initialRequirements = requirements ? {
        minBudget: typeof requirements.minBudget === 'number' ? requirements.minBudget : undefined,
        maxBudget: typeof requirements.maxBudget === 'number' ? requirements.maxBudget : undefined,
        location: typeof requirements.location === 'string' ? requirements.location : undefined,
        propertyType: Array.isArray(requirements.propertyType)
            ? requirements.propertyType.filter((type): type is string => typeof type === 'string')
            : typeof requirements.propertyType === 'string' ? [requirements.propertyType] : [],
        purpose: typeof requirements.purpose === 'string' ? requirements.purpose : undefined,
        minBedrooms: typeof requirements.minBedrooms === 'number' ? requirements.minBedrooms : undefined,
        minBathrooms: typeof requirements.minBathrooms === 'number' ? requirements.minBathrooms : undefined,
        notes: typeof requirements.notes === 'string' ? requirements.notes : typeof requirements.requestRemarks === 'string' ? requirements.requestRemarks : undefined,
    } : undefined;
    const hasBudget = requirements && (typeof requirements.minBudget === 'number' || typeof requirements.maxBudget === 'number');
    const rows: Array<{ label: string; value: string | null; isBudget?: boolean }> = requirements ? [
        { label: 'Budget', value: null, isBudget: true },
        { label: 'Location', value: getRequirementText(requirements.location) },
        { label: 'Property type', value: getRequirementText(requirements.propertyType) },
        { label: 'Purpose', value: getRequirementText(requirements.purpose) },
        { label: 'Bedrooms', value: getRequirementText(requirements.minBedrooms) ? `${getRequirementText(requirements.minBedrooms)} or more` : null },
        { label: 'Bathrooms', value: getRequirementText(requirements.minBathrooms) ? `${getRequirementText(requirements.minBathrooms)} or more` : null },
        { label: 'Notes', value: getRequirementText(requirements.notes ?? requirements.requestRemarks) },
    ].filter((row) => row.isBudget ? hasBudget : row.value) : [];

    return (
        <section className="space-y-4" aria-labelledby="lead-requirements-heading">
            <div>
                <h2 id="lead-requirements-heading" className="text-2xl font-semibold leading-none tracking-tight">Requirements</h2>
                <p className="mt-1 text-sm text-muted-foreground">Property criteria saved for this lead.</p>
            </div>
            <CardGroup>
                <CardGroupItem className="overflow-hidden p-0">
                    <button
                        type="button"
                        aria-expanded={isFormOpen}
                        aria-controls="lead-requirements-form"
                        onClick={() => setIsFormOpen((isOpen) => !isOpen)}
                        className="group flex w-full items-center justify-between gap-3 px-4 py-4 text-left text-sm font-semibold text-primary hover:bg-muted/40"
                    >
                        <span className="flex items-center gap-2"><Plus className={`h-4 w-4 transition-transform duration-300 ${isFormOpen ? 'rotate-45' : ''}`} />Add requirements</span>
                        <ChevronDown className={`h-4 w-4 transition-transform duration-300 ${isFormOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <div
                        id="lead-requirements-form"
                        aria-hidden={!isFormOpen}
                        inert={!isFormOpen}
                        className={`overflow-hidden transition-[max-height,opacity] duration-300 ease-in-out motion-reduce:transition-none ${isFormOpen ? 'max-h-[1200px] opacity-100' : 'max-h-0 opacity-0'}`}
                    >
                        <div className="px-4 pb-4">
                            <LeadRequirementsForm
                                leadId={leadId}
                                initialRequirements={initialRequirements}
                                onSaved={() => setIsFormOpen(false)}
                            />
                        </div>
                    </div>
                </CardGroupItem>
                {rows.length > 0 ? rows.slice(0, 3).map((row) => (
                    <CardGroupItem key={row.label} className="grid gap-1 sm:grid-cols-[180px_1fr] sm:items-center">
                        <span className="text-sm text-muted-foreground">{row.label}</span>
                        <span className="text-sm font-medium">
                            {row.isBudget && hasBudget
                                ? <DisplayBudget minimum={typeof requirements?.minBudget === 'number' ? requirements.minBudget : undefined} maximum={typeof requirements?.maxBudget === 'number' ? requirements.maxBudget : undefined} />
                                : row.value ?? 'Not specified'}
                        </span>
                    </CardGroupItem>
                )) : (
                    <CardGroupItem className="text-sm text-muted-foreground">No requirements found.</CardGroupItem>
                )}
                {rows.length > 3 ? (
                    <CardGroupItem className="overflow-hidden p-0">
                        <Link href={`/manage/leads/shared/${leadId}/requirements`} className="group flex items-center justify-between gap-3 px-4 py-4 text-sm font-semibold hover:bg-muted/40">
                            <span>View more requirements</span>
                            <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                        </Link>
                    </CardGroupItem>
                ) : null}
            </CardGroup>
        </section>
    );
}

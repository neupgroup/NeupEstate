
"use client";

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { appendCurrentProjectParamV1 } from '@/components/manage-nav';
import { useTransition, useEffect, useMemo, useState } from 'react';
import { CreateListingSchema, type CreateListingFormValues, type User } from '@/types';
import { createListingAction, getStagedListingCreationAction, dropStagedListingCreationAction, getCurrentListingCreateContextAction, getListingAgentOptionsAction } from '@/services/listings/drafts';
import { getCurrentAccountId } from '@/services/identity';

import { Form } from '@/components/ui/form';
import { useToast } from '@neup/core/hooks/useToast';
import { getAccountInfo } from '@/services/accounts/info';
import { useAgencyCustomization } from '@/inapp/agency-customization/use-agency-customization';
import { evaluateAgencyCustomization } from '@/inapp/agency-customization/evaluate-agency-customization';

import { ProgressiveListingSections } from '@/components/manage/progressive-property-sections';

const DEFAULT_CREATE_PROPERTY_VALUES: CreateListingFormValues = {
    title: '',
    description: '',
    purpose: 'Sale',
    category: 'House',
    types: [],
    area: undefined,
    bedrooms: 1,
    bathrooms: 1,
    kitchens: 1,
    diningRooms: 0,
    livingRooms: 1,
    attachedBathrooms: 0,
    homeOffices: 0,
    libraries: 0,
    studyRooms: 0,
    meetingRooms: 0,
    guestRooms: 0,
    workersCabins: 0,
    poojaRooms: 0,
    storeRooms: 0,
    carParkingSpots: 0,
    bikeParkingSpots: 0,
    amenities: '',
    features: [],
    images: [''],
    listingAgent: '',
    isOwnerListing: false,
    isPrivate: false,
    showMap: true,
    showOwnerInformation: true,
    floors: undefined,
    roadAccess: undefined,
    landDetails: {},
    plots: [],
    apartmentDetails: {},
    apartmentUnits: [],
    locationId: '',
    structuredLocation: {},
    pricing: {
        priceCurrency: 'NPR',
        priceDisplayMode: 'show-price',
        listed: 0,
        negotiable: null,
    },
    roadAccessDetails: {
        widthUnit: 'ft',
    },
    distancing: {
        unit: 'km',
    },
    earnings: {
        currency: 'USD',
    },
    owners: [],
    documents: [],
};

/*
::neup.documentation::create-property-page-draft-resume

::private

The create flow resumes its in-progress `listings` row by canonical `slug--id`.
Opening `/manage/listings/create` without a slug starts a fresh form.

::private end
::end
*/
export default function CreateListingPage() {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const requestedSlug = searchParams.get('slug')?.trim() || null;
    const { toast } = useToast();
    const [isPending, startTransition] = useTransition();
    const [users, setUsers] = React.useState<User[]>([]);
    const [accountId, setAccountId] = useState<string | null>(null);
    const [listingAgentOptions, setListingAgentOptions] = useState<Array<{ id: string; name: string; imageUrl: string | null; agencyId: string | null; agencyName: string | null }>>([]);
    const [postingAgencyId, setPostingAgencyId] = useState<string | null>(null);
    const [effectivePostingProfileId, setEffectivePostingProfileId] = useState<string | null>(null);
    const [postingProfileName, setPostingProfileName] = useState<string | null>(null);
    const [actorDisplayName, setActorDisplayName] = useState<string | null>(null);
    const [actorDisplayImage, setActorDisplayImage] = useState<string | null>(null);
    const [isAgencyProfile, setIsAgencyProfile] = useState(false);
    const [stagedListingSlug, setStagedListingSlug] = useState<string | null>(requestedSlug);
    const internallyCreatedSlug = React.useRef<string | null>(null);
    const activeWorkingProfileId = searchParams.get('workingProfile')?.trim() || null;

    const form = useForm<CreateListingFormValues>({
        resolver: zodResolver(CreateListingSchema),
        defaultValues: DEFAULT_CREATE_PROPERTY_VALUES,
    });
    const watchedValues = form.watch();

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (!params.has('changeId') && !params.has('creation')) return;
        params.delete('changeId');
        params.delete('creation');
        router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    }, [pathname, router]);

    function syncStagedListingSlug(nextSlug: string | null) {
        internallyCreatedSlug.current = nextSlug;
        setStagedListingSlug(nextSlug);
        const params = new URLSearchParams(window.location.search);
        params.delete('changeId');
        params.delete('creation');
        if (nextSlug) {
            params.set('slug', nextSlug);
        } else {
            params.delete('slug');
        }
        router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    }

    useEffect(() => {
        if (requestedSlug && requestedSlug === internallyCreatedSlug.current) return;
        let isCurrent = true;
        async function loadContext() {
            const [userList, currentId, stagedListingResult, postingContextResult] = await Promise.all([
                getAccountInfo(),
                getCurrentAccountId(),
                requestedSlug
                    ? getStagedListingCreationAction(requestedSlug)
                    : Promise.resolve({ success: true } as Awaited<ReturnType<typeof getStagedListingCreationAction>>),
                getCurrentListingCreateContextAction({ workingProfileId: activeWorkingProfileId }),
            ]);

            if (!isCurrent) return;

            setUsers(userList);
            setAccountId(currentId);
            const resolvedDraftData = stagedListingResult.success && stagedListingResult.data
                ? ({
                    ...DEFAULT_CREATE_PROPERTY_VALUES,
                    ...stagedListingResult.data,
                } as CreateListingFormValues)
                : null;
            const resolvedPostingAgencyId = postingContextResult.success
                ? (postingContextResult.postingAgencyId ?? null)
                : null;
            const resolvedPostingProfileId = postingContextResult.success
                ? (postingContextResult.effectiveProfileId ?? null)
                : null;

            if (resolvedDraftData) {
                form.reset(resolvedDraftData);
            } else {
                form.reset({
                    ...DEFAULT_CREATE_PROPERTY_VALUES,
                    listingAgentAccountId: currentId ?? '',
                });
            }

            setPostingAgencyId(resolvedPostingAgencyId);
            setEffectivePostingProfileId(resolvedPostingProfileId);
            setPostingProfileName(postingContextResult.success ? postingContextResult.effectiveProfileName ?? postingContextResult.effectiveProfileId ?? null : null);
            setActorDisplayName(postingContextResult.success ? postingContextResult.actorDisplayName ?? null : null);
            setActorDisplayImage(postingContextResult.success ? postingContextResult.actorDisplayImage ?? null : null);
            setIsAgencyProfile(Boolean(postingContextResult.success && postingContextResult.isAgencyProfile));

            if (requestedSlug && !stagedListingResult.success) toast({ name: 'default', convey: 'danger', title: 'Could not resume listing', description: stagedListingResult.error || 'The listing draft could not be loaded.' });
        }

        loadContext();
        return () => { isCurrent = false; };
    }, [activeWorkingProfileId, form, requestedSlug]);

    useEffect(() => {
        if (!accountId || !postingAgencyId || !isAgencyProfile) {
            setListingAgentOptions([]);
            return;
        }

        async function loadListingAgents() {
            const result = await getListingAgentOptionsAction({
                agencyId: postingAgencyId,
                currentAgentId: accountId,
            });

            if (result.success) {
                setListingAgentOptions(result.agents);
            }
        }

        loadListingAgents();
    }, [accountId, isAgencyProfile, postingAgencyId]);

    const { rule: agencyRule } = useAgencyCustomization(accountId, 'property');
    const currentUser = useMemo(() => users.find((user) => user.id === accountId) ?? null, [accountId, users]);
    const isCreateSubmitDisabled = useMemo(() => {
        const schemaResult = CreateListingSchema.safeParse(watchedValues);
        if (!schemaResult.success) return true;

        const pricing = watchedValues.pricing;
        const priceDisplayMode = pricing?.priceDisplayMode || 'show-price';
        if (priceDisplayMode === 'show-price') {
            const selectedBasis = pricing?.basis;
            const selectedBasisPrice = selectedBasis ? Number(pricing?.basisPrices?.[selectedBasis] ?? 0) : 0;
            const hasAnyFilledBasisPrice = Object.values(pricing?.basisPrices ?? {}).some((value) => Number(value ?? 0) > 0);
            if (!selectedBasis || selectedBasisPrice <= 0 || !hasAnyFilledBasisPrice) return true;
        }

        if (agencyRule) {
            const agencyErrors = evaluateAgencyCustomization(agencyRule, watchedValues as any);
            if (Object.keys(agencyErrors).length > 0) return true;
        }

        return false;
    }, [agencyRule, watchedValues]);
    const listingContext = useMemo(() => {
        if (!accountId) return null;

        return {
            name: actorDisplayName || currentUser?.name || accountId,
            label: 'Agent',
            imageUrl: actorDisplayImage || currentUser?.avatarUrl || null,
            agencyName: isAgencyProfile ? (postingProfileName || null) : null,
        };
    }, [accountId, actorDisplayImage, actorDisplayName, currentUser, isAgencyProfile, postingProfileName]);

    function getSectionForErrorPath(path: string): string {
        if (path.startsWith("pricing.")) return "pricing";
        if (path.startsWith("structuredLocation")) return "location";
        if (path.startsWith("owners")) return "owner";
        if (path.startsWith("earnings")) return "earnings";
        if (path.startsWith("listingAgentAccountId") || path.startsWith("listingAgent")) return "representative";
        if (path.startsWith("images")) return "photos";
        if (path.startsWith("documents")) return "documents";
        if (path === "title" || path === "description") return "listing-copy";
        if (path.startsWith("amenities")) return "specifics";
        if (path.startsWith("area") || path.startsWith("landDetails") || path.startsWith("plots") || path.startsWith("apartmentUnits")) return "specifics";
        if (path === "bedrooms" || path === "bathrooms" || path === "kitchens" || path === "diningRooms" || path === "livingRooms" || path === "attachedBathrooms" || path === "homeOffices" || path === "libraries" || path === "studyRooms" || path === "meetingRooms" || path === "guestRooms" || path === "workersCabins" || path === "poojaRooms" || path === "storeRooms" || path === "carParkingSpots" || path === "bikeParkingSpots") return "spacings";
        if (path === "purpose" || path === "category" || path === "type" || path === "types") return "basics";
        return "basics";
    }

    function focusFirstErrorSection(errors: Record<string, any>) {
        const preferredOrder = [
            "purpose",
            "category",
            "category",
            "type",
            "types",
            "area",
            "landDetails",
            "plots",
            "apartmentUnits",
            "bedrooms",
            "bathrooms",
            "kitchens",
            "diningRooms",
            "livingRooms",
            "attachedBathrooms",
            "homeOffices",
            "libraries",
            "studyRooms",
            "meetingRooms",
            "guestRooms",
            "workersCabins",
            "poojaRooms",
            "storeRooms",
            "carParkingSpots",
            "bikeParkingSpots",
            "amenities",
            "pricing",
            "structuredLocation",
            "owners",
            "images",
            "documents",
            "title",
            "description",
        ];

        const flatten = (obj: any, prefix = ""): string[] => {
            if (!obj || typeof obj !== "object") return [];
            const paths: string[] = [];
            for (const key of Object.keys(obj)) {
                const next = prefix ? `${prefix}.${key}` : key;
                const value = obj[key];
                if (value && typeof value === "object" && !("message" in value)) {
                    paths.push(...flatten(value, next));
                } else if (value) {
                    paths.push(next);
                }
            }
            return paths;
        };

        const errorPaths = flatten(errors);
        const firstPath = preferredOrder.find((field) => errorPaths.some((path) => path === field || path.startsWith(`${field}.`))) || errorPaths[0];
        if (!firstPath) return;
        const section = getSectionForErrorPath(firstPath);
        const params = new URLSearchParams(window.location.search);
        params.set("section", section);
        router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    }

    async function onSubmit(values: CreateListingFormValues) {
        startTransition(async () => {
            const result = await createListingAction(values, postingAgencyId, null, activeWorkingProfileId);
            if (result.success) {
                if (stagedListingSlug) await dropStagedListingCreationAction(stagedListingSlug);
                toast({ name: "default",
                    title: 'Review Requested',
                    description: `The property "${values.title}" has been saved for approval.`,
                });
                router.push(appendCurrentProjectParamV1('/manage/listings'));
            } else {
                toast({ name: "default",
                    convey: 'danger',
                    title: 'Error creating property',
                    description: result.error,
                });
            }
        });
    }

    function onSubmitInvalid(errors: Record<string, any>) {
        focusFirstErrorSection(errors);
        toast({ name: "default",
            convey: 'danger',
            title: 'Please fix the highlighted errors',
            description: 'Some required fields still need attention before publishing.',
        });
    }

    async function handleSectionAdvance(fromIndex: number, toIndex: number) {
        if (fromIndex < 0) return true;
        const values = form.getValues();
        try {
            if (fromIndex === 0 && !stagedListingSlug) {
                const response = await fetch(`${process.env.NEXT_PUBLIC_APP_BASEPATH ?? ''}/bridge/api.v1/listings`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ purpose: values.purpose, type: values.category, nature: values.types, ...(activeWorkingProfileId ? { workingProfileId: activeWorkingProfileId } : {}) }),
                });
                const body = await response.json();
                if (!response.ok || !body?.success || !body?.result?.slug) throw new Error(body?.error?.description || 'Could not start listing draft.');
                syncStagedListingSlug(body.result.slug);
            } else if (stagedListingSlug && fromIndex > 0) {
                const stepKeys = [
                    'basics', 'specifics', ...(values.category === 'Land' ? [] : ['construction']), 'road-access', 'location',
                    ...(values.category === 'Land' ? [] : ['spacings']), 'specifics', 'pricing', 'earnings', 'owner', 'photos', 'documents', 'representative', 'publishing', 'listing-copy',
                ];
                const currentStep = stepKeys[fromIndex];
                const specificsStep = currentStep === 'specifics' && stepKeys.indexOf('specifics') === fromIndex;
                const section = currentStep === 'road-access' ? 'roadAccess'
                    : currentStep === 'photos' ? 'media'
                    : currentStep;
                const sectionData: Record<string, unknown> = currentStep === 'specifics' && specificsStep
                    ? { specifics: { area: values.area, facing: values.facing, floors: values.floors, landDetails: values.landDetails, apartmentDetails: values.apartmentDetails } }
                    : currentStep === 'construction' ? {
                        ...(values.buildStart != null ? { startedOn: values.buildStart, startedOnType: 'YYYY' } : {}),
                        ...(values.buildCompleted ? { endedOn: values.buildCompleted, endedOnType: 'YYYYMMDD' } : {}),
                    }
                    : currentStep === 'road-access' ? { roadAccess: [{ width: values.roadAccess, ...(values.roadAccessDetails as Record<string, unknown> ?? {}) }] }
                    : currentStep === 'location' ? { id: values.locationId, structured: values.structuredLocation }
                    : currentStep === 'spacings' ? { spacings: { bedrooms: values.bedrooms, bathrooms: values.bathrooms, kitchens: values.kitchens, diningRooms: values.diningRooms, livingRooms: values.livingRooms, carParkingSpots: values.carParkingSpots, bikeParkingSpots: values.bikeParkingSpots } }
                    : currentStep === 'specifics' ? { amenities: values.amenities }
                    : currentStep === 'pricing' ? values.pricing as Record<string, unknown>
                    : currentStep === 'earnings' ? { earnings: values.earnings }
                    : currentStep === 'photos' ? { media: values.images?.filter(Boolean).map((url) => ({ type: 'image', meta: {}, resource: url })) }
                    : currentStep === 'owner' ? { owners: values.owners }
                    : currentStep === 'documents' ? { documents: values.documents }
                    : currentStep === 'representative' ? { representatives: values.listingAgentAccountId ? [{ accountId: values.listingAgentAccountId, role: 'listingSubParty' }] : [] }
                    : currentStep === 'publishing' ? { isPrivate: values.isPrivate, showMap: values.showMap, showOwnerInformation: values.showOwnerInformation }
                    : currentStep === 'listing-copy' ? { title: values.title, description: values.description }
                    : {};
                if (['specifics', 'construction', 'roadAccess', 'location', 'spacings', 'pricing', 'earnings', 'media', 'owner', 'representative', 'publishing', 'documents', 'listing-copy'].includes(section)) {
                    const response = await fetch(`${process.env.NEXT_PUBLIC_APP_BASEPATH ?? ''}/bridge/api.v1/listings/${encodeURIComponent(stagedListingSlug)}/${section}`, {
                        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: sectionData }),
                    });
                    const body = await response.json();
                    if (!response.ok || !body?.success) throw new Error(body?.error?.description || 'Could not save this listing step.');
                }
            }
        } catch (error) {
            toast({ name: "default",
                convey: 'danger',
                title: 'Could not save draft',
                description: error instanceof Error ? error.message : 'Please try again before continuing.',
            });
            return false;
        }

        form.reset(form.getValues());

        return true;
    }

    async function handleDropCreationDraft() {
        if (!stagedListingSlug) {
            router.push(appendCurrentProjectParamV1('/manage/listings'));
            return true;
        }

        const result = await dropStagedListingCreationAction(stagedListingSlug);
        if (!result.success) {
            toast({ name: "default",
                convey: 'danger',
                title: 'Could not drop property',
                description: result.error || 'Please try again.',
            });
            return false;
        }

        toast({ name: "default",
            title: 'Property dropped',
            description: 'The unrequested property draft has been removed.',
        });
        router.push(appendCurrentProjectParamV1('/manage/listings'));
        return true;
    }

    return (
        <div className="w-full max-w-7xl mx-auto">
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit, onSubmitInvalid)} className="space-y-6">
                    <ProgressiveListingSections
                        form={form}
                        users={users}
                        isEditForm={false}
                        isSubmitting={isPending}
                        submitDisabled={isCreateSubmitDisabled}
                        submitLabel={isPending ? 'Creating...' : 'Create Property'}
                        agencyRule={agencyRule}
                        onSectionAdvance={handleSectionAdvance}
                        canDropCreationDraft={Boolean(stagedListingSlug)}
                        onDropCreationDraft={handleDropCreationDraft}
                        allowSectionJumping
                        canEditOwnership
                        listingContext={listingContext}
                        postingProfile={accountId && effectivePostingProfileId ? {
                            name: postingProfileName || effectivePostingProfileId,
                            id: effectivePostingProfileId,
                            label: isAgencyProfile ? 'Agency' : 'Individual',
                            description: isAgencyProfile
                                ? 'This property will be created for the selected agency working profile.'
                                : 'This property will be created for the active individual profile.',
                        } : null}
                        listingAgentOptions={listingAgentOptions}
                    />
                </form>
            </Form>
        </div>
    );
}

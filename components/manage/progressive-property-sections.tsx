"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { appendCurrentProjectParamV1 } from '@/components/manage-nav';
import type { AgencyCustomizationRule, CreateListingFormValues, User } from "@/types";
import { Button, buttonVariants } from "@neup/components/ui/button";
import { CardGroup, CardGroupItem } from "@/components/ui/card-group";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@neup/components/ui/alert-dialog";
import { AlertCircle, ArrowLeft, CornerDownRight } from "lucide-react";
import { BasicDetailsSection } from "@/components/manage/property-form-sections/basic-details-section";
import { ListingConstructionSection, ListingRoadAccessSection, ListingSpecificsSection } from "@/components/manage/property-form-sections/property-specifics-section";
import { RoomsAndSpaceSection } from "@/components/manage/property-form-sections/rooms-and-space-section";
import { FeaturesAmenitiesSection } from "@/components/manage/property-form-sections/features-amenities-section";
import { PricingDetailsSection } from "@/components/manage/property-form-sections/pricing-details-section";
import { LocationDetailsSection } from "@/components/manage/property-form-sections/location-details-section";
import { OwnerInfoSection } from "@/components/manage/property-form-sections/owner-info-section";
import { ListingPhotosSection } from "@/components/manage/property-form-sections/property-photos-section";
import { ListingDocumentsSection } from "@/components/manage/property-form-sections/property-documents-section";
import { TitleDescriptionSection } from "@/components/manage/property-form-sections/title-description-section";
import { EarningsSection } from "@/components/manage/property-form-sections/earnings-section";
import { cn } from "@neup/core/utils";
import { evaluateAgencyCustomization } from "@/inapp/agency-customization/evaluate-agency-customization";

type ListingFormStep = {
    id: string;
    section: string;
    title: string;
    description: string;
    fields: Array<keyof CreateListingFormValues | string>;
    render: () => React.ReactElement | null;
};

const FIELD_LABELS: Record<string, string> = {
    purpose: "Property purpose",
    category: "Property type",
    type: "Property nature",
    types: "Property nature",
    area: "Area",
    "landDetails.area": "Land area",
    "landDetails.facing": "Land facing",
    "pricing.priceCurrency": "Currency",
    "pricing.basis": "Price basis",
    "pricing.listed": "Listing price",
    "pricing.basisPrices": "Listing price",
    "pricing.basisNegotiablePrices": "Negotiable price",
    "pricing.basisNegotiable": "Negotiable option",
    "pricing.basisFrequencies": "Rental period",
    "pricing.basisUnits": "Pricing unit",
    structuredLocation: "Location details",
    owners: "Owner information",
    listingAgentAccountId: "Listing agent",
    images: "Property photos",
    title: "Title",
    description: "Description",
};

function labelForPath(path: string): string {
    if (FIELD_LABELS[path]) return FIELD_LABELS[path];

    const recordPath = path.split(".").slice(0, -1).join(".");
    if (FIELD_LABELS[recordPath]) return FIELD_LABELS[recordPath];

    const normalized = path
        .replace(/\.\d+(?=\.|$)/g, "")
        .replace(/\.[^.]+@base/g, (part) => (/^[a-z0-9-]+@base/i.test(part.slice(1)) ? "" : part));

    if (FIELD_LABELS[normalized]) return FIELD_LABELS[normalized];

    const last = path.split(".").filter(Boolean).pop() || "Field";
    return last
        .replace(/([A-Z])/g, " $1")
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase())
        .trim();
}

function formatFieldError(path: string, message: string): string {
    const label = labelForPath(path);
    const lowerMessage = message.toLowerCase();

    if (lowerMessage === "required" || lowerMessage.includes("required")) {
        return `❌ ${label} is required.`;
    }

    if (lowerMessage.includes("expected number") || lowerMessage.includes("received nan")) {
        return `❌ ${label} must be a valid number.`;
    }

    if (lowerMessage.includes("expected boolean") || lowerMessage.includes("received null")) {
        return `❌ ${label} must be set to yes or no.`;
    }

    return `❌ ${label}: ${message}`;
}

function getShowPriceBasisError(values: CreateListingFormValues): string | null {
    const pricing = values.pricing;
    const priceDisplayMode = pricing?.priceDisplayMode || "show-price";
    if (priceDisplayMode !== "show-price") return null;

    const selectedBasis = pricing?.basis;
    const selectedBasisPrice = selectedBasis ? Number(pricing?.basisPrices?.[selectedBasis] ?? 0) : 0;
    const hasAnyFilledBasisPrice = Object.values(pricing?.basisPrices ?? {}).some((value) => Number(value ?? 0) > 0);

    if (!selectedBasis || selectedBasisPrice <= 0 || !hasAnyFilledBasisPrice) {
        return "❌ Price Basis requires at least one selected basis with a listing price.";
    }

    return null;
}

interface ProgressiveListingSectionsProps {
    form: UseFormReturn<CreateListingFormValues>;
    users: User[];
    isEditForm: boolean;
    lockBasics?: boolean;
    isSubmitting: boolean;
    submitDisabled?: boolean;
    submitLabel: string;
    /** Optional agency customization rule — enforced on top of Zod validation */
    agencyRule?: AgencyCustomizationRule | null;
    /*
    ::neup.documentation::progressive-property-step-advance-hook

    ::private

    Consumers can persist step state before navigation. Returning `false`
    blocks the section change so the UI does not move ahead when the save fails.

    ::private end
    ::end
    */
    onSectionAdvance?: (fromIndex: number, toIndex: number) => Promise<boolean | void> | boolean | void;
    canDropCreationDraft?: boolean;
    onDropCreationDraft?: () => Promise<boolean | void> | boolean | void;
    fieldChangeNotes?: Partial<Record<string, string>>;
    previousAmenities?: string;
    previousImages?: string[];
    listingContext?: {
        name: string;
        label: string;
        imageUrl?: string | null;
        agencyName?: string | null;
    } | null;
    postingProfile?: {
        name: string;
        id: string;
        label: string;
        description: string;
        canChange?: boolean;
    } | null;
    allowSectionJumping?: boolean;
    canEditOwnership?: boolean;
    listingAgentOptions?: Array<{ id: string; name: string; imageUrl?: string | null; agencyId?: string | null; agencyName?: string | null }>;
}

export function ProgressiveListingSections({
    form,
    users,
    isEditForm,
    lockBasics = false,
    isSubmitting,
    submitDisabled = false,
    submitLabel,
    agencyRule,
    onSectionAdvance,
    canDropCreationDraft = false,
    onDropCreationDraft,
    fieldChangeNotes,
    previousAmenities,
    previousImages,
    listingContext,
    postingProfile,
    allowSectionJumping = true,
    canEditOwnership = true,
    listingAgentOptions = [],
}: ProgressiveListingSectionsProps) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const [activeIndex, setActiveIndex] = useState<number>(0);
    const [nextError, setNextError] = useState<string | null>(null);
    const [errorStepIndex, setErrorStepIndex] = useState<number | null>(null);
    const [isDroppingCreationDraft, setIsDroppingCreationDraft] = useState(false);
    const category = form.watch("category") as string | undefined;
    const categories = category ? [category] : [];

    const steps = useMemo<ListingFormStep[]>(() => ([
        {
            id: "basics",
            section: "basics",
            title: "Basic Information",
            description: "Set the listing purpose, property type, and nature.",
            fields: ["purpose", "category", "types"],
            render: () => <BasicDetailsSection control={form.control} fieldChangeNotes={fieldChangeNotes} />,
        },
        {
            id: "photos",
            section: "photos",
            title: "Property Photos",
            description: "Upload photos that best represent the property.",
            fields: ["images"],
            render: () => <ListingPhotosSection control={form.control} fieldChangeNotes={fieldChangeNotes} previousImages={previousImages} />,
        },
        {
            id: "specifics",
            section: "specifics",
            title: "Property Specifics",
            description: "Enter the property areas, facing directions, floors, and structural details.",
            fields: ["area", "facing", "landDetails.facing", "floors", "onFloor", "landDetails", "plots", "apartmentUnits"],
            render: () => <ListingSpecificsSection control={form.control} category={category} fieldChangeNotes={fieldChangeNotes} />,
        },
        ...(categories.includes("Land") ? [] : [{
            id: "construction",
            section: "construction",
            title: "Construction Information",
            description: "Add the years construction started and was completed.",
            fields: ["buildStart", "buildCompleted"],
            render: () => <ListingConstructionSection fieldChangeNotes={fieldChangeNotes} />,
        } satisfies ListingFormStep]),
        {
            id: "road-access",
            section: "roadAccess",
            title: "Road and Access",
            description: "Specify the road access width, road type, and direction from the property.",
            fields: ["roadAccess", "roadAccessDetails"],
            render: () => <ListingRoadAccessSection fieldChangeNotes={fieldChangeNotes} />,
        },
        {
            id: "location",
            section: "location",
            title: "Location Details",
            description: "Provide the address, geo-coordinates, and nearby landmarks.",
            fields: ["locationId", "structuredLocation"],
            render: () => <LocationDetailsSection control={form.control} fieldChangeNotes={fieldChangeNotes} />,
        },
        ...(categories.includes("Land") ? [] : [{
            id: "spacings",
            section: "spacings",
            title: "Spacings",
            description: "Specify the number of rooms, parking, and other spaces.",
            fields: ["bedrooms", "bathrooms", "kitchens", "diningRooms", "livingRooms", "attachedBathrooms", "homeOffices", "libraries", "studyRooms", "meetingRooms", "guestRooms", "workersCabins", "poojaRooms", "storeRooms", "carParkingSpots", "bikeParkingSpots"],
            render: () => <RoomsAndSpaceSection control={form.control} category={category} fieldChangeNotes={fieldChangeNotes} />,
        } satisfies ListingFormStep]),
        {
            id: "specifics",
            section: "specifics",
            title: "Features & Amenities",
            description: "List the key features and amenities available at the property.",
            fields: ["amenities"],
            render: () => <FeaturesAmenitiesSection control={form.control} fieldChangeNotes={fieldChangeNotes} previousAmenities={previousAmenities} />,
        },
        {
            id: "pricing",
            section: "pricing",
            title: "Pricing Details",
            description: "Set the listed price, payment basis, and negotiability.",
            fields: ["pricing"],
            render: () => <PricingDetailsSection control={form.control} fieldChangeNotes={fieldChangeNotes} />,
        },
        {
            id: "earnings",
            section: "earnings",
            title: "Earnings",
            description: "Add optional monthly or yearly property income.",
            fields: ["earnings"],
            render: () => <EarningsSection control={form.control} />,
        },
        ...(canEditOwnership ? [{
            id: "owner",
            section: "owner",
            title: "Owner Information",
            description: "Search and select one or more client owners for this property.",
            fields: ["owners"],
            render: () => <OwnerInfoSection control={form.control} setValue={form.setValue} users={users} formErrors={form.formState.errors} fieldChangeNotes={fieldChangeNotes} />,
        } satisfies ListingFormStep] : []),
        {
            id: "documents",
            section: "documents",
            title: "Property Documents",
            description: "Attach ownership documents, blueprints, or legal papers.",
            fields: ["documents"],
            render: () => <ListingDocumentsSection control={form.control} fieldChangeNotes={fieldChangeNotes} />,
        },
        {
            id: "representative",
            section: "representative",
            title: "Representative",
            description: "Choose the agent or representative associated with this listing.",
            fields: ["listingAgentAccountId"],
            render: () => (
                <TitleDescriptionSection
                    control={form.control}
                    fieldChangeNotes={fieldChangeNotes}
                    listingContext={listingContext}
                    postingProfile={postingProfile}
                    canEditListingContext={canEditOwnership}
                    listingAgentOptions={listingAgentOptions}
                    showListingProfile
                    showPublishingCopy={false}
                />
            ),
        },
        {
            id: "publishing",
            section: "publishing",
            title: "Publishing",
            description: "Control how this property appears publicly.",
            fields: ["isPrivate", "showMap", "showOwnerInformation"],
            render: () => (
                <TitleDescriptionSection
                    control={form.control}
                    fieldChangeNotes={fieldChangeNotes}
                    showListingProfile={false}
                    showPublishingCopy={false}
                    showPublicationSettings
                />
            ),
        },
        {
            id: "listing-copy",
            section: "listing-copy",
            title: "Listing Copy",
            description: "Write the title and description shown on your listing.",
            fields: [
                "title",
                "description",
            ],
            render: () => (
                <TitleDescriptionSection
                    control={form.control}
                    fieldChangeNotes={fieldChangeNotes}
                    listingContext={listingContext}
                    postingProfile={postingProfile}
                    canEditListingContext={canEditOwnership}
                    listingAgentOptions={listingAgentOptions}
                    showListingProfile={false}
                    showPublishingCopy
                    showPublicationSettings={false}
                />
            ),
        },
    ]), [canEditOwnership, category, fieldChangeNotes, form.control, isEditForm, listingAgentOptions, listingContext, lockBasics, postingProfile, previousAmenities, previousImages, users]);

    useEffect(() => {
        if (errorStepIndex === null) return;
        const timeout = window.setTimeout(() => setErrorStepIndex(null), 5000);
        return () => window.clearTimeout(timeout);
    }, [errorStepIndex]);

    function getSectionFromIndex(index: number): string {
        return steps[index]?.section || steps[0]?.section || "basic";
    }

    function getIndexFromSection(section: string | null | undefined): number {
        const normalized = (section || "").trim().toLowerCase();
        if (!normalized) return 0;
        if (normalized === "specifics") {
            const matches = steps.map((step, index) => step.section === normalized ? index : -1).filter((index) => index >= 0);
            if (matches.length > 1 && activeIndex === matches[matches.length - 1]) return matches[matches.length - 1];
            return matches[0] ?? 0;
        }
        const found = steps.findIndex((step) => step.section === normalized || step.id === normalized);
        return found >= 0 ? found : 0;
    }

    function replaceSectionParam(section: string) {
        // Read the live URL so an in-flight draft ID update cannot overwrite
        // the section selected by the user with an older searchParams snapshot.
        const params = new URLSearchParams(window.location.search);
        params.set("section", section);
        router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    }

    useEffect(() => {
        const initialIndex = getIndexFromSection(searchParams.get("section"));
        setActiveIndex(initialIndex);
        setNextError(null);
        setErrorStepIndex(null);
        // Keep the URL normalized when the user enters through a step alias.
        if (searchParams.get("section") !== getSectionFromIndex(initialIndex)) {
            replaceSectionParam(getSectionFromIndex(initialIndex));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams]);

    function collectStepErrors(fields: string[]): string[] {
        const errors = form.formState.errors as Record<string, any>;
        const messages: string[] = [];

        function extractMessages(obj: any, path: string) {
            if (!obj || typeof obj !== "object") return;
            if (typeof obj.message === "string" && obj.message) {
                messages.push(formatFieldError(path, obj.message));
                return;
            }
            for (const key of Object.keys(obj)) {
                extractMessages(obj[key], `${path}.${key}`);
            }
        }

        for (const field of fields) {
            const candidateFields = field === "category"
                ? ["category"]
                : field === "type"
                    ? ["type", "types"]
                    : [field];

            for (const candidateField of candidateFields) {
                const parts = candidateField.split(".");
                let node: any = errors;
                for (const part of parts) {
                    node = node?.[part];
                    if (!node) break;
                }
                if (node) extractMessages(node, candidateField);
            }
        }

        return [...new Set(messages)];
    }

    function collectCustomStepErrors(step: ListingFormStep): string[] {
        const messages: string[] = [];

        if (step.id === "pricing") {
            const pricingError = getShowPriceBasisError(form.getValues());
            if (pricingError) messages.push(pricingError);
        }

        return messages;
    }

    async function goTo(i: number) {
        if (i === activeIndex) return;
        if (i < activeIndex) {
            moveToPreviousStep(i);
            return;
        }
        if (i > activeIndex) {
            const isValid = await form.trigger(steps[activeIndex].fields as any, { shouldFocus: true });
            if (!isValid) {
                const msgs = collectStepErrors(steps[activeIndex].fields as string[]);
                setNextError(msgs.length > 0 ? msgs.join("\n") : "❌ Please fix the errors above before continuing.");
                setErrorStepIndex(activeIndex);
                return;
            }
            const customMsgs = collectCustomStepErrors(steps[activeIndex]);
            if (customMsgs.length > 0) {
                setNextError(customMsgs.join("\n"));
                setErrorStepIndex(activeIndex);
                return;
            }
            // Agency rule check — only for fields belonging to this step
            if (agencyRule) {
                const stepFields = steps[activeIndex].fields as string[];
                const stepRule = {
                    required: agencyRule.required.filter(f =>
                        stepFields.some(sf => f === sf || f.startsWith(sf + '.') || sf.startsWith(f + '.'))
                    ),
                    optional: agencyRule.optional,
                };
                const agencyErrors = evaluateAgencyCustomization(stepRule, form.getValues() as any);
                const agencyMsgs = Object.values(agencyErrors);
                if (agencyMsgs.length > 0) {
                    setNextError(agencyMsgs.map((msg) => `❌ ${msg}`).join("\n"));
                    setErrorStepIndex(activeIndex);
                    return;
                }
            }
        }
        const canAdvance = await onSectionAdvance?.(activeIndex, i);
        if (canAdvance === false) return;
        setNextError(null);
        setErrorStepIndex(null);
        setActiveIndex(i);
        replaceSectionParam(getSectionFromIndex(i));
    }

    async function handleNext() {
        const isValid = await form.trigger(steps[activeIndex].fields as any, { shouldFocus: true });
        if (!isValid) {
            const msgs = collectStepErrors(steps[activeIndex].fields as string[]);
            setNextError(msgs.length > 0 ? msgs.join("\n") : "❌ Please fix the errors above before continuing.");
            setErrorStepIndex(activeIndex);
            return;
        }
        const customMsgs = collectCustomStepErrors(steps[activeIndex]);
        if (customMsgs.length > 0) {
            setNextError(customMsgs.join("\n"));
            setErrorStepIndex(activeIndex);
            return;
        }
        // Agency rule check — only for fields belonging to this step
        if (agencyRule) {
            const stepFields = steps[activeIndex].fields as string[];
            const stepRule = {
                required: agencyRule.required.filter(f =>
                    stepFields.some(sf => f === sf || f.startsWith(sf + '.') || sf.startsWith(f + '.'))
                ),
                optional: agencyRule.optional,
            };
            const agencyErrors = evaluateAgencyCustomization(stepRule, form.getValues() as any);
            const agencyMsgs = Object.values(agencyErrors);
            if (agencyMsgs.length > 0) {
                setNextError(agencyMsgs.map((msg) => `❌ ${msg}`).join("\n"));
                setErrorStepIndex(activeIndex);
                return;
            }
        }
        setNextError(null);
        setErrorStepIndex(null);
        const next = Math.min(activeIndex + 1, steps.length - 1);
        const canAdvance = await onSectionAdvance?.(activeIndex, next);
        if (canAdvance === false) return;
        setActiveIndex(next);
        replaceSectionParam(getSectionFromIndex(next));
    }

    async function handlePrev() {
        setNextError(null);
        setErrorStepIndex(null);
        const prev = Math.max(activeIndex - 1, 0);
        moveToPreviousStep(prev);
    }

    // Backward navigation must remain available even when saving a draft step fails.
    function moveToPreviousStep(previousIndex: number) {
        const currentIndex = activeIndex;
        setActiveIndex(previousIndex);
        replaceSectionParam(getSectionFromIndex(previousIndex));
        void Promise.resolve(onSectionAdvance?.(currentIndex, previousIndex)).catch(() => undefined);
    }

    function handleCancel() {
        if (pathname.endsWith("/create")) {
            router.push(appendCurrentProjectParamV1("/manage/listings"));
            return;
        }

        if (pathname.endsWith("/edit")) {
            router.push(appendCurrentProjectParamV1(pathname.replace(/\/edit@base/, "")));
            return;
        }

        router.push(appendCurrentProjectParamV1("/manage/listings"));
    }

    async function handleDropCreationDraft() {
        if (!onDropCreationDraft) return;
        setIsDroppingCreationDraft(true);
        try {
            const result = await onDropCreationDraft();
            if (result === false) {
                setIsDroppingCreationDraft(false);
            }
        } catch {
            setIsDroppingCreationDraft(false);
        }
    }

    const isLastStep = activeIndex === steps.length - 1;

    return (
        <div className="flex w-full flex-col gap-6">
            <CardGroup detachedIndexes={[activeIndex]}>
                {steps.map((step, i) => {
                    const isActive = i === activeIndex;
                    return (
                        <Section
                            key={step.id}
                            index={i}
                            title={step.title}
                            description={step.description}
                            isActive={isActive}
                            hasError={errorStepIndex === i}
                            onOpen={() => goTo(i)}
                            isClickable={!isActive && i < activeIndex && allowSectionJumping}
                        >
                            {isActive && <>
                            {step.render()}
                            {nextError && errorStepIndex === i && (
                                <p className="mt-4 whitespace-pre-line text-sm text-destructive">{nextError}</p>
                            )}
                            <div className="flex flex-col gap-2 mt-8 mb-6">
                                <div className="flex items-center gap-2">
                                    {activeIndex > 0 && (
                                        <Button htmlType="button" type="outlined" size="sm" onClick={handlePrev}>
                                            <ArrowLeft className="h-4 w-4" />
                                            Back
                                        </Button>
                                    )}
                                    {isLastStep ? (
                                        <Button htmlType="submit" type="solid" size="sm" disabled={isSubmitting || submitDisabled}>{submitLabel}</Button>
                                    ) : (
                                        <Button
                                            htmlType="button"
                                            size="sm"
                                            type={nextError ? "outlined" : "tinted"}
                                            onClick={handleNext}
                                        >
                                            Continue
                                            <CornerDownRight className="h-4 w-4" />
                                        </Button>
                                    )}
                                    {activeIndex === 0 && !isLastStep && (
                                        <AlertDialog>
                                            <AlertDialogTrigger asChild>
                                                <Button htmlType="button" size="sm" type="outlined" variant="danger">
                                                    <AlertCircle className="h-4 w-4" />
                                                    Cancel
                                                </Button>
                                            </AlertDialogTrigger>
                                            <AlertDialogContent>
                                                <AlertDialogHeader>
                                                    <AlertDialogTitle>Cancel property changes?</AlertDialogTitle>
                                                    <AlertDialogDescription>
                                                        You will leave this form. Any unsaved changes on this section may be lost.
                                                    </AlertDialogDescription>
                                                </AlertDialogHeader>
                                                <AlertDialogFooter className="flex-col gap-2 sm:flex-row sm:justify-start sm:space-x-0">
                                                    {canDropCreationDraft && onDropCreationDraft && (
                                                        <AlertDialogAction
                                                            className={cn(
                                                                buttonVariants({ type: "solid", variant: "danger" }),
                                                                "hover:bg-destructive hover:text-destructive-foreground/80 active:bg-destructive active:text-destructive-foreground/70"
                                                            )}
                                                            disabled={isDroppingCreationDraft}
                                                            onClick={(event) => {
                                                                event.preventDefault();
                                                                void handleDropCreationDraft();
                                                            }}
                                                        >
                                                            {isDroppingCreationDraft ? "Dropping..." : "Drop Property"}
                                                        </AlertDialogAction>
                                                    )}
                                                    <AlertDialogAction
                                                        className="border border-destructive/20 bg-destructive/10 text-destructive hover:bg-destructive/25 hover:text-destructive active:bg-destructive/35"
                                                        onClick={handleCancel}
                                                    >
                                                        Cancel
                                                    </AlertDialogAction>
                                                    <AlertDialogCancel>Keep editing</AlertDialogCancel>
                                                </AlertDialogFooter>
                                            </AlertDialogContent>
                                        </AlertDialog>
                                    )}
                                </div>
                            </div>
                            </>}
                        </Section>
                    );
                })}
            </CardGroup>
        </div>
    );
}

interface SectionProps {
    className?: string;
    index: number;
    title: string;
    description: string;
    isActive: boolean;
    hasError: boolean;
    onOpen: () => void;
    isClickable: boolean;
    children: React.ReactNode;
}

function Section({ className, index, title, description, isActive, hasError, onOpen, isClickable, children }: SectionProps) {
    return (
        <CardGroupItem
            className={cn("group transition-[border-radius] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", className)}
            style={isActive ? { borderRadius: "var(--card-group-radius-outer, 24px)" } : undefined}
        >
                {/* Keep each section title and description inside its own card. */}
                <button
                    type="button"
                    onClick={isClickable ? onOpen : undefined}
                    aria-disabled={!isClickable}
                    className={cn(
                        "w-full rounded-lg text-left transition-colors duration-200",
                        isClickable ? "cursor-pointer" : "cursor-default",
                    )}
                >
                    <div className="flex items-baseline gap-3">
                        <span className={cn(
                            "text-lg font-semibold transition-all duration-200 leading-tight shrink-0",
                            isActive
                                ? "text-primary"
                                : isClickable
                                    ? "text-muted-foreground group-hover:text-primary group-hover:scale-105 group-hover:-translate-y-0.5"
                                    : "text-muted-foreground",
                            hasError && "animate-pulse text-destructive [animation-duration:1s]"
                        )}>
                            {String(index + 1).padStart(2, "0")}
                        </span>
                        <h2 className={cn(
                            "text-lg font-semibold transition-colors duration-200 leading-tight",
                            isActive
                                ? "text-primary"
                                : isClickable
                                    ? "text-foreground group-hover:text-primary"
                                    : "text-foreground",
                            hasError && "animate-pulse text-destructive [animation-duration:1s]"
                        )}>
                            {title}
                        </h2>
                    </div>
                    <p className={cn(
                        "mt-1 text-sm transition-colors duration-200",
                        isActive
                            ? "text-primary/80"
                            : isClickable
                                ? "text-muted-foreground group-hover:text-primary/80"
                                : "text-muted-foreground",
                    )}>
                        {description}
                    </p>
                </button>

                    <div className={cn(
                        "grid transition-[grid-template-rows,opacity,margin] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                        isActive ? "mt-4 grid-rows-[1fr] opacity-100" : "mt-0 grid-rows-[0fr] opacity-0",
                    )} aria-hidden={!isActive}>
                        <div className="min-h-0 overflow-hidden">
                            {isActive && <div className="border-t border-border/70 pt-4">{children}</div>}
                        </div>
                    </div>
        </CardGroupItem>
    );
}

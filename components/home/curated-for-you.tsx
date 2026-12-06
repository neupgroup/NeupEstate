
import { getRequirementByUserId } from "@/services/requirements/get";
import { Section } from "@/components/home/_components/section";
import { SectionTitle } from "@/components/home/_components/section-title";
import type { ListingFilters } from "@/types";
import { getCuratedListings } from "@/services/listings/list";
import { ListingCard } from "@/components/property-card";
import { getAuthenticatedMeData } from "@/services/auth/me";

export async function CuratedForYouSection() {
    const me = await getAuthenticatedMeData();
    const requirementsArray = me ? await getRequirementByUserId(me.accountId) : null;
    const requirements = Array.isArray(requirementsArray) ? requirementsArray[0] : requirementsArray;
    const filters: ListingFilters = {};
    if (requirements?.purpose) filters.purpose = [requirements.purpose.toLowerCase() === 'buy' ? 'Sale' : 'Rent'];
    const propertyType = requirements?.propertyType?.find(Boolean);
    if (propertyType) filters.category = [propertyType as NonNullable<ListingFilters['category']>[number]];
    if (requirements?.minBudget != null) filters.minPrice = requirements.minBudget;
    if (requirements?.maxBudget != null) filters.maxPrice = requirements.maxBudget;
    if (requirements?.location?.trim()) filters.location = requirements.location.trim();
    const listings = await getCuratedListings(filters, 4);

    return (
        <Section>
            <SectionTitle href="/collections">
                Curated For You
            </SectionTitle>
            <p className="mt-2 text-muted-foreground mb-6 max-w-2xl">
                {requirements
                    ? "Based on your interests, our AI has curated a list of properties you might love."
                    : "Discover some of our latest properties. Set your preferences to get personalized recommendations."}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {listings.map((property) => (
                    <ListingCard key={property.id} property={property} />
                ))}
            </div>
        </Section>
    );
}

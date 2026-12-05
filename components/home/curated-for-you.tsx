
import { getRequirementByUserId } from "@/services/requirements/get";
import { RecommendedListings } from "@/components/estate";
import { Section } from "@/components/home/_components/section";
import { SectionTitle } from "@/components/home/_components/section-title";
import type { RequirementsFormValues } from "@/components/profile/user-requirements-form";
import { getRecentListings } from "@/services/listings/list";
import { ListingCard } from "@/components/property-card";
import { getAuthenticatedMeData } from "@/services/auth/me";

export async function CuratedForYouSection() {
    const me = await getAuthenticatedMeData();
    const requirementsArray = me ? await getRequirementByUserId(me.accountId) : null;
    const requirements = Array.isArray(requirementsArray) ? requirementsArray[0] : requirementsArray;

    let requirementsForClient: RequirementsFormValues | null = null;
    if (requirements) {
        const PRESET_LOCATIONS = ["Kathmandu", "Lalitpur", "Bhaktapur", "Pokhara"];
        requirementsForClient = {
            purpose: requirements.purpose as 'Buy' | 'Rent' || 'Buy',
            propertyType: (Array.isArray(requirements.propertyType) ? requirements.propertyType[0] : requirements.propertyType) as any || "House",
            minPrice: requirements.minBudget,
            maxPrice: requirements.maxBudget,
            location: requirements.location || '',
            otherLocation: PRESET_LOCATIONS.includes(requirements.location || '') ? '' : requirements.location || '',
            paymentMethod: requirements.paymentMethod || [],
            requiredTime: (requirements.requiredTime || "within 3 months") as any,
        };
    }

    const fallbackListings = requirementsForClient ? [] : await getRecentListings(4);

    return (
        <Section>
            <SectionTitle href="/collections">
                Curated For You
            </SectionTitle>
            <p className="mt-2 text-muted-foreground mb-6 max-w-2xl">
                {requirementsForClient
                    ? "Based on your interests, our AI has curated a list of properties you might love."
                    : "Discover some of our latest properties. Set your preferences to get personalized recommendations."}
            </p>
            {requirementsForClient ? (
                <RecommendedListings requirements={requirementsForClient} />
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                    {fallbackListings.map((property) => (
                        <ListingCard key={property.id} property={property} />
                    ))}
                </div>
            )}
        </Section>
    );
}

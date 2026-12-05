
'use client';

import { useEffect, useState } from "react";
import { getRecentListings } from '@/services/listings/list';
import { ListingCard } from "./property-card";
import { Skeleton } from "@neup/components/ui/skeleton";
import type { Listing } from "@/types";
import { Alert, AlertDescription, AlertTitle } from "@neup/components/ui/alert";
import { AlertCircle } from "lucide-react";
import { type RequirementsFormValues } from "@/components/profile/user-requirements-form";


interface RecommendedListingsProps {
  requirements: RequirementsFormValues | null;
}

// Keep a full set of currently approved listings available when preferences have no matching inventory.
function getFallbackListings(listings: Listing[], preferences: RequirementsFormValues): Listing[] {
  const requestedPurpose = preferences.purpose === 'Buy' ? 'Sale' : 'Rent';
  const matchesPurpose = listings.filter((listing) => listing.purpose === requestedPurpose);
  return (matchesPurpose.length > 0 ? matchesPurpose : listings).slice(0, 4);
}

export function RecommendedListings({ requirements }: RecommendedListingsProps) {
  const [listings, setListings] = useState<Listing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchRecommendations() {
      try {
        setIsLoading(true);
        setError(null);
        const recentListings = await getRecentListings(40);
        if (!requirements) {
          setListings(recentListings.slice(0, 4));
          return;
        }
        setListings(getFallbackListings(recentListings, requirements));
      } catch (e) {
        setError("We couldn't load property recommendations. Please try again.");
      } finally {
        setIsLoading(false);
      }
    }
    fetchRecommendations();
  }, [requirements]);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="flex flex-col space-y-3">
            <Skeleton className="h-[225px] w-full rounded-xl" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-[250px]" />
              <Skeleton className="h-4 w-[200px]" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  
  if (!requirements) {
      return (
        <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>No Recommendations Yet</AlertTitle>
            <AlertDescription>
                Fill out your requirements in your profile to get personalized property recommendations.
            </AlertDescription>
        </Alert>
      )
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Error</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  
  if (listings.length === 0) {
    return (
        <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>No Matches Found</AlertTitle>
            <AlertDescription>
                We couldn't find any properties that match your current requirements. Try adjusting your criteria.
            </AlertDescription>
        </Alert>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
      {listings.map((property) => (
        <ListingCard key={property.id} property={property} />
      ))}
    </div>
  );
}


import { Suspense } from "react";
import { SearchPageContent } from "@/components/estate";

export default async function SearchPage({ params }: { params: Promise<{ term: string }> }) {
    const resolvedParams = await params;
    const queryFromPath = decodeURIComponent(resolvedParams.term);
    return (
        <Suspense fallback={<main className="min-h-[50vh] bg-muted/40 px-4 py-8 text-muted-foreground">Loading search results...</main>}>
            <SearchPageContent queryFromPath={queryFromPath} />
        </Suspense>
    )
}


import { Suspense } from 'react';
import { AnalyticsDashboardContent, AnalyticsDashboardSkeleton } from '@/components/manage/analytics-dashboard';
import { getAnalyticsDashboardData } from '@/services/analytics/reports/dashboard';
import { requirePagePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

type SearchParams = Record<string, string | string[] | undefined>;

// Renders the static analytics heading before starting the report query.
export default function AnalyticsPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold leading-none tracking-tight">Analytics</h1>
        <p className="text-sm text-muted-foreground">Real data across root, agency, and user levels.</p>
      </div>
      <Suspense fallback={<AnalyticsDashboardSkeleton />}>
        <AnalyticsReport searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

// Checks access and streams analytics reports into the page skeleton boundary.
async function AnalyticsReport({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  await requirePagePermission(PERMISSIONS.manage.analyticsView);
  const data = await getAnalyticsDashboardData(searchParams);

  return <AnalyticsDashboardContent data={data} />;
}

import { AnalyticsDashboardLoading } from '@/components/manage/analytics-dashboard';

// Preserves the static analytics heading while the dashboard report loads.
export default function AnalyticsRouteLoading() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold leading-none tracking-tight">Analytics</h1>
        <p className="text-sm text-muted-foreground">Real data across root, agency, and user levels.</p>
      </div>
      <AnalyticsDashboardLoading />
    </div>
  );
}

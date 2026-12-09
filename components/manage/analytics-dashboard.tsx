'use client';

import type { ReactNode } from 'react';
import { Building2, FileQuestion, Globe2, MousePointerClick, Network, ShieldCheck, User, UserPlus, Users } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import type { AnalyticsDashboardData, AnalyticsLevelSummary, AnalyticsScopeSummary } from '@neup/core/analytics/types';
import { Badge } from '@neup/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@neup/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@neup/components/ui/tabs';
import { ChartConfig, ChartContainer, ChartTooltipContent } from '@neup/components/ui/chart';
import { Skeleton } from '@neup/components/ui/skeleton';
import { DisplayNumber } from '@/components/display-preferences';

// Renders the dashboard placeholder while analytics data loads.
export function AnalyticsDashboardSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading analytics" aria-busy="true">
      <div className="flex justify-end">
        <Skeleton className="h-4 w-28" />
      </div>
      <Skeleton className="h-11 w-full rounded-xl" />

      <section className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
          <Skeleton className="h-6 w-32 rounded-full" />
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="management-card space-y-4 rounded-2xl bg-card p-6 text-card-foreground">
              <div className="flex items-center justify-between gap-4">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-4 rounded-full" />
              </div>
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          ))}
        </div>

        <div className="grid gap-4 2xl:grid-cols-2">
          {Array.from({ length: 2 }, (_, index) => (
            <div key={index} className="management-card space-y-5 rounded-2xl bg-card p-6 text-card-foreground">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-4 w-56 max-w-full" />
                </div>
                <Skeleton className="h-6 w-24 rounded-full" />
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {Array.from({ length: 4 }, (_, metricIndex) => (
                  <div key={metricIndex} className="space-y-2">
                    <Skeleton className="h-3 w-16" />
                    <Skeleton className="h-5 w-12" />
                  </div>
                ))}
              </div>
              <Skeleton className="h-[260px] w-full rounded-xl" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const chartConfig = {
  Reach: { label: 'Reach', color: 'hsl(var(--primary))' },
  Interactions: { label: 'Interactions', color: 'hsl(var(--accent))' },
  Leads: { label: 'Leads', color: 'hsl(var(--destructive))' },
  Inquiries: { label: 'Inquiries', color: 'hsl(var(--chart-4))' },
} satisfies ChartConfig;

const levelIcons: Record<AnalyticsLevelSummary['level'], ReactNode> = {
  root: <ShieldCheck className="h-4 w-4" />,
  agency: <Building2 className="h-4 w-4" />,
  user: <User className="h-4 w-4" />,
};

function StatCard({
  title,
  value,
  icon,
  description,
}: {
  title: string;
  value: number;
  icon: ReactNode;
  description: string;
}) {
  return (
    <Card className="management-card">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <div className="text-muted-foreground">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold"><DisplayNumber value={Math.round(value)} maximumFractionDigits={0} /></div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}

function ScopeCard({ summary }: { summary: AnalyticsScopeSummary }) {
  return (
    <Card className="management-card">
      <CardHeader className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              {summary.scope.includes('custom') ? <Network className="h-4 w-4" /> : <Globe2 className="h-4 w-4" />}
              {summary.label}
            </CardTitle>
            <CardDescription>{summary.description}</CardDescription>
          </div>
          <Badge variant="secondary"><DisplayNumber value={summary.totals.reach + summary.totals.interactions} maximumFractionDigits={0} /> events</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Reach</p>
            <p className="font-semibold"><DisplayNumber value={summary.totals.reach} maximumFractionDigits={0} /></p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Interactions</p>
            <p className="font-semibold"><DisplayNumber value={summary.totals.interactions} maximumFractionDigits={0} /></p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Leads</p>
            <p className="font-semibold"><DisplayNumber value={summary.totals.leads} maximumFractionDigits={0} /></p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Inquiries</p>
            <p className="font-semibold"><DisplayNumber value={summary.totals.inquiries} maximumFractionDigits={0} /></p>
          </div>
        </div>

        <div className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <ChartContainer config={chartConfig} className="min-h-[220px] w-full">
              <LineChart
                accessibilityLayer
                data={summary.dailyData}
                margin={{ left: 12, right: 12, top: 8, bottom: 0 }}
              >
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  tickFormatter={(value) => String(value).slice(0, 6)}
                />
                <Tooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
                <Legend />
                <Line dataKey="Reach" type="natural" stroke="var(--color-Reach)" strokeWidth={2} dot={false} />
                <Line dataKey="Interactions" type="natural" stroke="var(--color-Interactions)" strokeWidth={2} dot={false} />
                <Line dataKey="Leads" type="natural" stroke="var(--color-Leads)" strokeWidth={2} dot={false} />
                <Line dataKey="Inquiries" type="natural" stroke="var(--color-Inquiries)" strokeWidth={2} dot={false} />
              </LineChart>
            </ChartContainer>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

function LevelPanel({ level }: { level: AnalyticsLevelSummary }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            {levelIcons[level.level]}
            {level.label}
          </h3>
          <p className="text-sm text-muted-foreground">{level.contextLabel}</p>
        </div>
        <Badge variant="outline"><DisplayNumber value={level.totals.reach + level.totals.interactions + level.totals.leads + level.totals.inquiries} maximumFractionDigits={0} /> total signals</Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Reach"
          value={level.totals.reach}
          icon={<Users className="h-4 w-4" />}
          description="Tracked visits and API reach in this period."
        />
        <StatCard
          title="Total Interactions"
          value={level.totals.interactions}
          icon={<MousePointerClick className="h-4 w-4" />}
          description="Saves, visits, app work, API success, and time spent."
        />
        <StatCard
          title="Total Leads"
          value={level.totals.leads}
          icon={<UserPlus className="h-4 w-4" />}
          description="CRM leads, shared leads, and API-created listing signals."
        />
        <StatCard
          title="Total Inquiries"
          value={level.totals.inquiries}
          icon={<FileQuestion className="h-4 w-4" />}
          description="Property inquiries tied to this level."
        />
      </div>

      <div className="grid gap-4 2xl:grid-cols-2">
        {level.scopeSummaries.map((summary) => (
          <ScopeCard key={summary.scope} summary={summary} />
        ))}
      </div>
    </div>
  );
}

const emptyAnalyticsData: AnalyticsDashboardData = {
  periodLabel: 'Last 30 days',
  generatedAt: '',
  levels: [],
};

export function AnalyticsDashboardContent({ data = emptyAnalyticsData }: { data?: AnalyticsDashboardData }) {
  const defaultLevel = data.levels[0]?.level;

  return (
    <div className="space-y-6">
      <div className="flex justify-end text-sm text-muted-foreground">{data.periodLabel}</div>
      {defaultLevel ? (
        <Tabs defaultValue={defaultLevel} className="space-y-4">
          <TabsList className="grid h-auto w-full grid-cols-1 sm:grid-cols-3">
            {data.levels.map((level) => (
              <TabsTrigger key={level.level} value={level.level} className="gap-2">
                {levelIcons[level.level]}
                {level.label}
              </TabsTrigger>
            ))}
          </TabsList>

          {data.levels.map((level) => (
            <TabsContent key={level.level} value={level.level} className="mt-0">
              <LevelPanel level={level} />
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        <Card className="management-card">
          <CardHeader>
            <CardTitle>No analytics available</CardTitle>
            <CardDescription>Sign in with an account that can view manage analytics.</CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}

// Renders the analytics dashboard heading and report content together.
export function AnalyticsDashboard({ data = emptyAnalyticsData }: { data?: AnalyticsDashboardData }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold leading-none tracking-tight">Analytics</h2>
          <p className="text-sm text-muted-foreground">Real data across root, agency, and user levels.</p>
        </div>
      </div>
      <AnalyticsDashboardContent data={data} />
    </div>
  );
}

// Keeps the analytics page heading visible while its report data loads.
export function AnalyticsDashboardPageSkeleton() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold leading-none tracking-tight">Analytics</h1>
        <p className="text-sm text-muted-foreground">Real data across root, agency, and user levels.</p>
      </div>
      <AnalyticsDashboardSkeleton />
    </div>
  );
}


import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@neup/components/ui/card";
import { getListings } from "@/services/listings/list";
import { getAccounts } from "@/services/accounts/id/lookup";
import { getAgencyAgentMapsByAgent } from "@/services/agencies/agent-maps/service";
import { getAccountIdFromJWT } from "@/services/neupid/check-auth-web";
import { Clock, DollarSign, CalendarCheck, Home } from "lucide-react";
import { DailySchedule } from "@/components/manage/daily-schedule";
import { requirePagePermission } from "@/services/permissions";
import { PERMISSIONS } from '@/services/permission-names';;
import { AgencyInvitationsCard } from "@/components/manage/agency-invitations-card";

async function getStats() {
    const allListings = await getListings({ includeInactive: true });
    
    const listedThisWeek = allListings.filter(p => {
        if (!p.createdAt) return false;
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        return new Date(p.createdAt) >= sevenDaysAgo;
    }).length;

    const pendingCount = allListings.filter(p => !p.isApproved).length;

    // Placeholders for future data points that are not yet tracked
    const soldThisWeek = 0;
    const meetingsThisWeek = 0;
    
    return {
        listedThisWeek,
        soldThisWeek,
        meetingsThisWeek,
        pendingCount,
    }
}

const StatCard = ({ title, value, icon, description }: { title: string, value: string | number, icon: React.ReactNode, description: string }) => {
    return (
        <Card className="management-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                    {title}
                </CardTitle>
                {icon}
            </CardHeader>
            <CardContent>
                <div className="text-2xl font-bold">{value}</div>
                <p className="text-xs text-muted-foreground">{description}</p>
            </CardContent>
        </Card>
    )
}

export default async function ManageDashboardPage() {
    await requirePagePermission(PERMISSIONS.manage.dashboardView);
    const [stats, accountId, accounts] = await Promise.all([
        getStats(),
        getAccountIdFromJWT(),
        getAccounts(),
    ]);

    const invitations = accountId
        ? (await getAgencyAgentMapsByAgent(accountId)).filter((link) => link.status === 'invited').map((link) => {
            const agency = accounts.find((account) => account.id === link.agencyId);
            return {
                id: link.id,
                agencyId: link.agencyId,
                agencyName: agency?.display_name ?? link.agencyId,
                isAdmin: link.isAdmin,
            };
        })
        : [];

    return (
        <div className="space-y-8">
            <div>
                <h2 className="text-2xl font-semibold tracking-tight">At a glance</h2>
                <p className="text-sm text-muted-foreground">
                    An overview of your real estate business.
                </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <StatCard 
                    title="Properties Listed This Week"
                    value={stats.listedThisWeek}
                    icon={<Home className="h-4 w-4 text-muted-foreground" />}
                    description="New properties added in the last 7 days."
                />
                <StatCard 
                    title="Properties Sold This Week"
                    value={stats.soldThisWeek}
                    icon={<DollarSign className="h-4 w-4 text-muted-foreground" />}
                    description="Sales completed in the last 7 days."
                />
                    <StatCard 
                    title="Total Meetings This Week"
                    value={stats.meetingsThisWeek}
                    icon={<CalendarCheck className="h-4 w-4 text-muted-foreground" />}
                    description="Scheduled client meetings this week."
                />
                <StatCard 
                    title="Pending Properties"
                    value={stats.pendingCount}
                    icon={<Clock className="h-4 w-4 text-muted-foreground" />}
                    description="Properties awaiting your approval."
                />
            </div>

            <AgencyInvitationsCard invitations={invitations} />
            
            <div>
                <h2 className="text-2xl font-semibold tracking-tight">Schedule for the day</h2>
                <p className="text-sm text-muted-foreground">
                    A list of your appointments and tasks for today. Click on a task to view client details.
                </p>
            </div>
            <DailySchedule />
        </div>
    );
}

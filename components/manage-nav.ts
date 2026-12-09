import type { ComponentType } from "react";
import {
  Banknote,
  BarChart2,
  Bell,
  Bookmark,
  CalendarCheck,
  Contact,
  Eye,
  FileBarChart,
  FileQuestion,
  FileSearch,
  Flame,
  Home,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  Lightbulb,
  LineChart,
  MapPin,
  Package,
  Plus,
  Settings,
  Star,
  UserCheck,
  UserCog,
  UserRound,
  Users,
  Activity,
  ClipboardList,
  DollarSign,
  RefreshCw,
  Swords,
} from "lucide-react";

export type ManageNavItem =
  | { type: "link"; href: string; label: string; icon: ComponentType<{ className?: string }>; external?: boolean }
  | { type: "heading"; label: string }
  | { type: "group"; label: string };

export const manageNav: ManageNavItem[] = [
  { type: "link", href: "/manage", label: "Dashboard", icon: LayoutDashboard },
  { type: "link", href: "/manage/analytics", label: "Analytics", icon: LineChart },
  { type: "link", href: "/manage/schedule", label: "Schedule", icon: CalendarCheck },
  { type: "heading", label: "Property" },
  { type: "link", href: "/manage/listings", label: "Properties", icon: Home },
  { type: "link", href: "/manage/locations", label: "Locations", icon: MapPin },
  { type: "link", href: "/manage/collections", label: "Collections", icon: Package },
  { type: "heading", label: "Leads" },
  { type: "link", href: "/manage/leads", label: "Home", icon: Home },
  { type: "link", href: "/manage/leads/add", label: "Add Lead", icon: Plus },
  { type: "link", href: "/manage/leads/my", label: "My Leads", icon: UserCheck },
  { type: "link", href: "/manage/leads/base", label: "Base Leads", icon: Flame },
  { type: "link", href: "/manage/leads/shared", label: "Shared Leads", icon: Users },
  { type: "link", href: "/manage/leads/alerts", label: "Alerts", icon: Bell },
  { type: "group", label: "Intelligence" },
  { type: "link", href: "/manage/intelligence", label: "Home", icon: BarChart2 },
  { type: "link", href: "/manage/intelligence/listings", label: "Listings", icon: ClipboardList },
  { type: "link", href: "/manage/intelligence/updates", label: "Updates", icon: RefreshCw },
  { type: "link", href: "/manage/intelligence/criterias", label: "Criteria", icon: Bell },
  { type: "group", label: "Competitors" },
  { type: "link", href: "/manage/competitors", label: "Home", icon: Swords },
  { type: "link", href: "/manage/competitors/listings", label: "Listings", icon: Home },
  { type: "link", href: "/manage/competitors/sales", label: "Sales", icon: DollarSign },
  { type: "link", href: "/manage/competitors/activity", label: "Activity", icon: Activity },
  { type: "heading", label: "CRM" },
  { type: "link", href: "/manage/inquiries", label: "Inquiries", icon: FileQuestion },
  { type: "link", href: "/manage/saved", label: "Saved Properties", icon: Bookmark },
  { type: "link", href: "/manage/requests", label: "Property Requests", icon: FileSearch },
  { type: "link", href: "/manage/sales-requests", label: "Sales Request", icon: Landmark },
  { type: "link", href: "/manage/visit-requests", label: "Visit Request", icon: CalendarCheck },
  { type: "link", href: "/manage/mortgage-requests", label: "Mortgage Request", icon: Banknote },
  { type: "link", href: "https://neupgroup.com/sites/contact", label: "Contact", icon: Contact, external: true },
  { type: "heading", label: "About" },
  { type: "link", href: "/manage/reviews", label: "Reviews", icon: Star },
  { type: "link", href: "/manage/notifications", label: "Notifications", icon: Bell },
  { type: "heading", label: "Content" },
  { type: "link", href: "/manage/market-insights", label: "Market Insights", icon: Lightbulb },
  { type: "link", href: "/manage/competition", label: "Competition", icon: Eye },
  { type: "heading", label: "Management" },
  { type: "link", href: "/profile", label: "Profile", icon: UserRound },
  { type: "link", href: "/manage/customization", label: "Customization", icon: Settings },
  { type: "link", href: "/manage/report", label: "Report", icon: FileBarChart },
  { type: "link", href: "/manage/search/cache", label: "Search Cache", icon: FileSearch },
  { type: "link", href: "/manage/team", label: "Team", icon: Users },
  { type: "link", href: "/manage/accounts", label: "Users", icon: UserCog },
  { type: "link", href: "/manage/settings", label: "Settings", icon: Settings },
  { type: "link", href: "/manage/support", label: "Support", icon: LifeBuoy },
];

export function normalizePathname(pathname: string) {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

export function getLongestMatchingManageNavHref(pathname: string) {
  const normalizedPathname = normalizePathname(pathname);

  return manageNav
    .filter((item): item is Extract<ManageNavItem, { type: "link" }> => item.type === "link")
    .map((item) => item.href)
    .filter((href) => {
      if (normalizedPathname === href) return true;
      return normalizedPathname.startsWith(`${href}/`);
    })
    .sort((a, b) => b.length - a.length)[0];
}

export function appendWorkingProfile(href: string, workingProfile?: string | null) {
  if (!workingProfile) return href;

  const url = new URL(href, "http://local");
  url.searchParams.set("workingProfile", workingProfile);
  return url.origin === "http://local" ? `${url.pathname}${url.search}` : url.toString();
}

// Keep the active project on client-side management redirects.
export function appendCurrentProjectParamV1(href: string) {
  if (typeof window === 'undefined') return href;
  const projectId = new URLSearchParams(window.location.search).get('project')?.trim();
  if (!projectId) return href;

  const url = new URL(href, "http://local");
  url.searchParams.set("project", projectId);
  return url.origin === "http://local" ? `${url.pathname}${url.search}${url.hash}` : url.toString();
}

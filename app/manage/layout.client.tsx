'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Menu } from 'lucide-react';
import { manageNav } from '@/components/manage-nav';
import { appendWorkingProfileV1, getLongestMatchingManageNavHrefV1 } from '@/components/logic/ManageNavSelection.v1';

type ManageLayoutClientProps = {
  children: React.ReactNode;
  profile: { displayName: string | null; displayImage: string | null; neupId: string | null; workingProfile: string | null };
  permissions: Record<string, boolean>;
};

// Render the same permission-filtered navigation for desktop and mobile.
function ManageNavigation({ permissions, workingProfile, pathname }: {
  permissions: Record<string, boolean>;
  workingProfile: string | null;
  pathname: string;
}) {
  const visibleItems = manageNav.filter(item => item.type !== 'link' || permissions[item.href] !== false);
  const activeHref = getLongestMatchingManageNavHrefV1(pathname, visibleItems);

  return (
    <nav aria-label="Management" className="space-y-1 py-4">
      {visibleItems.map((item, index) => {
        if (item.type === 'heading' || item.type === 'group') {
          return <p key={`${item.type}-${index}`} className={`px-3 pt-4 text-xs font-semibold uppercase text-muted-foreground ${item.type === 'group' ? 'text-primary' : ''}`}>{item.label}</p>;
        }
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.external ? item.href : appendWorkingProfileV1(item.href, workingProfile)}
            target={item.external ? '_blank' : undefined}
            rel={item.external ? 'noopener noreferrer' : undefined}
            aria-current={!item.external && activeHref === item.href ? 'page' : undefined}
            onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}
            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted ${!item.external && activeHref === item.href ? 'bg-primary/15 font-semibold text-primary' : ''}`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

// Render management as a full-width workspace with its own navigation shell.
export function ManageLayoutClient({ children, profile, permissions }: ManageLayoutClientProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectId = searchParams.get('project')?.trim() || null;
  const manageHref = projectId ? `/manage?project=${encodeURIComponent(projectId)}` : '/manage';
  const navigation = <ManageNavigation permissions={permissions} workingProfile={profile.workingProfile} pathname={pathname} />;

  // Preserve the selected project across management navigation and keep shell-home links in management.
  function handleProjectNavigation(event: React.MouseEvent<HTMLDivElement>) {
    if (!projectId || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest('a[href]');
    if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank' || anchor.hasAttribute('download')) return;

    const destination = new URL(anchor.href, window.location.href);
    if (destination.origin !== window.location.origin) return;
    if (!destination.pathname.startsWith('/manage') && destination.pathname !== '/home' && destination.pathname !== '/search') return;

    if (destination.pathname === '/home' || destination.pathname === '/search') {
      destination.pathname = '/manage';
      destination.search = '';
    }
    destination.searchParams.set('project', projectId);
    event.preventDefault();
    router.push(`${destination.pathname}${destination.search}${destination.hash}`);
  }

  return (
    <div onClickCapture={handleProjectNavigation} className="min-h-screen w-full bg-background text-foreground">
      <header className="fixed inset-x-0 top-0 z-50 flex h-16 items-center gap-4 border-b bg-background px-4 shadow-lg md:px-6">
        <Link href={manageHref} className="flex min-w-0 items-center gap-2">
          <Image src="https://cdn.neupgroup.com/neupestate/logo.png" alt="Neup.Estate" width={32} height={32} unoptimized />
          <span className="font-headline text-lg font-bold">Management</span>
        </Link>
        <Link href={profile.neupId?.trim() ? `/@${encodeURIComponent(profile.neupId.trim())}` : '/profile'} className="ml-auto flex min-w-0 items-center gap-3 rounded-full px-2 py-1 text-left hover:bg-muted" aria-label="Open profile">
          <span className="min-w-0">
            <span className="block max-w-40 truncate text-sm font-medium">{profile.displayName ?? 'User'}</span>
            {profile.neupId?.trim() && <span className="block max-w-40 truncate text-xs text-muted-foreground">@{profile.neupId.trim()}</span>}
          </span>
          {profile.displayImage ? <Image src={profile.displayImage} alt="" width={36} height={36} unoptimized className="h-9 w-9 shrink-0 rounded-full object-cover" /> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{(profile.displayName ?? 'U').slice(0, 1).toUpperCase()}</span>}
        </Link>
        <details key={pathname} className="relative md:hidden">
          <summary aria-label="Management menu" className="cursor-pointer list-none rounded-lg p-2 hover:bg-muted"><Menu className="h-5 w-5" /></summary>
          <div className="absolute right-0 top-12 max-h-[calc(100dvh-5rem)] w-72 overflow-y-auto rounded-lg border bg-background px-4 shadow-lg">{navigation}</div>
        </details>
      </header>
      <aside className="manage-sidebar-scrollbar fixed bottom-0 left-0 top-16 z-40 hidden w-64 overflow-y-auto border-r bg-background px-4 md:block" aria-label="Management navigation">
        {navigation}
      </aside>
      <main id="main-content" className="management-content min-h-screen w-full pb-8 pt-20 md:ml-64 md:w-[calc(100%-16rem)] md:pt-16" tabIndex={-1}>
        <div className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-6 lg:px-8">
          {children}
        </div>
      </main>
    </div>
  );
}

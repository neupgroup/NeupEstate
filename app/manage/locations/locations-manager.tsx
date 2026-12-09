'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { FilePlus2 } from 'lucide-react';
import { Button } from '@neup/components/ui/button';
import { Input } from '@neup/components/ui/input';
import { Card, CardContent } from '@neup/components/ui/card';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';

// Renders location search, creation, and grouped location cards.
export function LocationsManager({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [areaSearch, setAreaSearch] = useState(searchParams.get('area') ?? '');

  // Applies the area search and resets pagination to its first page.
  function searchAreas(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams(searchParams.toString());
    const query = areaSearch.trim();
    if (query) params.set('area', query);
    else params.delete('area');
    params.delete('page');
    const queryString = params.toString();
    router.push(queryString ? `${pathname}?${queryString}` : pathname);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Locations</h1>
        <p className="mt-1 text-sm text-muted-foreground">Add and maintain the location hierarchy.</p>
      </div>
      <Card className="management-card">
        <CardContent className="pt-6">
          <form onSubmit={searchAreas} className="flex flex-col gap-2 sm:flex-row">
            <Input
              type="search"
              value={areaSearch}
              onChange={(event) => setAreaSearch(event.target.value)}
              placeholder="Search areas by name, type, or postal code"
              aria-label="Search locations by name, type, or postal code"
            />
            <Button htmlType="submit" type="outlined">Search</Button>
          </form>
        </CardContent>
      </Card>
      <CardGroup>
        <CardGroupItem className="overflow-hidden p-0">
          <Link href="/manage/locations/new" className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/20">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-border bg-background transition-colors group-hover:border-primary">
              <FilePlus2 className="h-6 w-6 text-muted-foreground transition-colors group-hover:text-primary" />
            </span>
            <span className="min-w-0 flex-1 space-y-1">
              <span className="block text-sm font-semibold leading-snug transition-colors group-hover:text-primary">Create new location</span>
              <span className="block text-xs text-muted-foreground">Add a location and optionally choose its parent</span>
            </span>
          </Link>
        </CardGroupItem>
      </CardGroup>
      {children}
    </div>
  );
}

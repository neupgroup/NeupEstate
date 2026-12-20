'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { parseListingSlugId } from '@/services/listings/slug';
import { makeAppPath } from '@neup/core/appconfig';

type ListingViewResponse = { success?: boolean; result?: { id?: string }; error?: { description?: string } };

// Create a listing activity and report cumulative foreground time for this visit.
export function ListingViewTracker() {
  const pathname = usePathname();
  const routeValue = pathname.startsWith('/listings/') ? pathname.split('/')[2] : '';
  const listingSlug = routeValue && parseListingSlugId(routeValue) ? routeValue : '';

  useEffect(() => {
    if (!listingSlug) return;

    let activityId = '';
    let activeFor = 0;
    let activeSince: number | null = document.visibilityState === 'visible' ? Date.now() : null;
    let disposed = false;
    let sending = Promise.resolve();

    // Persist the current cumulative duration without sending regressed values.
    const updateDuration = () => {
      if (!activityId || activeFor <= 0) return;
      const id = activityId;
      const duration = Math.floor(activeFor);
      sending = sending.then(async () => {
        await fetch(makeAppPath('/bridge/api.v1/activities'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ activity: id, activeFor: duration }),
          keepalive: true,
        });
      }).catch(() => {});
    };

    // Add visible foreground time since the last visibility transition.
    const flushActiveTime = () => {
      if (activeSince === null) return;
      activeFor += Date.now() - activeSince;
      activeSince = Date.now();
    };

    // Pause or resume duration measurement when the page visibility changes.
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushActiveTime();
        activeSince = null;
        updateDuration();
      } else if (activeSince === null) {
        activeSince = Date.now();
      }
    };

    void fetch(makeAppPath('/bridge/api.v1/activities'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activity: 'estate.listings.view', details: { slug: listingSlug } }),
    }).then(async (response) => {
      const body = await response.json() as ListingViewResponse;
      if (!response.ok || body.success !== true || !body.result?.id || disposed) return;
      activityId = body.result.id;
      if (activeFor > 0) updateDuration();
    }).catch(() => {});

    const interval = window.setInterval(() => {
      flushActiveTime();
      updateDuration();
    }, 20_000);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      disposed = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      flushActiveTime();
      updateDuration();
    };
  }, [listingSlug]);

  return null;
}

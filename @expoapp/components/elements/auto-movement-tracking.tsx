import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
import { startMovementTracking } from '@/services/movement-tracking';

// Start background movement collection after the signed-in profile is restored at app launch.
export function AutoMovementTracking() {
  const { authenticated, loading, profile } = useAuthSession();
  const accountId = profile?.accountId;
  const isTrackableAccount = authenticated && profile?.accountType?.toLowerCase() !== 'guest';

  useEffect(() => {
    if (Platform.OS === 'web' || loading || !isTrackableAccount || !accountId) return;
    void startMovementTracking(accountId).catch((error) => {
      console.warn('[movement] Unable to start background location tracking at app launch.', error);
    });
  }, [accountId, isTrackableAccount, loading]);

  return null;
}

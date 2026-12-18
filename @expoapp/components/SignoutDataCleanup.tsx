import { useEffect, useRef } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
import { estateDatabase } from '@neup/core/database/estate';
import { stopMovementTracking } from '@/services/movement-tracking';

/** Removes locally cached account data after an authenticated session ends. */
export function SignoutDataCleanup() {
  const { authenticated } = useAuthSession();
  const wasAuthenticated = useRef(false);

  useEffect(() => {
    if (authenticated) {
      wasAuthenticated.current = true;
      return;
    }

    if (!wasAuthenticated.current) return;
    wasAuthenticated.current = false;

    void stopMovementTracking().catch((error) => console.warn('[movement] Unable to stop tracking after sign-out.', error));
    void SecureStore.deleteItemAsync('account.workingProfileId').catch(() => undefined);

    estateDatabase.withTransactionSync(() => {
      estateDatabase.execSync('DELETE FROM properties; DELETE FROM referrals; DELETE FROM accounts; DELETE FROM activities; DELETE FROM movement_history;');
    });

    if (FileSystem.documentDirectory) {
      void FileSystem.deleteAsync(`${FileSystem.documentDirectory}accounts/`, { idempotent: true })
        .catch((error) => {});
    }
  }, [authenticated]);

  return null;
}

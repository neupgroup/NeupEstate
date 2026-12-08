import { useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
import * as SecureStore from 'expo-secure-store';
import { runApi } from '@neup/core/infrastructure/api';
import { Text } from '@neup/components/ui/text';
import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { PageHeader } from '@/components/elements/page-header';
import { BaseIcon } from '@/components/elements/base-icon';
import theme from '@base/theme.json';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

type SwitchableAccount = {
  id: string;
  name: string;
  image: string | null;
  type: string;
};

type SwitchableAccountsResponse = {
  success?: boolean;
  account?: SwitchableAccount;
  agencies?: SwitchableAccount[];
  error?: string | { description?: string };
};

type AccountProfileResponse = {
  success?: boolean;
  profile?: { id: string; name: string; image: string | null; type: string };
  agencies?: Array<{ id: string; name: string; image: string | null }>;
  error?: string;
};

// Resolve the Estate API origin and preserve the configured deployment base path.
function getApiBase() {
  const path = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  return { origin: new URL(path).origin, path };
}

// Read the account ID claim from the already-held auth token for the legacy API fallback.
function getAccountIdFromToken(token: string): string | null {
  const payload = token.split('.')[1];
  const decodeBase64 = (globalThis as { atob?: (encoded: string) => string }).atob;
  if (!payload || typeof decodeBase64 !== 'function') return null;

  try {
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = decodeBase64(normalized + '='.repeat((4 - normalized.length % 4) % 4));
    const accountId = (JSON.parse(decoded) as { aid?: unknown }).aid;
    return typeof accountId === 'string' && accountId.trim() ? accountId.trim() : null;
  } catch {
    return null;
  }
}

// Read a profile through the existing public account endpoint when the switchable endpoint is not deployed yet.
async function loadAccountProfileFallback(apiBase: ReturnType<typeof getApiBase>, token: string): Promise<{
  account: SwitchableAccount;
  agencies: SwitchableAccount[];
} | null> {
  const accountId = getAccountIdFromToken(token);
  if (!accountId) return null;

  const response = await runApi<AccountProfileResponse>({
    baseUrl: apiBase.origin,
    path: `${apiBase.path}/bridge/api.v1/accounts/${encodeURIComponent(accountId)}`,
    headers: { 'x-auth': token },
  });
  if (!response.ok || response.body?.success !== true || !response.body.profile) return null;

  return {
    account: response.body.profile,
    agencies: (response.body.agencies ?? []).map((agency) => ({ ...agency, type: 'Agency' })),
  };
}

// Load the signed-in account and its agency profiles available for switching.
export default function SwitchAccountPage() {
  const router = useRouter();
  const params = useLocalSearchParams<{ account?: string | string[] }>();
  const { token, authenticated, loading: authLoading } = useAuthSession();
  const [account, setAccount] = useState<SwitchableAccount | null>(null);
  const [agencies, setAgencies] = useState<SwitchableAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const selectedAccount = Array.isArray(params.account) ? params.account[0] : params.account;

  useEffect(() => {
    let active = true;
    setAccount(null);
    setAgencies([]);
    setError(null);

    if (authLoading) {
      setLoading(true);
      return () => { active = false; };
    }
    if (!authenticated || !token) {
      setLoading(false);
      setError('Sign in to view the accounts available to you.');
      return () => { active = false; };
    }

    setLoading(true);
    void (async () => {
      try {
        const apiBase = getApiBase();
        const response = await runApi<SwitchableAccountsResponse>({
          baseUrl: apiBase.origin,
          path: `${apiBase.path}/bridge/api.v1/accounts/switchable`,
          headers: { 'x-auth': token },
        });
        if (!response.ok || response.body?.success !== true || !response.body.account) {
          const error = response.body?.error;
          if (response.status === 404 && error === 'Account not found.') {
            const fallback = await loadAccountProfileFallback(apiBase, token);
            if (active && fallback) {
              setAccount(fallback.account);
              setAgencies(fallback.agencies);
              return;
            }
          }
          throw new Error(typeof error === 'string' ? error : error?.description || 'Unable to load your signed-in account.');
        }

        if (active) {
          setAccount(response.body.account);
          setAgencies((response.body.agencies ?? []).filter((agency) => Boolean(agency.id)));
        }
      } catch (requestError) {
        console.error('[switch] Failed to load switchable accounts.', requestError);
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load accounts.');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => { active = false; };
  }, [authLoading, authenticated, token]);

  const signedInAccountId = account?.id ?? '';
  const accountQuery = useMemo(() => {
    const query = { ...params } as Record<string, string | string[]>;
    delete query.account;
    return query;
  }, [params]);

  // Update the selected account in the route while preserving other query context.
  async function selectAccount(accountId?: string) {
    if (accountId && accountId !== signedInAccountId) await SecureStore.setItemAsync('account.workingProfileId', accountId);
    else await SecureStore.deleteItemAsync('account.workingProfileId');
    router.replace({ pathname: '/switch', params: { ...accountQuery, ...(accountId ? { account: accountId } : {}) } });
  }

  const isSignedInAccountSelected = !selectedAccount || selectedAccount === signedInAccountId;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content}>
        <PageHeader onBack={() => router.back()} />
        <Text name="title" style={styles.title}>Switch Account</Text>
        <Text name="regular" style={styles.description}>Choose your account or an agency profile you can access.</Text>

        <View style={styles.section}>
          <Text name="title2" style={styles.sectionTitle}>Signed-in Account</Text>
          <Text name="regular" style={styles.sectionDescription}>The account currently logged in.</Text>
          {loading ? <AccountLoadingSkeleton /> : account ? (
            <AccountRow
              name={account.name || 'Signed-in account'}
              type={account.type || 'Account'}
              id={account.id}
              image={account.image}
              selected={isSignedInAccountSelected}
              onPress={() => selectAccount()}
            />
          ) : null}
        </View>

        <View style={styles.section}>
          <Text name="title2" style={styles.sectionTitle}>Agencies You Can Access</Text>
          <Text name="regular" style={styles.sectionDescription}>Agency profiles available to this account.</Text>
          {loading ? <AccountLoadingSkeleton /> : agencies.length ? agencies.map((agency) => (
            <AccountRow
              key={agency.id}
              name={agency.name || agency.id}
              type={agency.type || 'Agency'}
              id={agency.id}
              image={agency.image}
              selected={selectedAccount === agency.id}
              onPress={() => selectAccount(agency.id)}
            />
          )) : !error ? <Text name="regular" style={styles.empty}>No agency profiles are available.</Text> : null}
        </View>

        {error ? <Text name="propertyError" style={styles.error}>{error}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

// Render one selectable account profile with its identity and current selection.
function AccountRow({ name, type, id, image, selected, onPress }: {
  name: string;
  type: string;
  id: string;
  image: string | null;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.accountRow, selected && styles.selectedRow]}
      activeOpacity={0.8}
      onPress={onPress}
    >
      <View style={styles.avatar}>
        {image ? <Image source={{ uri: image }} style={styles.avatarImage} /> : <BaseIcon name="home" size={20} color="#71817b" />}
      </View>
      <View style={styles.accountCopy}>
        <Text name="title3" numberOfLines={1} style={styles.accountName}>{name}</Text>
        <Text name="caption" numberOfLines={1} style={styles.accountMeta}>{type} · {id}</Text>
      </View>
      {selected ? <Text name="title3" style={styles.selectedMark}>✓</Text> : <BaseIcon name="arrow-left" rotation={180} size={16} color="#9aa6a2" />}
    </TouchableOpacity>
  );
}

// Show an account-shaped skeleton while account and profile requests are loading.
function AccountLoadingSkeleton() {
  return <View style={styles.accountSkeleton}><View style={styles.skeletonAvatar} /><View style={styles.skeletonCopy}><View style={styles.skeletonName} /><View style={styles.skeletonMeta} /></View><View style={styles.skeletonAction} /></View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#ffffff' },
  content: { paddingBottom: theme.spacing.space35 },
  title: { marginHorizontal: theme.spacing.space20, color: '#173d35' },
  description: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.headingDescriptionGap, color: '#71817b' },
  section: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.space24 },
  sectionTitle: { color: '#173d35' },
  sectionDescription: { marginTop: theme.spacing.space4, marginBottom: theme.spacing.space10, color: '#71817b' },
  accountRow: { minHeight: 76, marginBottom: theme.spacing.space8, paddingHorizontal: theme.spacing.space14, paddingVertical: theme.spacing.space12, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 16 },
  selectedRow: { backgroundColor: '#f0f6ec', borderColor: '#b7c9ae' },
  avatar: { width: 44, height: 44, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f0f3f1' },
  avatarImage: { width: '100%', height: '100%' },
  accountCopy: { flex: 1, minWidth: 0 },
  accountName: { color: '#173d35' },
  accountMeta: { marginTop: theme.spacing.space3, color: '#71817b' },
  selectedMark: { color: '#35644d' },
  accountSkeleton: { minHeight: 76, marginBottom: theme.spacing.space8, paddingHorizontal: theme.spacing.space14, paddingVertical: theme.spacing.space12, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 16 },
  skeletonAvatar: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#e8edeb' },
  skeletonCopy: { flex: 1, gap: theme.spacing.space8 },
  skeletonName: { height: 13, width: '58%', borderRadius: 7, backgroundColor: '#e8edeb' },
  skeletonMeta: { height: 10, width: '78%', borderRadius: 6, backgroundColor: '#f0f3f1' },
  skeletonAction: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#f0f3f1' },
  empty: { paddingVertical: theme.spacing.space14, color: '#71817b' },
  error: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.space20 },
});

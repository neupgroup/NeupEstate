import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '@neup/components/ui/text';
import { Button } from '@neup/components/ui/button';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { runApi } from '@neup/core/infrastructure/api';
import { getAuthAccountToken } from '@neup/core/auth/session';
import { CollectionEditLoadingSkeleton } from '@/components/elements/collection-loading-card';
import theme from '@base/theme.json';
import { useAppTheme } from '@/components/theme/AppThemeProvider';

const API_BASE_URL = 'https://neupgroup.com/estate';
const accessValues = ['unlisted', 'public', 'private'] as const;
type Access = (typeof accessValues)[number];
type Collection = { id: string; title: string; access: Access };

// Edit the collection title and visibility metadata.
export default function EditCollectionPage() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const { id } = useLocalSearchParams<{ id: string }>();
  const [token, setToken] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [access, setAccess] = useState<Access>('private');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadCollection = useCallback(async () => {
    const authToken = token ?? await getAuthAccountToken();
    setToken(authToken);
    if (!authToken || !id) { setLoading(false); return; }
    const response = await runApi<{ success?: boolean; data?: Collection; error?: string }>({ baseUrl: API_BASE_URL, path: `/bridge/api.v1/listings/collections/${encodeURIComponent(id)}`, headers: { 'x-auth': authToken } });
    if (response.ok && response.body?.success && response.body.data) { setTitle(response.body.data.title); setAccess(response.body.data.access); }
    else setError(response.body?.error || 'Unable to load collection details.');
    setLoading(false);
  }, [id, token]);

  useEffect(() => { void loadCollection(); }, [loadCollection]);

  async function saveCollection() {
    if (!token || !id || !title.trim()) { setError('Enter a collection title and sign in.'); return; }
    setSaving(true); setError('');
    const response = await runApi<{ success?: boolean; error?: string }>({ baseUrl: API_BASE_URL, path: `/bridge/api.v1/listings/collections/${encodeURIComponent(id)}`, method: 'PATCH', headers: { 'x-auth': token }, body: { title: title.trim(), access } });
    setSaving(false);
    if (!response.ok || !response.body?.success) { setError(response.body?.error || 'Unable to save collection details.'); return; }
    router.replace(`/properties/collections/${id}`);
  }

  return <View style={[s.page, { backgroundColor: colors.background }]}><HeaderFloating scrollY={scrollY} headerHeight={headerHeight}><View style={s.floatingHeaderContent}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={s.floatingBack}><BaseIcon name="arrow-left-bold" size={20} color={colors.text} /></TouchableOpacity><Text name="title2" size={20} lineHeight={27} numberOfLines={1}>Edit collection</Text></View></HeaderFloating><Animated.ScrollView contentContainerStyle={s.pageContent} onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })} scrollEventThrottle={16}><HeaderStatic onHeightChange={setHeaderHeight} style={s.staticHeader}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={s.staticBack}><BaseIcon name="arrow-left" size={18} color={colors.text} /><Text name="regular" style={{ color: colors.text }}>Back</Text></TouchableOpacity>
      <Text name="title">Edit collection</Text><Text name="regular" style={s.subtitle}>Update the title and who can access this collection.</Text>
    </HeaderStatic><View style={s.content}>{loading ? <CollectionEditLoadingSkeleton /> : <><Text name="title3" style={s.label}>Title</Text><TextInput value={title} onChangeText={setTitle} placeholder="Collection title" placeholderTextColor="#87958f" style={s.input} maxLength={120} /><Text name="title3" style={s.label}>Visibility</Text><View style={s.options}>{accessValues.map((value) => <Button key={value} variant={access === value ? 'tinted' : 'outlined'} accessibilityState={{ selected: access === value }} style={s.option} onPress={() => setAccess(value)}><Text name="caption" style={access === value ? s.selectedText : s.optionText}>{value[0].toUpperCase() + value.slice(1)}</Text></Button>)}</View></>}{Boolean(error) && <Text name="propertyError" style={s.note}>{error}</Text>}{!loading && <Button variant="solid" style={s.submit} disabled={saving} onPress={() => void saveCollection()}><Text name="title3" style={s.submitText}>{saving ? 'Saving…' : 'Save changes'}</Text></Button>}</View></Animated.ScrollView></View>;
}

const s = StyleSheet.create({ page: { flex: 1, backgroundColor: '#fff' }, content: { paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space40 }, subtitle: { color: '#71817b', marginTop: theme.spacing.headingDescriptionGap }, label: { color: '#173d35', marginTop: theme.spacing.space25, marginBottom: theme.spacing.space8 }, input: { minHeight: 50, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 12, paddingHorizontal: theme.spacing.space13, color: '#173d35' }, options: { flexDirection: 'row', gap: theme.spacing.space8 }, option: { borderRadius: 999, borderWidth: 1, borderColor: '#d7e1dc', paddingHorizontal: theme.spacing.space14, paddingVertical: theme.spacing.space10 }, optionText: { color: '#71817b' }, selectedText: { color: '#42604b', fontWeight: '800' }, note: { color: '#71817b', marginTop: theme.spacing.space20 }, submit: { marginTop: theme.spacing.space25, padding: theme.spacing.space15, alignItems: 'center', borderRadius: 13, backgroundColor: '#173d35' }, submitText: { color: '#d8f36a' } , staticHeader: { paddingBottom: theme.spacing.space8 }, staticBack: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, floatingHeaderContent: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space2 }, floatingBack: { width: 24, height: 44, justifyContent: 'center' }, pageContent: { paddingBottom: theme.spacing.space40 } });

import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '@neup/components/ui/text';
import { Button } from '@neup/components/ui/button';
import { PageHeader } from '@/components/elements/page-header';
import { runApi } from '@neup/core/infrastructure/api';
import { getAuthAccountToken } from '@neup/core/auth/session';
import theme from '@base/theme.json';

const API_BASE_URL = 'https://neupgroup.com/estate';
const accessValues = ['unlisted', 'public', 'private'] as const;

// Create a collection after requesting only its name and access level.
export default function NewCollectionPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [access, setAccess] = useState<(typeof accessValues)[number]>('unlisted');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function createCollection() {
    const token = await getAuthAccountToken();
    if (!token || !title.trim()) { setError('Enter a collection name and sign in.'); return; }
    setSaving(true); setError('');
    const response = await runApi<{ success?: boolean; data?: { id: string }; error?: string }>({ baseUrl: API_BASE_URL, path: '/bridge/api.v1/listings/collections', method: 'POST', headers: { 'x-auth': token }, body: { title: title.trim(), access } });
    setSaving(false);
    if (!response.ok || !response.body?.success || !response.body.data?.id) { setError(response.body?.error || 'Unable to create the collection.'); return; }
    router.replace(`/properties/collections/${response.body.data.id}`);
  }
  return <View style={s.page}><PageHeader onBack={() => router.back()} /><View style={s.content}><Text name="title">New collection</Text><Text name="regular" style={s.subtitle}>Choose a name and who can access it.</Text><Text name="title3" style={s.label}>Name</Text><TextInput value={title} onChangeText={setTitle} placeholder="Collection name" placeholderTextColor="#87958f" style={s.input} maxLength={120} /><Text name="title3" style={s.label}>Access</Text><View style={s.options}>{accessValues.map((value) => <Button key={value} variant={access === value ? 'tinted' : 'outlined'} accessibilityState={{ selected: access === value }} style={s.option} onPress={() => setAccess(value)}><Text name="caption" style={access === value ? s.selectedOptionText : s.optionText}>{value[0].toUpperCase() + value.slice(1)}</Text></Button>)}</View>{Boolean(error) && <Text name="propertyError" style={s.error}>{error}</Text>}<Button variant="solid" style={s.submit} disabled={saving} onPress={() => void createCollection()}><Text name="title3" style={s.submitText}>{saving ? 'Creating…' : 'Create collection'}</Text></Button></View></View>;
}

const s = StyleSheet.create({ page: { flex: 1, backgroundColor: '#fff' }, content: { paddingHorizontal: theme.spacing.space20 }, subtitle: { color: '#71817b', marginTop: theme.spacing.headingDescriptionGap }, label: { color: '#173d35', marginTop: theme.spacing.space25, marginBottom: theme.spacing.space8 }, input: { minHeight: 50, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 12, paddingHorizontal: theme.spacing.space13, color: '#173d35' }, options: { flexDirection: 'row', gap: theme.spacing.space8 }, option: { borderRadius: 999, borderWidth: 1, borderColor: '#d7e1dc', paddingHorizontal: theme.spacing.space14, paddingVertical: theme.spacing.space10 }, optionText: { color: '#71817b' }, selectedOptionText: { color: '#42604b', fontWeight: '800' }, error: { marginTop: theme.spacing.space12 }, submit: { marginTop: theme.spacing.space25, padding: theme.spacing.space15, alignItems: 'center', borderRadius: 13, backgroundColor: '#173d35' }, submitText: { color: '#d8f36a' } });

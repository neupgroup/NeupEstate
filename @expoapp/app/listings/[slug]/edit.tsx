import { useEffect, useRef, useState } from 'react';
import { Alert, ActivityIndicator, Animated, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useUserInfo } from '@neup/auth/auth';
import { AppButton as Button } from '@/components/elements/app-button';
import { Text } from '@neup/components/ui/text';
import { HeaderFloating } from '@neup/components/ui/header';
import { getListing, submitListingEdit } from '@/data/listings';

type ListingEditForm = { title: string; description: string; purpose: string; category: string; price: string; currency: string; basis: string };

const EMPTY_FORM: ListingEditForm = { title: '', description: '', purpose: 'Sale', category: '', price: '', currency: 'NPR', basis: 'total' };

// Convert listing API values into editable text fields.
function listingToEditForm(listing: Record<string, any>): ListingEditForm {
  const price = listing.price && typeof listing.price === 'object' ? listing.price : {};
  return {
    title: String(listing.title ?? ''),
    description: String(listing.description ?? ''),
    purpose: String(listing.purpose ?? 'Sale'),
    category: String(listing.category ?? listing.type ?? ''),
    price: String(price.amount ?? listing.priceListed ?? ''),
    currency: String(price.currency ?? listing.priceCurrency ?? 'NPR'),
    basis: String(price.basis ?? listing.priceBasis ?? 'total'),
  };
}

// Render a labeled text input for one listing field.
function EditField({ label, value, onChangeText, multiline, keyboardType }: { label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean; keyboardType?: 'default' | 'decimal-pad' }) {
  return <View style={styles.field}>
    <Text name="title3" style={styles.label}>{label}</Text>
    <TextInput value={value} onChangeText={onChangeText} multiline={multiline} keyboardType={keyboardType} textAlignVertical={multiline ? 'top' : 'center'} style={[styles.input, multiline && styles.multiline]} placeholder={`Enter ${label.toLowerCase()}`} placeholderTextColor="#899792" />
  </View>;
}

export default function EditListing() {
  const router = useRouter();
  const user = useUserInfo();
  const params = useLocalSearchParams<{ slug: string | string[] }>();
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug ?? '';
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const scrollY = useRef(new Animated.Value(0)).current;

  // Load the canonical listing fields before allowing edits.
  useEffect(() => {
    let active = true;
    void getListing(slug, 'title,description,purpose,category,type,price,priceBasis,priceCurrency').then((response) => {
      const listing = response.body?.listing ?? response.body?.property;
      if (!active) return;
      if (!response.ok || !listing) throw new Error('Unable to load this listing.');
      setForm(listingToEditForm(listing));
    }).catch((error) => {
      if (active) setLoadError(error instanceof Error ? error.message : 'Unable to load this listing.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [slug]);

  // Save the edited listing as a review request.
  async function saveChanges() {
    const accountId = user.isAuthenticated ? String(user.account.id) : '';
    const amount = Number(form.price);
    if (!slug || !accountId) {
      Alert.alert('Sign in required', 'Sign in to edit this listing.');
      return;
    }
    if (!form.title.trim() || !form.category.trim() || !Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Check listing details', 'Add a title, property type, and a price greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await submitListingEdit(slug, accountId, {
        title: form.title.trim(),
        description: form.description.trim(),
        purpose: form.purpose.trim(),
        category: form.category.trim(),
        pricing: { listed: amount, priceCurrency: form.currency.trim() || 'NPR', basis: form.basis.trim() || 'total' },
      });
      Alert.alert('Changes submitted', 'Your listing changes are waiting for review.', [{ text: 'Done', onPress: () => router.back() }]);
    } catch (error) {
      Alert.alert('Could not save changes', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return <SafeAreaView style={styles.page} edges={['top']}>
    <StatusBar style="dark" />
    <HeaderFloating scrollY={scrollY} headerHeight={0}><Text name="title2">Edit Listing</Text></HeaderFloating>
    <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Animated.ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })} scrollEventThrottle={16}>
        <Button variant="outlined" style={styles.backButton} onPress={() => router.back()}><Text name="title3">‹ Back</Text></Button>
        <Text name="pageTitle" style={styles.title}>Edit listing information</Text>
        <Text name="regular" style={styles.subtitle}>Submitted changes will be reviewed before they appear on the listing.</Text>
        <View style={styles.card}>
          {loading ? <ActivityIndicator color="#557d54" /> : loadError ? <Text name="regular">{loadError}</Text> : <>
            <EditField label="Title" value={form.title} onChangeText={(title) => setForm((current) => ({ ...current, title }))} />
            <EditField label="Description" value={form.description} multiline onChangeText={(description) => setForm((current) => ({ ...current, description }))} />
            <EditField label="Purpose" value={form.purpose} onChangeText={(purpose) => setForm((current) => ({ ...current, purpose }))} />
            <EditField label="Property type" value={form.category} onChangeText={(category) => setForm((current) => ({ ...current, category }))} />
            <EditField label="Price" value={form.price} keyboardType="decimal-pad" onChangeText={(price) => setForm((current) => ({ ...current, price }))} />
            <View style={styles.inlineFields}>
              <EditField label="Currency" value={form.currency} onChangeText={(currency) => setForm((current) => ({ ...current, currency }))} />
              <EditField label="Price basis" value={form.basis} onChangeText={(basis) => setForm((current) => ({ ...current, basis }))} />
            </View>
            <Button variant="solid" style={styles.saveButton} disabled={saving} onPress={() => void saveChanges()}>{saving ? <ActivityIndicator color="#d8f36a" /> : <Text name="title3" color="#d8f36a">Submit changes for review</Text>}</Button>
          </>}
        </View>
      </Animated.ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#fff' },
  keyboard: { flex: 1 },
  content: { padding: 20, paddingBottom: 40, gap: 16 },
  backButton: { alignSelf: 'flex-start' },
  title: { color: '#173d35' },
  subtitle: { color: '#70817c', lineHeight: 21 },
  card: { borderWidth: 1, borderColor: '#e5e9e2', borderRadius: 20, padding: 16, gap: 16 },
  field: { flex: 1, gap: 8 },
  label: { color: '#173d35' },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#dce4dd', borderRadius: 12, paddingHorizontal: 12, color: '#173d35', fontSize: 15 },
  multiline: { minHeight: 120, paddingTop: 12 },
  inlineFields: { flexDirection: 'row', gap: 12 },
  saveButton: { minHeight: 52 },
});

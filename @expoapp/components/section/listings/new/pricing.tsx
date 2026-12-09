import { Pressable, StyleSheet, View } from 'react-native';
import { Choices, Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';
import { Text } from '@neup/components/ui/text';
import theme from '@base/theme.json';

// Render price amount, currency, and price basis selections.
export default function ListingPricingSection({ fields, setField }: { fields: ListingCreationDraft['fields']; setField: (name: string, value: string) => void }) {
  const isNegotiable = fields.isNegotiable === 'true';
  const amountInWords = priceAmountInWords(fields.price, fields.currency);
  const negotiableAmountInWords = priceAmountInWords(fields.negotiablePrice, fields.currency);

  return <>
    <Choices label="Currency" values={['NPR', 'USD', 'INR']} selected={[fields.currency]} onSelect={(currency) => setField('currency', currency)} />
    <Field label="Asking price" value={fields.price} onChangeText={(value) => setField('price', value)} numeric />
    {amountInWords ? <Text name="caption" style={styles.amountWordsText}>{amountInWords}</Text> : null}
    {isNegotiable ? <>
      <Field label="Negotiable amount" value={fields.negotiablePrice} onChangeText={(value) => setField('negotiablePrice', value)} numeric />
      {negotiableAmountInWords ? <Text name="caption" style={styles.amountWordsText}>{negotiableAmountInWords}</Text> : null}
    </> : (
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: false }} style={styles.negotiableToggle} onPress={() => setField('isNegotiable', 'true')}>
        <View style={styles.checkbox} />
        <Text name="regular" style={styles.negotiableLabel}>Is negotiable</Text>
      </Pressable>
    )}
    <Choices label="Price basis" values={['total', 'perUnit', 'perMonth', 'perYear']} selected={[fields.priceBasis]} onSelect={(priceBasis) => setField('priceBasis', priceBasis)} />
  </>;
}

// Convert the entered price into words using the selected currency.
function priceAmountInWords(value: string, currency: string): string {
  const amount = Number(value.replace(/,/g, '').trim());
  if (!value.trim() || !Number.isFinite(amount) || amount <= 0) return '';
  const minorTotal = Math.round(amount * 100);
  if (!Number.isSafeInteger(minorTotal)) return '';
  const wholeAmount = Math.floor(minorTotal / 100);
  const minorAmount = minorTotal % 100;
  const currencyName: Record<string, string> = { NPR: 'rupees', USD: 'dollars', INR: 'rupees' };
  const minorName: Record<string, string> = { NPR: 'paisa', USD: 'cents', INR: 'paise' };
  const minorWords = minorAmount ? ` and ${numberToWords(minorAmount)} ${minorName[currency] ?? 'minor units'}` : '';
  return `${capitalize(numberToWords(wholeAmount))} ${currencyName[currency] ?? currency}${minorWords} only`;
}

// Convert an integer into English words through the trillion scale.
function numberToWords(value: number): string {
  const smallNumbers = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const scales = ['', 'thousand', 'million', 'billion', 'trillion'];
  function underOneThousand(number: number): string {
    const words: string[] = [];
    if (number >= 100) {
      words.push(`${smallNumbers[Math.floor(number / 100)]} hundred`);
      number %= 100;
    }
    if (number >= 20) {
      words.push(tens[Math.floor(number / 10)]);
      if (number % 10) words.push(smallNumbers[number % 10]);
    } else if (number > 0) words.push(smallNumbers[number]);
    return words.join(' ');
  }
  if (value === 0) return 'zero';
  const groups: string[] = [];
  let remaining = value;
  let scaleIndex = 0;
  while (remaining > 0) {
    const group = remaining % 1000;
    if (group) groups.unshift(`${underOneThousand(group)}${scales[scaleIndex] ? ` ${scales[scaleIndex]}` : ''}`);
    remaining = Math.floor(remaining / 1000);
    scaleIndex += 1;
  }
  return groups.join(' ');
}

// Capitalize the first character of the generated amount.
function capitalize(value: string): string {
  return value ? value[0].toUpperCase() + value.slice(1) : value;
}

const styles = StyleSheet.create({
  amountWordsText: { color: '#71817b', marginTop: -theme.spacing.space8 },
  negotiableToggle: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space8 },
  checkbox: { width: 20, height: 20, borderWidth: 1, borderColor: '#9aaa9f', borderRadius: 5, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  negotiableLabel: { color: '#315747' },
});

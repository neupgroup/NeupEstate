'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@neup/core/database/prisma';
import { Prisma } from '@/prisma/client';
import { requireAuth } from '@/services/auth/account';

const AREA_UNITS = ['aana', 'ropani', 'paisa', 'daam', 'sqft', 'sqm', 'bigha', 'kattha', 'dhur'] as const;
const LANGUAGES = ['en', 'ne'] as const;
const CURRENCIES = ['NPR', 'USD', 'INR'] as const;
const NUMBER_SYSTEMS = [
  'Indian', 'Nepali', 'Indian.readable', 'Nepali.readable', 'Indian.readable2', 'Nepali.readable2',
  'Indian.readable.devanagari', 'Nepali.readable.devanagari', 'Chinese', 'Japanese', 'Korean',
  'France', 'Germany', 'Switzerland', 'International',
] as const;

/** Validate preference values against options supported by the UI. */
function validateDisplayPreferences(input: FormData) {
  const language = String(input.get('language') ?? 'en');
  const areaUnit = String(input.get('areaUnit') ?? '');
  const currency = String(input.get('currency') ?? '');
  const numberSystem = String(input.get('numberSystem') ?? '');

  if (!LANGUAGES.includes(language as (typeof LANGUAGES)[number])) throw new Error('Invalid language');
  if (!AREA_UNITS.includes(areaUnit as (typeof AREA_UNITS)[number])) throw new Error('Invalid area unit');
  if (!CURRENCIES.includes(currency as (typeof CURRENCIES)[number])) throw new Error('Invalid currency');
  if (!NUMBER_SYSTEMS.includes(numberSystem as (typeof NUMBER_SYSTEMS)[number])) throw new Error('Invalid number system');

  return { language, areaUnit, currency, numberSystem };
}

/** Save the signed-in account's default display formats. */
export async function saveDisplayPreferences(input: FormData) {
  const account = await requireAuth();
  const display = validateDisplayPreferences(input);
  const accountRecord = await prisma.account.findUnique({ where: { id: account.aid }, select: { moreDetails: true } });
  const moreDetails = accountRecord?.moreDetails && typeof accountRecord.moreDetails === 'object' && !Array.isArray(accountRecord.moreDetails)
    ? accountRecord.moreDetails as Record<string, unknown>
    : {};
  const preferences = moreDetails.preferences && typeof moreDetails.preferences === 'object' && !Array.isArray(moreDetails.preferences)
    ? moreDetails.preferences as Record<string, unknown>
    : {};
  const updatedMoreDetails = { ...moreDetails, preferences: { ...preferences, display } } as Prisma.InputJsonObject;

  await prisma.account.upsert({
    where: { id: account.aid },
    create: { id: account.aid, accountType: 'individual', moreDetails: updatedMoreDetails },
    update: { moreDetails: updatedMoreDetails },
  });

  revalidatePath('/preferences');
}

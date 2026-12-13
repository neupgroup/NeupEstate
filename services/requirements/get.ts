'use server';

import { prisma } from '@neup/core/database/prisma';
import type { Requirement } from '@/types';
import { ListingCategorySchema, ListingPurposeSchema } from '@/types/listing';
import { PaymentMethodSchema, UrgencySchema } from '@/types/requirements';

type RequirementCategory = NonNullable<Requirement['propertyType']>[number];
type RequirementPaymentMethod = NonNullable<Requirement['paymentMethod']>[number];

type RequirementRecord = {
  id: string;
  accounts: { accountId: string }[];
  minBudget: number | null;
  maxBudget: number | null;
  location: string | null;
  propertyType: string[];
  purpose: string | null;
  urgency: string | null;
  requiredTime: string | null;
  paymentMethod: string[];
  loan: boolean;
  createdAt: Date;
  updatedAt: Date;
};

// Convert a database requirement row into the public application shape.
function mapRequirement(requirement: RequirementRecord): Requirement {
  return {
    id: requirement.id,
    userId: requirement.accounts[0]?.accountId ?? '',
    minBudget: requirement.minBudget ?? undefined,
    maxBudget: requirement.maxBudget ?? undefined,
    location: requirement.location ?? undefined,
    propertyType: requirement.propertyType.filter((value): value is RequirementCategory => ListingCategorySchema.safeParse(value).success),
    purpose: requirement.purpose && ListingPurposeSchema.safeParse(requirement.purpose).success ? requirement.purpose as Requirement['purpose'] : undefined,
    urgency: requirement.urgency && UrgencySchema.safeParse(requirement.urgency).success ? requirement.urgency as Requirement['urgency'] : undefined,
    requiredTime: requirement.requiredTime && UrgencySchema.safeParse(requirement.requiredTime).success ? requirement.requiredTime as Requirement['requiredTime'] : undefined,
    paymentMethod: requirement.paymentMethod.filter((value): value is RequirementPaymentMethod => PaymentMethodSchema.safeParse(value).success),
    loan: requirement.loan,
    createdAt: requirement.createdAt.toISOString(),
    updatedAt: requirement.updatedAt.toISOString(),
  };
}

export async function getRequirementById(id: string): Promise<Requirement | null> {
  try {
    const requirement = await prisma.requirement.findUnique({ where: { id }, include: { accounts: { select: { accountId: true } } } });
    return requirement ? mapRequirement(requirement) : null;
  } catch (error) {
    return null;
  }
}

export async function getRequirementByUserId(userId: string): Promise<Requirement[] | null> {
  try {
    const requirements = await prisma.requirement.findMany({ where: { accounts: { some: { accountId: userId } } }, include: { accounts: { select: { accountId: true } } } });
    return requirements.map(mapRequirement);
  } catch (error) {
    return null;
  }
}

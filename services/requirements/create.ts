'use server';

import { prisma } from '@neup/core/database/prisma';
import type { CreateRequirementFormValues } from '@/types';

export async function createRequirement(data: CreateRequirementFormValues): Promise<string> {
  try {
    const { userId, ...requirementData } = data;
    const requirement = await prisma.requirement.create({
      data: {
        ...requirementData,
        accounts: userId ? { create: { account: { connect: { id: userId } }, type: 'manual' } } : undefined,
      },
      select: { id: true },
    });
    return requirement.id;
  } catch (error) {
    const prismaError = error instanceof Error ? error as Error & { code?: unknown; meta?: unknown } : null;
    throw new Error('Failed to create requirement in the database.');
  }
}

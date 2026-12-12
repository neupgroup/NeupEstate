'use server';

import { prisma } from '@neup/core/database/prisma';
import type { CreateRequirementFormValues } from '@/types';

export async function updateRequirement(id: string, data: CreateRequirementFormValues): Promise<void> {
  try {
    const { userId: _ignoredUserId, ...requirementData } = data;
    await prisma.requirement.update({
      where: { id },
      data: requirementData,
    });
  } catch (error) {
    const prismaError = error instanceof Error ? error as Error & { code?: unknown; meta?: unknown } : null;
    throw new Error('Failed to update requirement in the database.');
  }
}

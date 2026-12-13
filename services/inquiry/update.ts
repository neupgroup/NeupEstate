'use server';
import { prisma } from '@neup/core/database/prisma';
import type { InquiryStatus } from '@/types';

// Update an inquiry's status and report failures with a stable service error.
export async function updateInquiry(id: string, status: InquiryStatus): Promise<void> {
  try {
    await prisma.inquiry.update({
      where: { id },
      data: { status },
    });
  } catch {
    throw new Error('Failed to update inquiry status.');
  }
}

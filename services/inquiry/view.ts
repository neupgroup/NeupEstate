'use server';
import { prisma } from '@neup/core/database/prisma';
import type { Inquiry } from '@/types';
import { toInquiry } from './list';

// Read one inquiry and format its database timestamps for the application.
export async function viewInquiry(id: string): Promise<Inquiry | null> {
  const inquiry = await prisma.inquiry.findUnique({ where: { id } });
  if (!inquiry) return null;

  return toInquiry(inquiry);
}

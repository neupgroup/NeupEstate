'use server';
import { prisma } from '@neup/core/database/prisma';
import type { Inquiry, InquiryStatus } from '@/types';
// List inquiries in reverse chronological order and format them for the application.
export async function listInquiries({ limit = 20, offset = 0 }: { limit?: number; offset?: number } = {}): Promise<Inquiry[]> {
  try {
    const rows = await prisma.inquiry.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });

    return rows.map((inquiry) => ({
      id: inquiry.id,
      propertyId: inquiry.propertyId,
      propertyTitle: inquiry.propertyTitle,
      agentName: inquiry.agentName || undefined,
      name: inquiry.name,
      email: inquiry.email,
      phone: inquiry.phone || undefined,
      question: inquiry.question,
      createdAt: inquiry.createdAt.toISOString(),
      status: inquiry.status as InquiryStatus,
    }));
  } catch {
    return [];
  }
}

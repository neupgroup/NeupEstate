'use server';
import { prisma } from '@neup/core/database/prisma';
import type { Inquiry } from '@/types';

// Convert stored JSON into the contact summary shared by all inquiry types.
export function toInquiry(row: Awaited<ReturnType<typeof prisma.inquiry.findMany>>[number]): Inquiry {
  const details = row.details && typeof row.details === 'object' && !Array.isArray(row.details)
    ? row.details as Record<string, unknown>
    : {};
  const getText = (key: string) => typeof details[key] === 'string' ? details[key] as string : undefined;

  return {
    id: row.id,
    type: row.type,
    status: row.status,
    ownedBy: row.ownedBy ?? undefined,
    propertyId: row.propertyId ?? getText('propertyId'),
    propertyTitle: getText('propertyTitle'),
    agentName: getText('agentName'),
    name: getText('name') ?? 'Unknown',
    email: getText('email') ?? '',
    phone: getText('phone'),
    question: getText('question') ?? '',
    details,
    createdAt: row.createdAt.toISOString(),
  };
}
// List inquiries in reverse chronological order and format them for the application.
export async function listInquiries({ limit = 20, offset = 0 }: { limit?: number; offset?: number } = {}): Promise<Inquiry[]> {
  try {
    const rows = await prisma.inquiry.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });

    return rows.map(toInquiry);
  } catch {
    return [];
  }
}

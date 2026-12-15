'use server';

import { prisma } from '@neup/core/database/prisma';
import type { CreateMortgageRequestFormValues } from '@/types';

export async function createMortgageRequest(data: CreateMortgageRequestFormValues): Promise<string> {
  try {
    const request = await prisma.inquiry.create({
      data: {
        type: 'mortgage_request',
        status: 'new',
        ownedBy: data.submittedBy ?? null,
        details: {
          name: data.name,
          email: data.email,
          phone: data.phone,
          question: data.moreDetails ?? null,
          address: data.address,
          age: data.age,
          income: data.income,
          contactMethods: data.contactMethods,
        },
      },
      select: { id: true },
    });
    return request.id;
  } catch (error) {
    throw new Error('Failed to submit mortgage request.');
  }
}

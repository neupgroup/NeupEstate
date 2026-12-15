
'use server';

import { prisma } from '@neup/core/database/prisma';
import type { CreateSalesRequestFormValues } from '@/types';


export async function createSalesRequest(data: CreateSalesRequestFormValues): Promise<string> {

    try {
        const request = await prisma.inquiry.create({
            data: {
                type: 'sales_request',
                status: 'new',
                ownedBy: data.submittedBy ?? null,
                details: {
                    name: data.name,
                    email: data.email,
                    phone: data.phone,
                    question: data.remarks ?? null,
                    propertyLocation: data.propertyLocation,
                    propertyType: data.propertyType,
                },
            },
            select: { id: true },
        });
        return request.id;
    } catch (error) {
        throw new Error('Failed to submit sales request.');
    }
}

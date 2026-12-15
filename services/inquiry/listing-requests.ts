

'use server';

import { prisma } from '@neup/core/database/prisma';
import type { CreateListingRequestFormValues } from '@/types';


export async function createListingRequest(data: CreateListingRequestFormValues): Promise<string> {

    try {
        const { submittedBy } = data;
        const request = await prisma.inquiry.create({
            data: {
                type: 'property_request',
                status: 'new',
                ownedBy: submittedBy ?? null,
                details: {
                    name: data.name,
                    email: data.email,
                    phone: data.phone ?? null,
                    question: data.remarks ?? null,
                    location: data.location ?? null,
                    propertyType: data.propertyType ?? null,
                    budget: data.budget ?? null,
                    bedrooms: data.bedrooms ?? null,
                    bathrooms: data.bathrooms ?? null,
                },
            },
        });
        return request.id;
    } catch (error) {
        throw new Error('Failed to submit property request.');
    }
}

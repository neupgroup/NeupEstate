
'use server';

import { prisma } from '@neup/core/database/prisma';
import type { CreateVisitRequestFormValues } from '@/types';
import { getListingBySlug } from '../../get';
import { getAgentById } from '@/services/agents/agent/service';


export async function createVisitRequest(data: CreateVisitRequestFormValues): Promise<string> {

    try {
        const property = await getListingBySlug(data.slug);
        if (!property || !(property as any).listingAgent) {
            throw new Error(`Property or its listing agent not found.`);
        }
        
        // In a real app, you'd look up the agent by name. Here we assume name is unique or first match is fine.
        // This is a simplification. A real app should use agent IDs.
        const agent = await getAgentById((property as any).listingAgent);
        if (!agent) {
            throw new Error(`Agent with ID ${(property as any).listingAgent} not found.`);
        }

        const request = await prisma.inquiry.create({
            data: {
                type: 'visit_request',
                status: 'new',
                ownedBy: data.submittedBy ?? null,
                propertyId: property.id,
                details: {
                    propertyId: property.id,
                    propertyTitle: property.title,
                    agentId: agent.id,
                    agentName: agent.name,
                    name: data.name,
                    email: data.email,
                    phone: data.phone ?? null,
                    question: null,
                    preferredDate: data.preferred_date,
                    preferredTime: data.preferred_time ?? null,
                },
            },
        });
        return request.id;
    } catch (error) {
        throw new Error('Failed to submit visit request.');
    }
}

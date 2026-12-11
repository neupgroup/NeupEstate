'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma, Prisma } from '@neup/core/database/prisma';
import { ListingCategorySchema, ListingPurposeSchema } from '@/types/listing';
import { getIdentity } from '@/services/neupid/get-identity';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';
import { getVisibleLead } from '@/services/leads/activity/access';

const SharedLeadRequirementsSchema = z.object({
    minBudget: z.number().nonnegative().optional(),
    maxBudget: z.number().nonnegative().optional(),
    location: z.string().trim().max(200).optional(),
    propertyType: z.array(ListingCategorySchema).max(10).optional(),
    purpose: z.preprocess((value) => value === '' ? undefined : value, ListingPurposeSchema.optional()),
    minBedrooms: z.number().int().nonnegative().optional(),
    minBathrooms: z.number().int().nonnegative().optional(),
    notes: z.string().trim().max(2000).optional(),
}).refine((requirements) => requirements.minBudget == null || requirements.maxBudget == null || requirements.minBudget <= requirements.maxBudget, {
    message: 'Minimum budget cannot exceed maximum budget.',
    path: ['minBudget'],
});

// Save validated property criteria to an accessible shared lead.
export async function saveSharedLeadRequirementsAction(input: {
    leadId: string;
    requirements: unknown;
}): Promise<{ success: boolean; error?: string }> {
    try {
        const identity = await getIdentity();
        if (!identity.authenticated) return { success: false, error: 'Please sign in to add requirements.' };

        const visibleLead = await getVisibleLead(input.leadId, identity.account.accountId);
        if (!visibleLead) return { success: false, error: 'This lead is not available to your account.' };

        const currentLead = await prisma.leadsAssigned.findUnique({
            where: { id: visibleLead.id },
            select: { requirements: true },
        });
        const hasExistingRequirements = currentLead?.requirements && typeof currentLead.requirements === 'object'
            && !Array.isArray(currentLead.requirements) && Object.keys(currentLead.requirements).length > 0;
        await requirePermission(hasExistingRequirements ? PERMISSIONS.estate.requirement.update : PERMISSIONS.estate.requirement.create);

        const requirements = SharedLeadRequirementsSchema.parse(input.requirements);
        const compactRequirements = Object.fromEntries(
            Object.entries(requirements).filter(([, value]) => value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)),
        );
        if (Object.keys(compactRequirements).length === 0) {
            return { success: false, error: 'Add at least one property requirement.' };
        }

        await prisma.leadsAssigned.update({
            where: { id: visibleLead.id },
            data: { requirements: compactRequirements as Prisma.InputJsonObject },
        });

        revalidatePath(`/manage/leads/shared/${visibleLead.id}`);
        revalidatePath(`/manage/leads/shared/${visibleLead.id}/requirements`);
        revalidatePath(`/manage/leads/shared/${visibleLead.id}/recommendations`);
        return { success: true };
    } catch (error) {
        if (error instanceof z.ZodError) return { success: false, error: error.issues[0]?.message ?? 'Requirements are invalid.' };
        return { success: false, error: error instanceof Error ? error.message : 'Could not save requirements.' };
    }
}

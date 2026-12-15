/*
::neup.documentation::mcp-property-update-tool
::public

Registers the property update MCP tool on a shared MCP server. The property ID
and partial property fields are supplied in the tool input. Edits are saved as
an awaiting-review request and return its request ID.

::public end
::end
*/
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { prisma } from '@neup/core/database/prisma';
import { requestListingChange as updateListing } from '@/services/listings/review';
import { CreateListingSchema } from '@/types';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';
import { parseListingSlugId } from '@/services/listings/slug';

const propertyUpdateSchema = CreateListingSchema.partial();

/* Registers the property edit request tool for the authenticated account. */
export function registerListingUpdateTool(server: McpServer, actorAccountId: string, format?: string): void {
  server.registerTool('update_listing', {
    title: 'Submit property update',
    description: 'Submits a partial edit for an approved property. The edit is saved for review and returns a request ID. Only properties represented by the authenticated account can be updated.',
    inputSchema: {
      slug: z.string().trim().min(1),
      data: z.record(z.unknown()).describe('Partial property form fields to change.'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  }, async ({ slug, data }) => {
    try {
      const parsedSlug = parseListingSlugId(slug);
      if (!parsedSlug) return toolError('Provide the canonical listing slug--id identifier.');
      const parsed = propertyUpdateSchema.safeParse(data);
      if (!parsed.success) {
        return toolError(JSON.stringify({ error: 'Invalid property update.', details: parsed.error.flatten().fieldErrors }));
      }
      const payload = parsed.data as Record<string, unknown>;
      const requiresOwnerEdit = Object.prototype.hasOwnProperty.call(payload, 'owners');
      const requiresRepresentativeEdit = ['listingAgent', 'listingAgentAccountId', 'agency', 'isOwnerListing']
        .some((key) => Object.prototype.hasOwnProperty.call(payload, key));
      if (requiresOwnerEdit) await requirePermission(PERMISSIONS.estate.listings.editOwner);
      if (requiresRepresentativeEdit) await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
      if (Object.keys(payload).some((key) => !['owners', 'listingAgent', 'listingAgentAccountId', 'agency', 'isOwnerListing'].includes(key)) || Object.keys(payload).length === 0) {
        await requirePermission(PERMISSIONS.estate.listings.edit);
      }

      const property = await prisma.listing.findFirst({
        where: {
          slug: parsedSlug.slug,
          id: parsedSlug.id,
          representatives: { some: { representativeId: actorAccountId } },
        },
        select: { id: true },
      });
      if (!property) return toolError('Property not found or not editable by this account.');

      const result = await updateListing({ slug, accountId: actorAccountId, data: parsed.data });
      const resultData = { success: true, requestId: result.requestId, status: 'awaiting review' };
      const response = format === undefined ? resultData : { ...resultData, format };
      return {
        content: [{ type: 'text', text: JSON.stringify(response) }],
        structuredContent: response,
      };
    } catch (error) {
      return toolFailure(error, 'Failed to submit property update.');
    }
  });
}

/* Returns a validation or access error in the MCP tool result. */
function toolError(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true as const };
}

/* Converts thrown permission and service errors into an MCP tool error. */
function toolFailure(error: unknown, fallback: string) {
  return toolError(error instanceof Error ? error.message : fallback);
}

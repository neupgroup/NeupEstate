import { prisma } from '@neup/core/database/prisma';
import { listingSlugWhere, parseListingSlugId } from '@/services/listings/slug';

export type AgentRepresentative = {
  id: string;
  type: 'listingOwner' | 'agent';
  role?: 'listingOwner' | 'supportingAgent';
  name?: string | null;
  image?: string | null;
};

export async function getListingAgentRepresentatives(input: {
  slug: string;
  listingOwnerId?: string | null;
  supportingAgentIds?: Array<string | { id?: string }>;
  includeListingOwner?: boolean;
  includeAgents?: boolean;
  includeSupportingAgents?: boolean;
}): Promise<AgentRepresentative[]> {
  const parsedSlug = parseListingSlugId(input.slug);
  if (!parsedSlug) return [];
  const property = await prisma.listing.findFirst({ where: listingSlugWhere(input.slug)!, select: { id: true } });
  if (!property) return [];
  const propertyRepresentatives = await prisma.listingsRepresentatives.findMany({
    where: { listingId: property.id, role: { in: ['listingOwner', 'listingOwner_propertyOwner', 'listingParty'] } },
    include: { representative: { select: { id: true, accountType: true, displayName: true, displayImage: true } } },
  });
  const listingOwner = propertyRepresentatives.find((entry) => ['listingOwner', 'listingOwner_propertyOwner'].includes(entry.role) && entry.representative.accountType === 'individual.agent');
  const listingOwnerAccount = listingOwner?.representative;
  const listingOwnerId = listingOwnerAccount?.id || input.listingOwnerId?.trim() || '';
  const supportingAgentIds = [...new Set((input.supportingAgentIds ?? [])
    .map((agent) => typeof agent === 'string' ? agent : agent.id ?? '')
    .map((id) => id.trim())
    .filter(Boolean))];
  const candidateAgentIds = [...new Set([
    ...(input.includeAgents && listingOwnerId ? [listingOwnerId] : []),
    ...(input.includeSupportingAgents ? supportingAgentIds : []),
  ])];

  const [agentAccounts, acceptedAgentLinks] = candidateAgentIds.length
    ? await Promise.all([
        prisma.account.findMany({
          where: { id: { in: candidateAgentIds }, accountType: 'individual.agent' },
          select: { id: true },
        }),
        prisma.agencyAgentMap.findMany({
          where: { agentId: { in: candidateAgentIds }, status: 'accepted' },
          select: { agentId: true },
        }),
      ])
    : [[], []];
  const mappedAgentIds = new Set<string>([
    ...agentAccounts.map((account) => account.id),
    ...acceptedAgentLinks.map((link) => link.agentId),
  ]);
  const listingOwnerIsAgent = Boolean(listingOwnerAccount) || (listingOwnerId ? mappedAgentIds.has(listingOwnerId) : false);

  const accountIds = [...new Set([
    ...(input.includeListingOwner && listingOwnerId ? [listingOwnerId] : []),
    ...(input.includeAgents && listingOwnerIsAgent && listingOwnerId ? [listingOwnerId] : []),
    ...(input.includeSupportingAgents ? supportingAgentIds : []),
  ])];
  const accounts = accountIds.length
    ? await prisma.account.findMany({
        where: { id: { in: accountIds } },
        select: { id: true, displayName: true, displayImage: true },
      })
    : [];
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  if (listingOwnerAccount) accountById.set(listingOwnerAccount.id, listingOwnerAccount);
  const representatives: AgentRepresentative[] = [];

  if (input.includeListingOwner && listingOwnerId && !(input.includeAgents && listingOwnerIsAgent)) {
    const account = accountById.get(listingOwnerId);
    representatives.push({
      id: listingOwnerId,
      type: 'listingOwner',
      ...(account ? { name: account.displayName, image: account.displayImage } : {}),
    });
  }

  if (input.includeAgents && listingOwnerId && listingOwnerIsAgent) {
    const account = accountById.get(listingOwnerId);
    representatives.push({
      id: listingOwnerId,
      type: 'agent',
      role: 'listingOwner',
      ...(account ? { name: account.displayName, image: account.displayImage } : {}),
    });
  }

  if (input.includeSupportingAgents) {
    for (const agentId of supportingAgentIds) {
      const account = accountById.get(agentId);
      representatives.push({
        id: agentId,
        type: 'agent',
        role: 'supportingAgent',
        ...(account ? { name: account.displayName, image: account.displayImage } : {}),
      });
    }
  }

  return representatives;
}

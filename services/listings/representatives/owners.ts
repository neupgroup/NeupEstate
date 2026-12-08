export type OwnerRepresentative = {
  id: string;
  accountId: string | null;
  type: 'owner';
  name: string | null;
  isPrimaryOwner: boolean;
};

type ListingOwnerSummary = {
  ownerClientId?: string | null;
  ownerAccountId?: string | null;
  clientName?: string | null;
  isPrimaryOwner?: boolean;
};

export function getListingOwnerRepresentatives(owners?: ListingOwnerSummary[] | null): OwnerRepresentative[] {
  return (owners ?? [])
    .filter((owner): owner is ListingOwnerSummary & { ownerClientId: string } => Boolean(owner.ownerClientId?.trim()))
    .map((owner) => ({
      id: owner.ownerClientId.trim(),
      accountId: owner.ownerAccountId?.trim() || null,
      type: 'owner',
      name: owner.clientName ?? null,
      isPrimaryOwner: Boolean(owner.isPrimaryOwner),
    }));
}

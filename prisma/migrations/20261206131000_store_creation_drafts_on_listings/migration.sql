ALTER TABLE public.listings
  ADD COLUMN draft_data jsonb,
  ADD COLUMN draft_owner_id text;

CREATE INDEX listings_draft_owner_status_idx
  ON public.listings (draft_owner_id, status);

-- Move the latest legacy creation payload onto its already-linked listing row.
WITH latest_creation_logs AS (
  SELECT DISTINCT ON (listing_id)
    listing_id,
    requested_by,
    status,
    data,
    modified_on
  FROM public.listings_logs
  WHERE listing_id IS NOT NULL
    AND status IN ('creation_draft', 'creation_pending', 'creating')
    AND legacy_is_approved IS NULL
  ORDER BY listing_id, modified_on DESC, id DESC
)
UPDATE public.listings AS listing
SET draft_data = legacy.data,
    draft_owner_id = legacy.requested_by,
    status = CASE
      WHEN legacy.status = 'creation_draft' THEN 'pendingCreation'::"PropertyStatus"
      ELSE 'PENDING'::"PropertyStatus"
    END
FROM latest_creation_logs AS legacy
WHERE listing.id = legacy.listing_id;

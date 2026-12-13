/**
 * ::neup.documentation::bridge-inquiry-route
 * ::api POST /bridge/api.v1/inquiry
 *
 * Creates a property inquiry for a bridge client.
 *
 * ::public
 *
 * This route accepts a property identifier plus optional contact details and
 * message content.
 *
 * Inputs:
 * - `POST /bridge/api.v1/inquiry?listing=<slug--id>`
 * - JSON body fields: `phone`, `email`, `message`, `name`, `account_id`
 *
 * Validation:
 * - `listing` is required
 * - at least one of `phone` or `email` is required
 *
 * Response behavior:
 * - `201` when the inquiry is created
 * - `400` when required inputs are missing
 * - `404` when the property does not exist
 * - `500` on unexpected server failure
 *
 * ::public end
 *
 * ::private
 *
 * The bridge payload is intentionally looser than the site inquiry form.
 * Missing optional database-backed fields are normalized in
 * `createInquiry(...)` so older bridge clients can submit only a phone
 * number or only an email address.
 *
 * ::private end
 * ::end
 */

import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createInquiry, InquiryServiceError } from '@/services/inquiry/create';
import { listInquiriesForAccount } from '@/services/inquiry/listForAccount';
import { getAuthenticatedAccount } from '@/services/auth/account';

export const dynamic = 'force-dynamic';

// Return inquiries for listings represented by the authenticated account.
export async function GET() {
  const authResult = await getAuthenticatedAccount();
  if (!authResult.success || !authResult.account.aid.trim()) {
    return NextResponse.json({ success: false, error: { code: 'unauthenticated', description: 'A valid signed-in account is required.' } }, { status: 401 });
  }
  try {
    const inquiries = await listInquiriesForAccount(authResult.account.aid);
    return NextResponse.json({ success: true, result: { inquiries } });
  } catch {
    return NextResponse.json({ success: false, error: { code: 'inquiry_list_failed', description: 'Unable to load inquiries for this account.' } }, { status: 500 });
  }
}

// Read the listing identifier from its documented query-string location only.
function readListingSlug(request: NextRequest): string {
  return request.nextUrl.searchParams.get('listing') ?? '';
}

// Build the optional contact fields accepted by the inquiry service.
function buildInquiryContact(body: Record<string, unknown>, slug: string) {
  return {
    slug,
    phone: typeof body.phone === 'string' ? body.phone : undefined,
    email: typeof body.email === 'string' ? body.email : undefined,
    message: typeof body.message === 'string' ? body.message : undefined,
    name: typeof body.name === 'string' ? body.name : undefined,
  };
}

// Create an inquiry from the bridge payload and refresh the management list.
const postHandler = async (req: NextRequest) => {
  try {
    let body: Record<string, unknown> = {};

    try {
      body = await req.json();
    } catch {
      body = {};
    }

    if (typeof body.listing === 'string' || 'slug' in body) {
      return NextResponse.json(
        { success: false, error: "Listing identifier must be provided once as the 'listing' query parameter." },
        { status: 400 },
      );
    }

    const slug = readListingSlug(req);

    const inquiryId = await createInquiry(
      typeof body.account_id === 'string' ? body.account_id : undefined,
      "bridge",
      buildInquiryContact(body, slug),
    );

    revalidatePath('/manage/inquiries');

    return NextResponse.json(
      { success: true, inquiryId },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof InquiryServiceError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json(
      { success: false, error: 'Internal server error.' },
      { status: 500 },
    );
  }
};

export const POST = postHandler;

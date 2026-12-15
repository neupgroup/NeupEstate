
import { z } from 'zod';

// Inquiry
export const InquiryStatusSchema = z.enum(['new', 'replied', 'closed']);
export type InquiryStatus = z.infer<typeof InquiryStatusSchema>;

export const CreateInquirySchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(2, "Name is required."),
  email: z.string().email("Please enter a valid email address."),
  phone: z.string().optional(),
  question: z.string().min(10, "Your question must be at least 10 characters long."),
  submittedBy: z.string().optional(), // Verified accountId from gRPC session
});
export type CreateInquiryFormValues = z.infer<typeof CreateInquirySchema>;

export interface Inquiry {
  id: string;
  type: 'property' | 'bridge' | 'property_request' | 'sales_request' | 'visit_request' | 'mortgage_request' | string;
  propertyId?: string;
  propertyTitle?: string;
  agentName?: string;
  name: string;
  email: string;
  phone?: string;
  question: string;
  details: Record<string, unknown>;
  ownedBy?: string;
  submittedBy?: string; // Verified accountId
  createdAt: string; // ISO string
  status: string;
}


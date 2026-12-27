import { z } from 'zod';

export const enquiryUuidSchema = z.string().uuid();

export const enquiryConvertSchema = z.object({
  course_id: z.string().uuid().optional(),
  email: z.string().trim().max(150).email().optional().or(z.literal('')),
});

export const enquiryListQuerySchema = z.object({
  branch_id: z.string().uuid().optional(),
});

export const enquiryStaffOptionsQuerySchema = z.object({
  enquiry_id: z.string().uuid().optional(),
});

export const enquiryAssignSchema = z.object({
  assigned_to: z.string().uuid().nullable().optional(),
});

export const enquiryCloseSchema = z.object({
  lost_reason: z.string().trim().max(300).optional().nullable(),
});

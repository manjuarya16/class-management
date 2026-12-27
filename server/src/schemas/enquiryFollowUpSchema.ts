import { z } from 'zod';

const isValidDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export const enquiryFollowUpSchema = z.object({
  contact_method: z.enum(['Call', 'WhatsApp', 'Visit', 'Email']),
  outcome: z.enum(['Interested', 'Contacted', 'Follow-up', 'No Response', 'Not Interested']),
  next_followup_at: z
    .string()
    .trim()
    .refine(isValidDate, 'Please enter a valid next follow-up date'),
  notes: z.string().trim().min(1, 'Discussion notes are required').max(5000),
});

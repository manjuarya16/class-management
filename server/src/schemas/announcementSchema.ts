import { z } from 'zod';

const announcementFields = z.object({
  title: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(100_000)
    .refine(value => value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').trim().length > 0, 'Announcement message is required')
    .refine(value => value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').trim().length <= 20_000, 'Announcement message cannot exceed 20,000 characters'),
  expires_at: z.string().datetime({ offset: true }).nullable().optional().default(null),
});

export const announcementInputSchema = announcementFields.refine(
  announcement => !announcement.expires_at || new Date(announcement.expires_at).getTime() > Date.now(),
  { message: 'Announcement expiry must be in the future', path: ['expires_at'] },
);

export const announcementUpdateSchema = announcementFields;

export const announcementStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

export const announcementIdSchema = z.string().uuid();

export type AnnouncementInput = z.infer<typeof announcementFields>;

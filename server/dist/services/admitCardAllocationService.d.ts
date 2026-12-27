import type { Request, Response } from "express";
import { z } from "zod";
declare const availabilitySettingsSchema: z.ZodObject<{
    enabled: z.ZodBoolean;
    availability_mode: z.ZodEnum<{
        scheduled: "scheduled";
        manual: "manual";
    }>;
    available_from: z.ZodNullable<z.ZodString>;
    available_time: z.ZodString;
    download_deadline: z.ZodNullable<z.ZodString>;
    allow_download: z.ZodBoolean;
    notify_students: z.ZodBoolean;
    allow_redownload: z.ZodBoolean;
    manual_published: z.ZodBoolean;
}, z.core.$strip>;
export type AdmitCardAvailabilitySettings = z.infer<typeof availabilitySettingsSchema>;
export type ExamIdentity = {
    title: string;
    course_id: string;
    branch_id?: string | null;
    branch_ids?: string[];
    batch_id: string | null;
    exam_type_id: string;
    academic_year: string;
};
export declare const ensureAllocationTable: () => Promise<void>;
export declare const ensureAdmitCardAvailabilityTable: () => Promise<void>;
export declare const ensureAdmitCardTemplatesTable: () => Promise<void>;
export declare const getExamGroupKey: (exam: ExamIdentity) => string;
declare const admitCardAllocationService: {
    listTemplates: (req: Request, res: Response) => Promise<void>;
    getTemplate: (req: Request, res: Response) => Promise<void>;
    createTemplate: (req: Request, res: Response) => Promise<void>;
    updateTemplate: (req: Request, res: Response) => Promise<void>;
    deleteTemplate: (req: Request, res: Response) => Promise<void>;
    getSettings: (req: Request, res: Response) => Promise<void>;
    saveSettings: (req: Request, res: Response) => Promise<void>;
    get: (req: Request, res: Response) => Promise<void>;
    getAvailability: (req: Request, res: Response) => Promise<void>;
    saveAvailability: (req: Request, res: Response) => Promise<void>;
    save: (req: Request, res: Response) => Promise<void>;
};
export default admitCardAllocationService;
//# sourceMappingURL=admitCardAllocationService.d.ts.map
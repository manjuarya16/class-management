import type { Request, Response } from 'express';
import pool from '@src/db/db';
export declare const getPublicInstitutionBranding: (req: Request, res: Response) => Promise<void>;
export declare const getPublicSiteConfig: (req: Request, res: Response) => Promise<void>;
export declare const getPublicInstitution: (req: Request, res: Response) => Promise<void>;
export declare const submitEnquiry: (req: Request, res: Response) => Promise<void>;
export declare const submitAdmission: (req: Request, res: Response) => Promise<void>;
export declare const trackApplication: (req: Request, res: Response) => Promise<void>;
export declare const checkStudentAlreadyEnrolledOrPaidCourse: (dbClient: {
    query: typeof pool.query;
}, instituteId: string, courseIdRaw: unknown, opts: {
    existingStudentId?: unknown;
    applicantId?: string | null;
    studentName?: unknown;
    studentPhone?: unknown;
    excludeApplicationId?: unknown;
}) => Promise<{
    blocked: false;
} | {
    blocked: true;
    status: number;
    message: string;
}>;
export declare const createRazorpayOrderForInstitute: (instituteId: string, instituteName: string, params: {
    amount?: number;
    course_id?: unknown;
    student_name?: unknown;
    student_email?: unknown;
    student_phone?: unknown;
    existing_student_id?: unknown;
    application_id?: unknown;
    payment_type?: unknown;
}) => Promise<{
    ok: true;
    data: {
        order_id: string;
        amount: number;
        currency: string;
        key_id: string;
        institution_name: string;
    };
} | {
    ok: false;
    status: number;
    message: string;
}>;
export declare const createAdmissionPaymentOrder: (req: Request, res: Response) => Promise<void>;
declare const _default: {
    getPublicInstitutionBranding: (req: Request, res: Response) => Promise<void>;
    getPublicSiteConfig: (req: Request, res: Response) => Promise<void>;
    getPublicInstitution: (req: Request, res: Response) => Promise<void>;
    submitEnquiry: (req: Request, res: Response) => Promise<void>;
    submitAdmission: (req: Request, res: Response) => Promise<void>;
    trackApplication: (req: Request, res: Response) => Promise<void>;
    createAdmissionPaymentOrder: (req: Request, res: Response) => Promise<void>;
};
export default _default;
//# sourceMappingURL=publicInstitutionService.d.ts.map
import type { Request, Response } from 'express';
type EmailBody = string | {
    text: string;
    html: string;
};
type StudentAdmissionEmail = {
    studentName: string;
    institutionName: string;
    applicationNo: string;
    academicYear?: string;
    courseName: string;
    branchName?: string | null;
    batchName?: string | null;
    timings?: string | null;
    studyMode?: string;
    email: string;
    temporaryPassword?: string | null;
    loginUrl: string;
    intro: string;
};
type AdmissionEmailTemplate = {
    template_key: string;
    name: string;
    subject: string;
    body: string;
    enabled: boolean;
};
export type UserCredentialsEmail = {
    name: string;
    institutionName: string;
    roleName: string;
    designation?: string | null;
    email: string;
    password: string;
    loginUrl: string;
    intro?: string;
};
type EnquiryFollowUpReminderEmail = {
    greetingName: string;
    institutionName: string;
    followUpDate: string;
    enquiryReference: string;
    courseName?: string | null;
};
export declare class PlatformEmailTemplateError extends Error {
    constructor(message: string);
}
export declare const defaultStudentAdmissionEmailTemplate: () => AdmissionEmailTemplate;
export declare const renderStudentAdmissionEmailTemplate: (details: StudentAdmissionEmail, template: Pick<AdmissionEmailTemplate, "subject" | "body">) => {
    subject: string;
    text: string;
    html: string;
};
export declare const sendPlatformEmail: (recipient: string, subject: string, body: string | {
    text: string;
    html: string;
}) => Promise<void>;
export declare const sendPlatformTemplateEmail: (code: string, recipient: string, values: Record<string, string>, options: {
    fallbackSubject: string;
    requiredPlaceholders?: string[];
}) => Promise<void>;
export declare const sendInstituteEmail: (instituteId: string, recipient: string, subject: string, body: EmailBody) => Promise<void>;
export declare const sendEnquiryFollowUpReminderEmail: (instituteId: string, recipient: string, details: EnquiryFollowUpReminderEmail) => Promise<void>;
export declare const sendInstituteAdmissionEmail: (instituteId: string, recipient: string, details: StudentAdmissionEmail) => Promise<void>;
export declare const sendUserCredentialsEmail: (instituteId: string, recipient: string, details: UserCredentialsEmail) => Promise<void>;
declare const smtpSettingsService: {
    get: (req: Request, res: Response) => Promise<void>;
    save: (req: Request, res: Response) => Promise<void>;
    test: (req: Request, res: Response) => Promise<void>;
    getTemplates: (req: Request, res: Response) => Promise<void>;
    saveTemplates: (req: Request, res: Response) => Promise<void>;
    deleteTemplate: (req: Request, res: Response) => Promise<void>;
};
export default smtpSettingsService;
//# sourceMappingURL=smtpSettingsService.d.ts.map
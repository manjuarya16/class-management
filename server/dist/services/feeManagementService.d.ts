import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pool from '@src/db/db';
export declare const runDailyAutoFeeRemindersJob: (instituteId?: string) => Promise<{
    checked: number;
    sent: number;
    failed: number;
}>;
declare const feeManagementService: {
    listDiscounts: (req: Request, res: Response) => Promise<void>;
    createDiscount: (req: Request, res: Response) => Promise<void>;
    updateDiscount: (req: Request, res: Response) => Promise<void>;
    deleteDiscount: (req: Request, res: Response) => Promise<void>;
    getStudentFeeOverview: (req: Request, res: Response) => Promise<void>;
    saveStudentFeeItems: (req: Request, res: Response) => Promise<void>;
    saveStudentFeePlan: (req: Request, res: Response) => Promise<void>;
    addAdjustment: (req: Request, res: Response) => Promise<void>;
    voidAdjustment: (req: Request, res: Response) => Promise<void>;
    collectPayment: (req: Request, res: Response) => Promise<void>;
    updatePayment: (req: Request, res: Response) => Promise<void>;
    clearOrBouncePayment: (req: Request, res: Response) => Promise<void>;
    checkOnlinePaymentStatus: (req: Request, res: Response) => Promise<void>;
    cancelPayment: (req: Request, res: Response) => Promise<void>;
    applyLateFees: (req: Request, res: Response) => Promise<void>;
    listLedger: (req: Request, res: Response) => Promise<void>;
    listOutstandingDues: (req: Request, res: Response) => Promise<void>;
    sendReminders: (req: Request, res: Response) => Promise<void>;
    listReminderLogs: (req: Request, res: Response) => Promise<void>;
    getCollectionReport: (req: Request, res: Response) => Promise<void>;
    getSummaryReport: (req: Request, res: Response) => Promise<void>;
};
export declare const reconcileSingleOnlinePendingPayment: (dbClient: PoolClient | typeof pool, instituteId: string, row: {
    id: string;
    application_id: string | null;
    provider_order_id: string | null;
    provider_payment_id: string | null;
}, options?: {
    changedBy?: string | null;
    markExpiredIfUnpaid?: boolean;
}) => Promise<{
    status: "paid" | "failed" | "pending";
    message: string;
}>;
export declare const reconcileStaleOnlinePendingPayments: (targetInstituteId?: string) => Promise<{
    checked: number;
    markedPaid: number;
    markedFailed: number;
}>;
export default feeManagementService;
//# sourceMappingURL=feeManagementService.d.ts.map
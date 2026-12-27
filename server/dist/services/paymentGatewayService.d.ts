import type { Request, Response } from 'express';
declare const paymentGatewayService: {
    get: (req: Request, res: Response) => Promise<void>;
    save: (req: Request, res: Response) => Promise<void>;
    test: (req: Request, res: Response) => Promise<void>;
};
export declare const getActiveInstituteRazorpay: (instituteId: string) => Promise<{
    key_id: string;
    key_secret: string;
    webhook_secret?: string | undefined;
} | null>;
export default paymentGatewayService;
//# sourceMappingURL=paymentGatewayService.d.ts.map
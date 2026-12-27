import type { Request, Response } from 'express';
declare const _default: {
    createOrder: (req: Request, res: Response) => Promise<void>;
    createPublicOrder: (req: Request, res: Response) => Promise<void>;
    getPaymentLinkDetails: (req: Request, res: Response) => Promise<void>;
    listPendingInvoices: (req: Request, res: Response) => Promise<void>;
    sendPaymentLink: (req: Request, res: Response) => Promise<void>;
    verifyPayment: (req: Request, res: Response) => Promise<void>;
};
export default _default;
//# sourceMappingURL=platformBillingPaymentService.d.ts.map
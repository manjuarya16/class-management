import type { Request, Response } from 'express';
declare const _default: {
    createOrder: (req: Request, res: Response) => Promise<void>;
    verifyPayment: (req: Request, res: Response) => Promise<void>;
    getCurrent: (req: Request, res: Response) => Promise<void>;
    getInstallments: (req: Request, res: Response) => Promise<void>;
    getInstituteOfflineProof: (req: Request, res: Response) => Promise<void>;
    submitOfflinePayment: (req: Request, res: Response) => Promise<void>;
    getOfflineProof: (req: Request, res: Response) => Promise<void>;
    reviewOfflinePayment: (req: Request, res: Response) => Promise<void>;
};
export default _default;
//# sourceMappingURL=platformPackagePaymentService.d.ts.map
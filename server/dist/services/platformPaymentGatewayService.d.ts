import type { Request, Response } from 'express';
interface PlatformGatewayCredentials {
    keyId: string;
    keySecret: string;
}
export declare const getPlatformRazorpayCredentials: () => Promise<PlatformGatewayCredentials | null>;
declare const platformPaymentGatewayService: {
    get: (_req: Request, res: Response) => Promise<void>;
    save: (req: Request, res: Response) => Promise<void>;
    test: (req: Request, res: Response) => Promise<void>;
};
export default platformPaymentGatewayService;
//# sourceMappingURL=platformPaymentGatewayService.d.ts.map
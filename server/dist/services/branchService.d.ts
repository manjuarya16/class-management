import type { Request, Response } from 'express';
export declare const branchService: {
    getBranches: (req: Request, res: Response) => Promise<void>;
    getMultiBranchSummary: (req: Request, res: Response) => Promise<void>;
    createBranch: (req: Request, res: Response) => Promise<void>;
    updateBranch: (req: Request, res: Response) => Promise<void>;
    deleteBranch: (req: Request, res: Response) => Promise<void>;
    transferStudent: (req: Request, res: Response) => Promise<void>;
    getBranchTransfers: (req: Request, res: Response) => Promise<void>;
    listBranchTransactions: (req: Request, res: Response) => Promise<void>;
    createBranchTransaction: (req: Request, res: Response) => Promise<void>;
    updateBranchTransaction: (req: Request, res: Response) => Promise<void>;
    deleteBranchTransaction: (req: Request, res: Response) => Promise<void>;
    getOperationalReports: (req: Request, res: Response) => Promise<void>;
};
export default branchService;
//# sourceMappingURL=branchService.d.ts.map
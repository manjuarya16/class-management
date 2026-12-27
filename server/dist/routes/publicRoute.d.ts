import { type Request, type Response, type NextFunction } from 'express';
declare const publicRouter: import("express-serve-static-core").Router;
export declare const checkPublicPhotoRateLimit: (ip: string) => boolean;
export declare const handlePublicUploadPhoto: (req: Request, res: Response, _next?: NextFunction) => void;
export default publicRouter;
//# sourceMappingURL=publicRoute.d.ts.map
import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
declare const validateZodBody: (schema: ZodType) => (req: Request, res: Response, next: NextFunction) => void;
export default validateZodBody;
//# sourceMappingURL=validateZodBody.d.ts.map
import type { NextFunction, Request, Response } from 'express';
import type Joi from 'joi';
declare const validateBody: (schema: Joi.Schema) => (req: Request, res: Response, next: NextFunction) => void;
export default validateBody;
//# sourceMappingURL=validateBody.d.ts.map
import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';

const validateZodBody =
  (schema: ZodType) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const errors: Record<string, string[]> = {};
      for (const issue of result.error.issues) {
        const field = issue.path.map(String).join('.');
        errors[field] = [...(errors[field] || []), issue.message];
      }

      res.status(400).json({
        success: false,
        message: result.error.issues[0]?.message || 'Validation failed',
        errors,
      });
      return;
    }

    req.body = result.data;
    next();
  };

export default validateZodBody;

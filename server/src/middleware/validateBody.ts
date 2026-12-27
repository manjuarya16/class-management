import type { NextFunction, Request, Response } from 'express';
import type Joi from 'joi';

const validateBody =
  (schema: Joi.Schema) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      convert: true,
      stripUnknown: true,
    });

    if (error) {
      const errors: Record<string, string[]> = {};
      for (const detail of error.details) {
        const field = detail.path.join('.');
        errors[field] = [...(errors[field] || []), detail.message];
      }

      res.status(400).json({
        success: false,
        message: error.details[0]?.message || 'Validation failed',
        errors,
      });
      return;
    }

    req.body = value;
    next();
  };

export default validateBody;

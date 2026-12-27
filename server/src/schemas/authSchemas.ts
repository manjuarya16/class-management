import Joi from 'joi';
import { z } from 'zod';

export const tenantLoginSchema = Joi.object({
  username: Joi.string().trim().lowercase().email().required(),
  password: Joi.string().min(6).max(128).required(),
  slug: Joi.string()
    .trim()
    .lowercase()
    .max(100)
    .pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .optional()
    .allow('', null)
    .messages({
      'string.pattern.base': 'Enter a valid institution slug.',
    }),
});

export const superAdminLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email().min(1).max(150),
  password: z.string().min(6).max(128),
});

import Joi from 'joi';
import { z } from 'zod';

export const tenantLoginSchema = Joi.object({
  username: Joi.string().trim().lowercase().email().required().messages({
    'string.email': 'Enter a valid email address.',
    'string.empty': 'Email address is required.',
  }),
  password: Joi.string().min(6).max(128).required().messages({
    'string.empty': 'Password is required.',
    'string.min': 'Password must be at least 6 characters.',
    'string.max': 'Password cannot exceed 128 characters.',
  }),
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
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').min(1, 'Email address is required.').max(150),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128, 'Password cannot exceed 128 characters.'),
});

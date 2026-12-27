import Joi from 'joi';
import { z } from 'zod';
export declare const tenantLoginSchema: Joi.ObjectSchema<any>;
export declare const superAdminLoginSchema: z.ZodObject<{
    email: z.ZodString;
    password: z.ZodString;
}, z.core.$strip>;
//# sourceMappingURL=authSchemas.d.ts.map
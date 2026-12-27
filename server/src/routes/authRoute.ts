import { Router } from 'express';
import authService from '@src/services/authService';
import validateBody from '@src/middleware/validateBody';
import { tenantLoginSchema } from '@src/schemas/authSchemas';
import { jwtAuth } from '@src/passport/passport';

const authRouter = Router();

authRouter.post('/login', validateBody(tenantLoginSchema), authService.login);
authRouter.get('/me', jwtAuth, authService.me);
authRouter.post('/switch-role', jwtAuth, authService.switchRole);
authRouter.post('/logout', jwtAuth, authService.logout);

export default authRouter;

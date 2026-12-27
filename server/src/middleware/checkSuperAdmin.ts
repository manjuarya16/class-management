import type { NextFunction, Request, Response } from 'express';
import type { JwtPayload } from 'jsonwebtoken';

interface SuperAdminClaims extends JwtPayload {
  is_super_admin?: boolean;
}

const checkSuperAdmin = (req: Request, res: Response, next: NextFunction): void => {
  const user = req.user as SuperAdminClaims | undefined;

  if (user?.is_super_admin !== true) {
    res.status(403).json({ success: false, message: 'Super admin access required' });
    return;
  }

  next();
};

export default checkSuperAdmin;

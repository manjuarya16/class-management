import { Router, Request, Response } from 'express';
import organizationService from "@src/services/organizationService";
import { jwtAuth } from '@src/passport/passport';
 
const organizationRouter = Router();

organizationRouter.get('/', (req: Request, res: Response) => {
    organizationService.getOrganizations(req, res);
});

organizationRouter.get('/profile', jwtAuth, (req: Request, res: Response) => {
    organizationService.getInstitutionProfile(req, res);
});

organizationRouter.get('/subscription', jwtAuth, (req: Request, res: Response) => {
    organizationService.getInstitutionSubscription(req, res);
});

organizationRouter.put('/profile', jwtAuth, (req: Request, res: Response) => {
    organizationService.updateInstitutionProfile(req, res);
});

organizationRouter.post('/profile/upload', jwtAuth, (req: Request, res: Response) => {
    organizationService.uploadInstitutionBrandingImage(req, res);
});

organizationRouter.put('/organizations/:id', (req: Request, res: Response) => {
    organizationService.updateOrganization(req, res);
});
 
export default organizationRouter;
 


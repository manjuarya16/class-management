import { Router, Request, Response } from 'express';

import commonService from '@src/services/commonService';
import { jwtAuth } from '@src/passport/passport';

const commonRouter = Router();

commonRouter.get('/getCourses', jwtAuth, (req: Request, res: Response) => {
  commonService.getCourses(req, res);
});

commonRouter.get('/getBranches', jwtAuth, (req: Request, res: Response) => {
  commonService.getBranches(req, res);
});

commonRouter.get('/getBatches', jwtAuth, (req: Request, res: Response) => {
  commonService.getBatches(req, res);
});

commonRouter.get('/getStates', (req: Request, res: Response) => {
  commonService.getStates(req, res);
});

commonRouter.get('/getCities', (req: Request, res: Response) => {
  commonService.getCities(req, res);
});

commonRouter.get('/getStateCities', (req: Request, res: Response) => {
  commonService.getStateCities(req, res);
});

export default commonRouter;

import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission, requireRecordScope } from '@src/middleware/requireTenantPermission';
import enquiryService from '@src/services/enquiryService';
import validateZodBody from '@src/middleware/validateZodBody';
import { internalEnquirySchema } from '@src/schemas/internalEnquirySchema';
import { enquiryFollowUpSchema } from '@src/schemas/enquiryFollowUpSchema';
import { enquiryConversionSchema } from '@src/schemas/enquiryConversionSchema';
import { z } from 'zod';

const enquiryRouter = Router();

const enquiryAssignmentSchema = z.object({
  assigned_to: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().uuid('Please select a valid staff member').nullable(),
  ),
});

enquiryRouter.post('/', jwtAuth, requirePermission('admissions', 'can_add'), validateZodBody(internalEnquirySchema), enquiryService.create);
enquiryRouter.get('/staff-options', jwtAuth, requirePermission('admissions', 'can_view'), enquiryService.listStaffOptions);
enquiryRouter.get('/reports', jwtAuth, requireAnyPermission([['admissions', 'can_view'], ['reports', 'can_view']]), enquiryService.getReports);
enquiryRouter.post(
  '/:id/convert',
  jwtAuth,
  requireAnyPermission([['admissions', 'can_add'], ['admissions', 'can_edit']]),
  requireRecordScope('enquiry'),
  validateZodBody(enquiryConversionSchema),
  enquiryService.convertToAdmission,
);
enquiryRouter.get('/', jwtAuth, requireAnyPermission([['admissions', 'can_view'], ['dashboard', 'can_view']]), enquiryService.list);
enquiryRouter.get('/:id/activities', jwtAuth, requirePermission('admissions', 'can_view'), requireRecordScope('enquiry'), enquiryService.listActivities);
enquiryRouter.get('/:id/followups', jwtAuth, requirePermission('admissions', 'can_view'), requireRecordScope('enquiry'), enquiryService.listFollowUps);
enquiryRouter.post(
  '/:id/followups',
  jwtAuth,
  requirePermission('admissions', 'can_edit'),
  requireRecordScope('enquiry'),
  validateZodBody(enquiryFollowUpSchema),
  enquiryService.createFollowUp,
);
enquiryRouter.patch('/:id/assign', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('enquiry'), enquiryService.assignStaff);
enquiryRouter.post('/:id/followups/reminder-email', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('enquiry'), enquiryService.sendFollowUpReminderEmail);
enquiryRouter.patch('/:id/contact', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('enquiry'), enquiryService.markContacted);
enquiryRouter.patch(
  '/:id/assign',
  jwtAuth,
  requirePermission('admissions', 'can_edit'),
  requireRecordScope('enquiry'),
  validateZodBody(enquiryAssignmentSchema),
  enquiryService.assign,
);
enquiryRouter.patch('/:id', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('enquiry'), validateZodBody(internalEnquirySchema), enquiryService.update);
enquiryRouter.delete('/:id', jwtAuth, requirePermission('admissions', 'can_delete'), requireRecordScope('enquiry'), enquiryService.remove);
enquiryRouter.patch('/:id/close', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('enquiry'), enquiryService.close);
enquiryRouter.patch('/:id/reopen', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('enquiry'), enquiryService.reopen);
enquiryRouter.get('/:id', jwtAuth, requirePermission('admissions', 'can_view'), requireRecordScope('enquiry'), enquiryService.getById);

export default enquiryRouter;

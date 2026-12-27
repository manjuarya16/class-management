"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const enquiryService_1 = __importDefault(require("@src/services/enquiryService"));
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const internalEnquirySchema_1 = require("@src/schemas/internalEnquirySchema");
const enquiryFollowUpSchema_1 = require("@src/schemas/enquiryFollowUpSchema");
const enquiryConversionSchema_1 = require("@src/schemas/enquiryConversionSchema");
const zod_1 = require("zod");
const enquiryRouter = (0, express_1.Router)();
const enquiryAssignmentSchema = zod_1.z.object({
    assigned_to: zod_1.z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? null : value), zod_1.z.string().uuid('Please select a valid staff member').nullable()),
});
enquiryRouter.post('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_add'), (0, validateZodBody_1.default)(internalEnquirySchema_1.internalEnquirySchema), enquiryService_1.default.create);
enquiryRouter.get('/staff-options', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_view'), enquiryService_1.default.listStaffOptions);
enquiryRouter.get('/reports', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_view'], ['reports', 'can_view']]), enquiryService_1.default.getReports);
enquiryRouter.post('/:id/convert', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_add'], ['admissions', 'can_edit']]), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), (0, validateZodBody_1.default)(enquiryConversionSchema_1.enquiryConversionSchema), enquiryService_1.default.convertToAdmission);
enquiryRouter.get('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_view'], ['dashboard', 'can_view']]), enquiryService_1.default.list);
enquiryRouter.get('/:id/activities', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_view'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), enquiryService_1.default.listActivities);
enquiryRouter.get('/:id/followups', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_view'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), enquiryService_1.default.listFollowUps);
enquiryRouter.post('/:id/followups', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), (0, validateZodBody_1.default)(enquiryFollowUpSchema_1.enquiryFollowUpSchema), enquiryService_1.default.createFollowUp);
enquiryRouter.patch('/:id/assign', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), enquiryService_1.default.assignStaff);
enquiryRouter.post('/:id/followups/reminder-email', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), enquiryService_1.default.sendFollowUpReminderEmail);
enquiryRouter.patch('/:id/contact', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), enquiryService_1.default.markContacted);
enquiryRouter.patch('/:id/assign', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), (0, validateZodBody_1.default)(enquiryAssignmentSchema), enquiryService_1.default.assign);
enquiryRouter.patch('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), (0, validateZodBody_1.default)(internalEnquirySchema_1.internalEnquirySchema), enquiryService_1.default.update);
enquiryRouter.delete('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_delete'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), enquiryService_1.default.remove);
enquiryRouter.patch('/:id/close', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), enquiryService_1.default.close);
enquiryRouter.patch('/:id/reopen', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), enquiryService_1.default.reopen);
enquiryRouter.get('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_view'), (0, requireTenantPermission_1.requireRecordScope)('enquiry'), enquiryService_1.default.getById);
exports.default = enquiryRouter;
//# sourceMappingURL=enquiryRoute.js.map
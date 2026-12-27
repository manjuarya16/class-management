"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const uploadMiddleware_1 = require("@src/middleware/uploadMiddleware");
const teacherPortalService_1 = __importDefault(require("@src/services/teacherPortalService"));
const payrollService_1 = __importDefault(require("@src/services/payrollService"));
const timetableSubstitutionService_1 = __importDefault(require("@src/services/timetableSubstitutionService"));
const teacherPortalRouter = (0, express_1.Router)();
teacherPortalRouter.use(passport_1.jwtAuth);
teacherPortalRouter.get('/dashboard', (0, requireTenantPermission_1.requirePermission)('teacher_portal', 'can_view'), teacherPortalService_1.default.getDashboard);
teacherPortalRouter.get('/courses-batches', (0, requireTenantPermission_1.requirePermission)(['courses', 'batches', 'teacher_portal'], 'can_view'), teacherPortalService_1.default.getCoursesAndBatches);
teacherPortalRouter.get('/timetable', (0, requireTenantPermission_1.requireAnyPermission)([['teacher_portal', 'can_view'], ['timetable', 'can_view'], ['menu.timetable_management', 'can_view']]), teacherPortalService_1.default.getTimetable);
teacherPortalRouter.get('/substitution-requests', (0, requireTenantPermission_1.requirePermission)('teacher_portal', 'can_view'), timetableSubstitutionService_1.default.listMyRequests);
teacherPortalRouter.patch('/substitution-requests/:substitutionId', (0, requireTenantPermission_1.requirePermission)('teacher_portal', 'can_edit'), timetableSubstitutionService_1.default.respondToRequest);
teacherPortalRouter.get('/teaching-sessions', (0, requireTenantPermission_1.requireAnyPermission)([['teacher_portal', 'can_view'], ['timetable', 'can_view'], ['menu.timetable_management', 'can_view']]), payrollService_1.default.listMyTeachingSessions);
teacherPortalRouter.post('/teaching-sessions', (0, requireTenantPermission_1.requirePermission)('teacher_portal', 'can_add'), payrollService_1.default.submitTeachingSession);
teacherPortalRouter.get('/students', (0, requireTenantPermission_1.requirePermission)('teacher_portal', 'can_view'), (0, requireTenantPermission_1.requirePermission)('students', 'can_view'), teacherPortalService_1.default.getMyStudents);
teacherPortalRouter.get('/performance', (0, requireTenantPermission_1.requirePermission)('teacher_portal', 'can_view'), (0, requireTenantPermission_1.requirePermission)('examinations', 'can_view'), teacherPortalService_1.default.getPerformanceTracking);
teacherPortalRouter.get('/study-materials', (0, requireTenantPermission_1.requirePermission)('teacher_portal', 'can_view'), teacherPortalService_1.default.listStudyMaterials);
teacherPortalRouter.post('/study-materials', (0, requireTenantPermission_1.requirePermission)('teacher_portal', 'can_add'), uploadMiddleware_1.uploadStudyMaterial.single('file'), teacherPortalService_1.default.createStudyMaterial);
teacherPortalRouter.delete('/study-materials/:id', (0, requireTenantPermission_1.requirePermission)('teacher_portal', 'can_delete'), teacherPortalService_1.default.deleteStudyMaterial);
exports.default = teacherPortalRouter;
//# sourceMappingURL=teacherPortalRoute.js.map
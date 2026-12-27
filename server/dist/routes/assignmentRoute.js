"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const assignmentSchema_1 = require("@src/schemas/assignmentSchema");
const assignmentService_1 = __importDefault(require("@src/services/assignmentService"));
const assignmentRouter = (0, express_1.Router)();
assignmentRouter.get('/options', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('learning', 'can_view'), assignmentService_1.default.options);
assignmentRouter.get('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('learning', 'can_view'), assignmentService_1.default.list);
assignmentRouter.post('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('learning', 'can_add'), (0, validateZodBody_1.default)(assignmentSchema_1.assignmentInputSchema), assignmentService_1.default.create);
assignmentRouter.put('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('learning', 'can_edit'), (0, validateZodBody_1.default)(assignmentSchema_1.assignmentInputSchema), assignmentService_1.default.update);
assignmentRouter.post('/:id/publish', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('learning', 'can_edit'), assignmentService_1.default.publish);
assignmentRouter.patch('/:id/status', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('learning', 'can_edit'), (0, validateZodBody_1.default)(assignmentSchema_1.assignmentStatusSchema), assignmentService_1.default.updateStatus);
assignmentRouter.delete('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('learning', 'can_delete'), assignmentService_1.default.remove);
assignmentRouter.get('/:id/submissions', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('learning', 'can_view'), assignmentService_1.default.listSubmissions);
assignmentRouter.put('/:id/submissions/:submissionId/grade', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('learning', 'can_edit'), (0, validateZodBody_1.default)(assignmentSchema_1.assignmentGradeSchema), assignmentService_1.default.gradeSubmission);
assignmentRouter.get('/:id/files/:fileId', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('learning', 'can_view'), assignmentService_1.default.downloadStaffFile);
exports.default = assignmentRouter;
//# sourceMappingURL=assignmentRoute.js.map
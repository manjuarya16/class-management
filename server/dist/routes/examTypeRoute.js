"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const examTypeSchema_1 = require("@src/schemas/examTypeSchema");
const examTypeService_1 = __importDefault(require("@src/services/examTypeService"));
const examTypeRouter = (0, express_1.Router)();
const examView = (0, requireTenantPermission_1.requireAnyPermission)([['examinations', 'can_view'], ['courses', 'can_view'], ['dashboard', 'can_view']]);
examTypeRouter.get('/', passport_1.jwtAuth, examView, examTypeService_1.default.list);
examTypeRouter.post('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('examinations', 'can_add'), (0, validateZodBody_1.default)(examTypeSchema_1.examTypeInputSchema), examTypeService_1.default.create);
examTypeRouter.put('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('examinations', 'can_edit'), (0, validateZodBody_1.default)(examTypeSchema_1.examTypeInputSchema), examTypeService_1.default.update);
examTypeRouter.delete('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('examinations', 'can_delete'), examTypeService_1.default.remove);
exports.default = examTypeRouter;
//# sourceMappingURL=examTypeRoute.js.map
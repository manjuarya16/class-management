"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const gradeSchema_1 = require("@src/schemas/gradeSchema");
const gradeService_1 = __importDefault(require("@src/services/gradeService"));
const gradeRouter = (0, express_1.Router)();
const examView = (0, requireTenantPermission_1.requireAnyPermission)([["examinations", "can_view"], ["courses", "can_view"], ["dashboard", "can_view"]]);
gradeRouter.get("/", passport_1.jwtAuth, examView, gradeService_1.default.list);
gradeRouter.post("/standard", passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([["examinations", "can_add"], ["examinations", "can_edit"]]), gradeService_1.default.applyStandardScale);
gradeRouter.post("/", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)("examinations", "can_add"), (0, validateZodBody_1.default)(gradeSchema_1.gradeInputSchema), gradeService_1.default.create);
gradeRouter.put("/:id", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)("examinations", "can_edit"), (0, validateZodBody_1.default)(gradeSchema_1.gradeInputSchema), gradeService_1.default.update);
gradeRouter.delete("/:id", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)("examinations", "can_delete"), gradeService_1.default.remove);
exports.default = gradeRouter;
//# sourceMappingURL=gradeRoute.js.map
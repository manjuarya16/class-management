"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const examConfigurationSchema_1 = require("@src/schemas/examConfigurationSchema");
const examConfigurationService_1 = __importDefault(require("@src/services/examConfigurationService"));
const examConfigurationRouter = (0, express_1.Router)();
const examView = (0, requireTenantPermission_1.requireAnyPermission)([["examinations", "can_view"], ["courses", "can_view"], ["dashboard", "can_view"]]);
examConfigurationRouter.get("/list", passport_1.jwtAuth, examView, examConfigurationService_1.default.list);
examConfigurationRouter.get("/", passport_1.jwtAuth, examView, examConfigurationService_1.default.get);
examConfigurationRouter.delete("/:id", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)("examinations", "can_delete"), examConfigurationService_1.default.delete);
examConfigurationRouter.put("/", passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([["examinations", "can_add"], ["examinations", "can_edit"]]), (0, validateZodBody_1.default)(examConfigurationSchema_1.examConfigurationSchema), examConfigurationService_1.default.save);
exports.default = examConfigurationRouter;
//# sourceMappingURL=examConfigurationRoute.js.map
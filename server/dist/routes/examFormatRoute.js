"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const examFormatSchema_1 = require("@src/schemas/examFormatSchema");
const examFormatService_1 = __importDefault(require("@src/services/examFormatService"));
const examFormatRouter = (0, express_1.Router)();
const examView = (0, requireTenantPermission_1.requireAnyPermission)([["examinations", "can_view"], ["courses", "can_view"], ["dashboard", "can_view"]]);
examFormatRouter.get("/", passport_1.jwtAuth, examView, examFormatService_1.default.list);
examFormatRouter.post("/", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)("examinations", "can_add"), (0, validateZodBody_1.default)(examFormatSchema_1.examFormatInputSchema), examFormatService_1.default.create);
examFormatRouter.put("/:id", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)("examinations", "can_edit"), (0, validateZodBody_1.default)(examFormatSchema_1.examFormatInputSchema), examFormatService_1.default.update);
examFormatRouter.delete("/:id", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)("examinations", "can_delete"), examFormatService_1.default.remove);
exports.default = examFormatRouter;
//# sourceMappingURL=examFormatRoute.js.map
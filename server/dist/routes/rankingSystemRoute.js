"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const rankingSystemSchema_1 = require("@src/schemas/rankingSystemSchema");
const rankingSystemService_1 = __importDefault(require("@src/services/rankingSystemService"));
const rankingSystemRouter = (0, express_1.Router)();
const examView = (0, requireTenantPermission_1.requireAnyPermission)([["examinations", "can_view"], ["courses", "can_view"], ["dashboard", "can_view"]]);
rankingSystemRouter.get("/", passport_1.jwtAuth, examView, rankingSystemService_1.default.list);
rankingSystemRouter.post("/", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)("examinations", "can_add"), (0, validateZodBody_1.default)(rankingSystemSchema_1.rankingSystemInputSchema), rankingSystemService_1.default.create);
rankingSystemRouter.put("/:id", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)("examinations", "can_edit"), (0, validateZodBody_1.default)(rankingSystemSchema_1.rankingSystemInputSchema), rankingSystemService_1.default.update);
rankingSystemRouter.delete("/:id", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)("examinations", "can_delete"), rankingSystemService_1.default.remove);
exports.default = rankingSystemRouter;
//# sourceMappingURL=rankingSystemRoute.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const authService_1 = __importDefault(require("@src/services/authService"));
const validateBody_1 = __importDefault(require("@src/middleware/validateBody"));
const authSchemas_1 = require("@src/schemas/authSchemas");
const passport_1 = require("@src/passport/passport");
const authRouter = (0, express_1.Router)();
authRouter.post('/login', (0, validateBody_1.default)(authSchemas_1.tenantLoginSchema), authService_1.default.login);
authRouter.get('/me', passport_1.jwtAuth, authService_1.default.me);
authRouter.post('/switch-role', passport_1.jwtAuth, authService_1.default.switchRole);
authRouter.post('/logout', passport_1.jwtAuth, authService_1.default.logout);
exports.default = authRouter;
//# sourceMappingURL=authRoute.js.map
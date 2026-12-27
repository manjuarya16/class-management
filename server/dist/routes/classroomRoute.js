"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const classroomSchema_1 = require("@src/schemas/classroomSchema");
const classroomService_1 = __importDefault(require("@src/services/classroomService"));
const classroomRouter = (0, express_1.Router)();
const classroomView = (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_view'], ['batches', 'can_view'], ['dashboard', 'can_view']]);
const classroomAdd = (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_add'], ['batches', 'can_add']]);
const classroomEdit = (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_edit'], ['batches', 'can_edit']]);
const classroomDelete = (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_delete'], ['batches', 'can_delete']]);
classroomRouter.get('/', passport_1.jwtAuth, classroomView, classroomService_1.default.list);
classroomRouter.get('/:id', passport_1.jwtAuth, classroomView, classroomService_1.default.get);
classroomRouter.post('/', passport_1.jwtAuth, classroomAdd, (0, validateZodBody_1.default)(classroomSchema_1.classroomInputSchema), classroomService_1.default.create);
classroomRouter.put('/:id', passport_1.jwtAuth, classroomEdit, (0, validateZodBody_1.default)(classroomSchema_1.classroomInputSchema), classroomService_1.default.update);
classroomRouter.delete('/:id', passport_1.jwtAuth, classroomDelete, classroomService_1.default.remove);
exports.default = classroomRouter;
//# sourceMappingURL=classroomRoute.js.map
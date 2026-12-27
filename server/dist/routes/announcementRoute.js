"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const announcementSchema_1 = require("@src/schemas/announcementSchema");
const announcementService_1 = __importDefault(require("@src/services/announcementService"));
const announcementRouter = (0, express_1.Router)();
const viewAnnouncement = (0, requireTenantPermission_1.requireAnyPermission)([['communication', 'can_view'], ['dashboard', 'can_view']]);
announcementRouter.get('/', passport_1.jwtAuth, viewAnnouncement, announcementService_1.default.list);
announcementRouter.post('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('communication', 'can_add'), (0, validateZodBody_1.default)(announcementSchema_1.announcementInputSchema), announcementService_1.default.create);
announcementRouter.get('/:id', passport_1.jwtAuth, viewAnnouncement, announcementService_1.default.getById);
announcementRouter.put('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('communication', 'can_edit'), (0, validateZodBody_1.default)(announcementSchema_1.announcementUpdateSchema), announcementService_1.default.update);
announcementRouter.patch('/:id/status', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('communication', 'can_edit'), (0, validateZodBody_1.default)(announcementSchema_1.announcementStatusSchema), announcementService_1.default.updateStatus);
announcementRouter.delete('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('communication', 'can_delete'), announcementService_1.default.remove);
exports.default = announcementRouter;
//# sourceMappingURL=announcementRoute.js.map
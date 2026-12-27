"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const organizationService_1 = __importDefault(require("@src/services/organizationService"));
const passport_1 = require("@src/passport/passport");
const organizationRouter = (0, express_1.Router)();
organizationRouter.get('/', (req, res) => {
    organizationService_1.default.getOrganizations(req, res);
});
organizationRouter.get('/profile', passport_1.jwtAuth, (req, res) => {
    organizationService_1.default.getInstitutionProfile(req, res);
});
organizationRouter.get('/subscription', passport_1.jwtAuth, (req, res) => {
    organizationService_1.default.getInstitutionSubscription(req, res);
});
organizationRouter.put('/profile', passport_1.jwtAuth, (req, res) => {
    organizationService_1.default.updateInstitutionProfile(req, res);
});
organizationRouter.post('/profile/upload', passport_1.jwtAuth, (req, res) => {
    organizationService_1.default.uploadInstitutionBrandingImage(req, res);
});
organizationRouter.put('/organizations/:id', (req, res) => {
    organizationService_1.default.updateOrganization(req, res);
});
exports.default = organizationRouter;
//# sourceMappingURL=organizationRoute.js.map
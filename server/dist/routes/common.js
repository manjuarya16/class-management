"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const commonService_1 = __importDefault(require("@src/services/commonService"));
const passport_1 = require("@src/passport/passport");
const commonRouter = (0, express_1.Router)();
commonRouter.get('/getCourses', passport_1.jwtAuth, (req, res) => {
    commonService_1.default.getCourses(req, res);
});
commonRouter.get('/getBranches', passport_1.jwtAuth, (req, res) => {
    commonService_1.default.getBranches(req, res);
});
commonRouter.get('/getBatches', passport_1.jwtAuth, (req, res) => {
    commonService_1.default.getBatches(req, res);
});
commonRouter.get('/getStates', (req, res) => {
    commonService_1.default.getStates(req, res);
});
commonRouter.get('/getCities', (req, res) => {
    commonService_1.default.getCities(req, res);
});
commonRouter.get('/getStateCities', (req, res) => {
    commonService_1.default.getStateCities(req, res);
});
exports.default = commonRouter;
//# sourceMappingURL=common.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const pino_1 = __importDefault(require("pino"));
const db_1 = __importDefault(require("@src/db/db"));
const logger = (0, pino_1.default)();
const healthRouter = (0, express_1.Router)();
healthRouter.get('/', async (_req, res) => {
    try {
        const client = await db_1.default.connect();
        client.release();
        res.status(200).json({
            success: true,
            status: 'ok',
            timestamp: new Date().toISOString(),
            checks: {
                database: 'ok',
            },
        });
    }
    catch (error) {
        logger.error({ error }, 'Health check failed');
        res.status(503).json({
            success: false,
            status: 'error',
            timestamp: new Date().toISOString(),
            checks: {
                database: 'error',
            },
        });
    }
});
exports.default = healthRouter;
//# sourceMappingURL=healthRoute.js.map
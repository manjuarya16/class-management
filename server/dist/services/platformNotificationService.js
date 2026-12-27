"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPlatformNotification = void 0;
const pino_1 = __importDefault(require("pino"));
const db_1 = __importDefault(require("@src/db/db"));
const logger = (0, pino_1.default)();
const createPlatformNotification = async (notification, client) => {
    try {
        await (client ?? db_1.default).query(`INSERT INTO public.platform_notifications (title, message, type)
       VALUES ($1::text, $2::text, $3::text)`, [
            notification.title.trim().slice(0, 200),
            notification.message.trim().slice(0, 2000),
            notification.type,
        ]);
        return true;
    }
    catch (error) {
        logger.error({ err: error, type: notification.type }, 'Platform activity notification could not be recorded');
        return false;
    }
};
exports.createPlatformNotification = createPlatformNotification;
//# sourceMappingURL=platformNotificationService.js.map
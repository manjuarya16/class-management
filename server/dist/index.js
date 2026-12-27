"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
require("./registerDistPaths");
const db_1 = require("@src/db/db");
const redis_1 = require("@src/config/redis");
const app_1 = __importDefault(require("@src/app"));
const feeManagementService_1 = require("@src/services/feeManagementService");
const timetableOccurrenceService_1 = require("@src/services/timetableOccurrenceService");
const PORT = process.env.PORT || 5000;
const startServer = async () => {
    try {
        await (0, db_1.verifyInitialConnection)();
    }
    catch (error) {
        console.error('PostgreSQL is unavailable; HTTP server was not started:', error);
        process.exitCode = 1;
        return;
    }
    (0, redis_1.connectRedis)().catch((error) => {
        console.error('Redis connection failed:', error);
    });
    app_1.default.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
        if (process.env.DISABLE_AUTO_FEE_REMINDERS !== 'true') {
            const runReminders = () => {
                (0, feeManagementService_1.runDailyAutoFeeRemindersJob)().catch((err) => {
                    console.error('Automated fee reminder run error:', err);
                });
            };
            setTimeout(runReminders, 60_000).unref();
            setInterval(runReminders, 24 * 60 * 60 * 1000).unref();
        }
        if (process.env.DISABLE_ONLINE_PAYMENT_CLEANUP !== 'true') {
            const runCleanup = () => {
                (0, feeManagementService_1.reconcileStaleOnlinePendingPayments)().catch((err) => {
                    console.error('Stale online pending payment cleanup error:', err);
                });
            };
            setTimeout(runCleanup, 90_000).unref();
            setInterval(runCleanup, 60 * 60 * 1000).unref();
        }
        if (process.env.DISABLE_TIMETABLE_OCCURRENCE_GENERATION !== 'true') {
            const generateOccurrences = () => {
                (0, timetableOccurrenceService_1.runDailyTimetableOccurrenceGenerationJob)()
                    .then((result) => {
                    if (result.generated > 0) {
                        console.info(`Generated ${result.generated} timetable occurrence(s).`);
                    }
                })
                    .catch((err) => {
                    console.error('Timetable occurrence generation error:', err);
                });
            };
            setTimeout(generateOccurrences, 60_000).unref();
            setInterval(generateOccurrences, 24 * 60 * 60 * 1000).unref();
        }
    });
};
void startServer();
//# sourceMappingURL=index.js.map
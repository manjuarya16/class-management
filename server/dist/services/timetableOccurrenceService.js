"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runDailyTimetableOccurrenceGenerationJob = void 0;
const db_1 = __importDefault(require("@src/db/db"));
const occurrenceGenerationLockKey = 850341927;
const runDailyTimetableOccurrenceGenerationJob = async () => {
    const client = await db_1.default.connect();
    let transactionOpen = false;
    try {
        await client.query('BEGIN');
        transactionOpen = true;
        const lockResult = await client.query('SELECT pg_try_advisory_xact_lock($1::bigint) AS locked', [occurrenceGenerationLockKey]);
        if (lockResult.rows[0]?.locked !== true) {
            await client.query('ROLLBACK');
            transactionOpen = false;
            return { skipped: true, generated: 0 };
        }
        const generationResult = await client.query('SELECT public.generate_timetable_occurrences() AS generated');
        await client.query('COMMIT');
        transactionOpen = false;
        return {
            skipped: false,
            generated: Number(generationResult.rows[0]?.generated || 0),
        };
    }
    catch (error) {
        if (transactionOpen)
            await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
};
exports.runDailyTimetableOccurrenceGenerationJob = runDailyTimetableOccurrenceGenerationJob;
//# sourceMappingURL=timetableOccurrenceService.js.map
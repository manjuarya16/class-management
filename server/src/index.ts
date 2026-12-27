import dotenv from 'dotenv';
dotenv.config();

import './registerDistPaths';
import { verifyInitialConnection } from '@src/db/db';
import { connectRedis } from '@src/config/redis';

import app from '@src/app';
import {
  reconcileStaleOnlinePendingPayments,
  runDailyAutoFeeRemindersJob,
} from '@src/services/feeManagementService';
import { runDailyTimetableOccurrenceGenerationJob } from '@src/services/timetableOccurrenceService';

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await verifyInitialConnection();
  } catch (error) {
    console.error('PostgreSQL is unavailable; HTTP server was not started:', error);
    process.exitCode = 1;
    return;
  }

  connectRedis().catch((error) => {
    console.error('Redis connection failed:', error);
  });

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    if (process.env.DISABLE_AUTO_FEE_REMINDERS !== 'true') {
      const runReminders = () => {
        runDailyAutoFeeRemindersJob().catch((err) => {
          console.error('Automated fee reminder run error:', err);
        });
      };
      setTimeout(runReminders, 60_000).unref();
      setInterval(runReminders, 24 * 60 * 60 * 1000).unref();
    }

    if (process.env.DISABLE_ONLINE_PAYMENT_CLEANUP !== 'true') {
      const runCleanup = () => {
        reconcileStaleOnlinePendingPayments().catch((err) => {
          console.error('Stale online pending payment cleanup error:', err);
        });
      };
      setTimeout(runCleanup, 90_000).unref();
      setInterval(runCleanup, 60 * 60 * 1000).unref();
    }

    if (process.env.DISABLE_TIMETABLE_OCCURRENCE_GENERATION !== 'true') {
      const generateOccurrences = () => {
        runDailyTimetableOccurrenceGenerationJob()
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

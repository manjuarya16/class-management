import type { PoolClient } from 'pg';
import pino from 'pino';
import pool from '@src/db/db';

const logger = pino();

export type PlatformNotificationType = 'info' | 'success' | 'warning' | 'critical';

interface PlatformNotificationInput {
  title: string;
  message: string;
  type: PlatformNotificationType;
}

export const createPlatformNotification = async (
  notification: PlatformNotificationInput,
  client?: PoolClient
): Promise<boolean> => {
  try {
    await (client ?? pool).query(
      `INSERT INTO public.platform_notifications (title, message, type)
       VALUES ($1::text, $2::text, $3::text)`,
      [
        notification.title.trim().slice(0, 200),
        notification.message.trim().slice(0, 2000),
        notification.type,
      ]
    );
    return true;
  } catch (error: unknown) {
    logger.error(
      { err: error, type: notification.type },
      'Platform activity notification could not be recorded'
    );
    return false;
  }
};

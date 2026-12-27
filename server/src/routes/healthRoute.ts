import { Router } from 'express';
import pino from 'pino';

import pool from '@src/db/db';

const logger = pino();
const healthRouter = Router();

healthRouter.get('/', async (_req, res): Promise<void> => {
  try {
    const client = await pool.connect();
    client.release();

    res.status(200).json({
      success: true,
      status: 'ok',
      timestamp: new Date().toISOString(),
      checks: {
        database: 'ok',
      },
    });
  } catch (error: unknown) {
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

export default healthRouter;

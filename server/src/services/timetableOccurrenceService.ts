import pool from '@src/db/db';

const occurrenceGenerationLockKey = 850341927;

export const runDailyTimetableOccurrenceGenerationJob = async (): Promise<{
  skipped: boolean;
  generated: number;
}> => {
  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query('BEGIN');
    transactionOpen = true;

    const lockResult = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_xact_lock($1::bigint) AS locked',
      [occurrenceGenerationLockKey],
    );
    if (lockResult.rows[0]?.locked !== true) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return { skipped: true, generated: 0 };
    }

    const generationResult = await client.query<{ generated: number }>(
      'SELECT public.generate_timetable_occurrences() AS generated',
    );
    await client.query('COMMIT');
    transactionOpen = false;

    return {
      skipped: false,
      generated: Number(generationResult.rows[0]?.generated || 0),
    };
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

import type { Database } from '../types';

export const exerciseMergesMigration = {
  id: 16,
  async up(db: Database): Promise<void> {
    await db.execute(`CREATE TABLE IF NOT EXISTS exercise_merges (
      source_id TEXT PRIMARY KEY,
      target_id TEXT NOT NULL,
      source_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );`);
    await db.execute('CREATE INDEX IF NOT EXISTS idx_exercise_merges_target_id ON exercise_merges(target_id);');
  },
};

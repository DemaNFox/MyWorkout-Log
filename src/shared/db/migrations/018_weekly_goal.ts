import type { Database } from '../types';
export const weeklyGoalMigration = {
  id: 18,
  async up(db: Database) {
    await db.execute(
      'ALTER TABLE settings ADD COLUMN weekly_goal INTEGER NOT NULL DEFAULT 0 CHECK (weekly_goal BETWEEN 0 AND 7)',
    );
  },
};

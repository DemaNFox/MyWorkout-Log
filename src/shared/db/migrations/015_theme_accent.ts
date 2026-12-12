import type { Database } from '../types';

export const themeAccentMigration = {
  id: 15,
  async up(db: Database): Promise<void> {
    await db.execute("ALTER TABLE settings ADD COLUMN theme_accent TEXT NOT NULL DEFAULT 'green'");
  },
};

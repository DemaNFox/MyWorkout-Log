import { runMigrations } from '@shared/db/migrations';
import { MemoryDatabase } from '@shared/testing/memoryDatabase';
import { getThemeColors } from '@shared/ui/theme';

import { SettingsRepository } from './settingsRepository';

it('persists an accent while keeping the selected light or dark mode', async () => {
  const db = new MemoryDatabase();
  await runMigrations(db);
  const repository = new SettingsRepository(db);
  const original = await repository.get();
  expect(original).toMatchObject({ themeMode: 'light', themeAccent: 'green' });

  await repository.update({ ...original, themeMode: 'dark', themeAccent: 'violet' });
  expect(await repository.get()).toMatchObject({ themeMode: 'dark', themeAccent: 'violet' });
  expect(getThemeColors('dark', 'violet').primary).toBe('#cca7f2');
  expect(getThemeColors('light', 'blue').background).not.toBe(getThemeColors('light', 'green').background);
});

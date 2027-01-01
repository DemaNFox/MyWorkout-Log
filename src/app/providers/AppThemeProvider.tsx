import { type PropsWithChildren, useEffect, useMemo, useState } from 'react';

import { setTimerAppearance } from '@shared/lib/timerAlert';
import { useDatabase } from '@app/providers/DatabaseProvider';
import { SettingsRepository } from '@entities/settings/repository/settingsRepository';
import { getThemeColors, ThemeContext, type ThemeAccent, type ThemeMode } from '@shared/ui/theme';

export const AppThemeProvider = ({ children }: PropsWithChildren) => {
  const db = useDatabase();
  const [appearance, setAppearance] = useState<{ mode: ThemeMode; accent: ThemeAccent }>({ mode: 'light', accent: 'green' });

  useEffect(() => {
    void new SettingsRepository(db).get().then(settings => setAppearance({ mode: settings.themeMode, accent: settings.themeAccent }));
  }, [db]);

  useEffect(() => {
    setTimerAppearance(appearance.mode, appearance.accent);
  }, [appearance]);

  const value = useMemo(
    () => ({
      mode: appearance.mode,
      accent: appearance.accent,
      colors: getThemeColors(appearance.mode, appearance.accent),
      setAppearance: async (nextMode: ThemeMode, nextAccent: ThemeAccent) => {
        const repository = new SettingsRepository(db);
        const settings = await repository.get();
        await repository.update({ ...settings, themeMode: nextMode, themeAccent: nextAccent });
        setAppearance({ mode: nextMode, accent: nextAccent });
      },
    }),
    [db, appearance],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

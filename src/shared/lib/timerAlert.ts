import { Alert, NativeEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import type { TimerAlertMode, UserSettings } from '@entities/settings/model/types';
import type { ThemeMode, ThemeAccent } from '@shared/ui/theme';

type WorkoutTimerSoundModule = {
  cancelScheduledTimerAlert: () => void;
  isTimerAlertActive: () => Promise<boolean>;
  pickNotificationSound: () => Promise<{ uri: string | null; title: string | null }>;
  requestFullScreenAlertPermission: () => Promise<boolean>;
  scheduleTimerAlert: (delayMs: number, mode: TimerAlertMode, uri: string | null, volume: number,
    kind: string, theme: ThemeMode, accent: ThemeAccent) => void;
  testTimer: (mode: TimerAlertMode, uri: string | null, volume: number, theme: ThemeMode, accent: ThemeAccent) => Promise<boolean>;
};

const native = NativeModules.WorkoutTimerSound as WorkoutTimerSoundModule | undefined;
const emitter = native ? new NativeEventEmitter(NativeModules.WorkoutTimerSound) : null;

let appearance: {mode:ThemeMode; accent:ThemeAccent} = {mode:'light',accent:'green'};
export const setTimerAppearance = (mode: ThemeMode, accent: ThemeAccent) => {
  appearance = {mode,accent};
};
export const pickTimerSound = async () =>
  native?.pickNotificationSound() ?? { uri: null, title: null };

let asked = false;
export const requestTimerAlertPermission = async (manual = false): Promise<boolean> => {
  if (Platform.OS !== 'android') return true;
  if (asked && !manual) return true;
  asked = true;
  try {
    if (Platform.Version >= 33) {
      const key = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
      if (!(await PermissionsAndroid.check(key)) &&
          (await PermissionsAndroid.request(key)) !== PermissionsAndroid.RESULTS.GRANTED) {
        Alert.alert('Уведомления выключены', 'Разреши уведомления Workout Logger в настройках Android, чтобы видеть обратный отсчёт на экране блокировки.');
        return false;
      }
    }
    if (Platform.Version >= 34) return await native?.requestFullScreenAlertPermission() ?? false;
    return true;
  } catch {
    Alert.alert('Проверь разрешения таймера', 'В настройках Android разреши уведомления и полноэкранные оповещения.');
    return false;
  }
};

export const testTimer = async (s: UserSettings) => {
  if (!(await requestTimerAlertPermission(true))) return;
  try {
    if (!await native?.testTimer(s.timerAlert,s.timerSoundUri,s.timerSoundVolume,s.themeMode,s.themeAccent)) {
      Alert.alert('Таймер уже запущен', 'Дождись окончания отсчёта перед проверкой.');
    }
  } catch {
    Alert.alert('Проверка не запустилась', 'Проверь разрешения таймера в Android.');
  }
};

export const scheduleTimerAlert = (
  delayMs: number, mode: TimerAlertMode, soundUri: string | null, volume: number, kind: 'rest'|'exercise',
): void => {
  native?.scheduleTimerAlert(delayMs, mode, soundUri, volume, kind, appearance.mode, appearance.accent);
};
export const cancelScheduledTimerAlert = (): void => native?.cancelScheduledTimerAlert();
export const stopTimerSound = cancelScheduledTimerAlert;
export const isNativeTimerAlertActive = async (): Promise<boolean> =>
  native?.isTimerAlertActive() ?? false;

export const subscribeToNativeTimerAlertStopped = (onStopped: () => void): (() => void) => {
  const subscription = emitter?.addListener('timerAlertStopped', onStopped);
  return () => subscription?.remove();
};

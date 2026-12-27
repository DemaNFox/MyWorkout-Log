import type { Activity } from '../model/activity';

import { stamp, shiftDay } from './overview';

const DAY_MS = 86400000;
export const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export const localToday = () => stamp(new Date());
export const shift = shiftDay;

const weekday = (date: string) => (new Date(date).getUTCDay() + 6) % 7;
export const monday = (date: string) => shift(date, -weekday(date));

export function activityWindow(sessions: Activity[], first: string, weeks: number, today: string) {
  const dates = Array.from({ length: weeks * 7 }, (_, i) => shift(first, i));
  const end = shift(first, weeks * 7);
  const period = sessions.filter(
    (session) => session.date >= first && session.date < end && session.date <= today,
  );
  const byDate = new Map<string, Activity[]>();
  for (const session of period) {
    const items = byDate.get(session.date) ?? [];
    items.push(session);
    byDate.set(session.date, items);
  }
  const seconds = period.reduce((sum, session) => sum + (session.duration ?? 0), 0);
  return {
    dates,
    byDate,
    count: period.length,
    sets: period.reduce((sum, session) => sum + session.sets, 0),
    duration: period.some((session) => session.duration === null) ? null : seconds,
  };
}

export function trainingRhythm(window: ReturnType<typeof activityWindow>) {
  const active = window.dates.filter((day) => window.byDate.has(day));
  const gaps = active.slice(1).map((day, i) => (Date.parse(day) - Date.parse(active[i]!)) / DAY_MS);
  const days = weekdays.map((_, index) => active.filter((date) => weekday(date) === index).length);
  const popular = active.length ? weekdays.filter((_, index) => days[index] === Math.max(...days)) : [];
  let longest = 0;
  let streak = 0;
  for (let i = 0; i < window.dates.length; i += 7) {
    streak = window.dates.slice(i, i + 7).some((date) => window.byDate.has(date)) ? streak + 1 : 0;
    longest = Math.max(streak, longest);
  }
  return {
    popular,
    longest,
    averageGap: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null,
    maxGap: gaps.length ? Math.max(...gaps) : null,
    perWeek: (window.count * 7) / window.dates.length,
  };
}

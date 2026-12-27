import type { SessionActivity, Movement } from '../model/activity';
import type { MuscleGroup } from '@entities/exercise/model/types';

const muscles: Record<MuscleGroup, string> = {
  chest: 'Грудь',
  back: 'Спина',
  lats: 'Широчайшие',
  traps: 'Трапеции',
  shoulders: 'Плечи',
  front_delts: 'Передние дельты',
  side_delts: 'Средние дельты',
  rear_delts: 'Задние дельты',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  forearms: 'Предплечья',
  quads: 'Квадрицепсы',
  hamstrings: 'Задняя поверхность бедра',
  glutes: 'Ягодицы',
  calves: 'Икры',
  core: 'Корпус',
  abs: 'Пресс',
  lower_back: 'Поясница',
};
const dayMs = 86_400_000;
export const stamp = (now: Date) =>
  [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
export const shiftDay = (date: string, n: number) =>
  new Date(Date.parse(date + 'T00:00:00Z') + dayMs * n).toISOString().slice(0, 10);
export const shortDate = (date: string) => date.slice(8) + '.' + date.slice(5, 7);
export function totals(items: SessionActivity[]) {
  const timed = items.filter((s) => s.duration !== null);
  const seconds = timed.reduce((n, s) => n + (s.duration ?? 0), 0);
  return {
    count: items.length,
    sets: items.reduce((n, s) => n + s.sets, 0),
    minutes: timed.length === items.length ? Math.round(seconds / 60) : null,
    average: timed.length ? Math.round(seconds / 60 / timed.length) : null,
    timed: timed.length,
  };
}
export function overview(sessions: SessionActivity[], end: string, weeks: number) {
  function period(last: string, length: number) {
    const first = shiftDay(last, 1 - length);
    const records = sessions.filter((s) => s.date >= first && s.date <= last);
    return { first, last, records, ...totals(records) };
  }
  const current = period(end, 7 * weeks);
  const previous = period(shiftDay(current.first, -1), 7 * weeks);
  const buckets = Array.from({ length: weeks }, (_, i) => period(shiftDay(end, (i - weeks + 1) * 7), 7));
  const groups = new Map<string, { name: string; sets: number; last: string }>();
  const movements = new Map<string, { movement: Movement; dates: string[] }>();
  for (const session of current.records) {
    const seen = new Set<string>();
    for (const move of session.movements) {
      const group = muscles[move.muscle as MuscleGroup] ?? 'Без классификации';
      groups.set(group, {
        name: group,
        sets: (groups.get(group)?.sets ?? 0) + move.sets,
        last: session.date,
      });
      if (seen.has(move.key)) continue;
      seen.add(move.key);
      const item = movements.get(move.key) ?? { movement: move, dates: [] };
      item.dates.push(session.date);
      movements.set(move.key, item);
    }
  }
  const frequency = [...movements.values()]
    .map(({ movement, dates }) => {
      const last = dates[dates.length - 1]!;
      const interval =
        dates.length > 1
          ? Math.round((10 * (Date.parse(last) - Date.parse(dates[0]!))) / dayMs / (dates.length - 1)) / 10
          : null;
      return { ...movement, count: dates.length, last, interval };
    })
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
  return {
    current,
    previous,
    buckets,
    frequency,
    groups: [...groups.values()].sort((a, b) => b.sets - a.sets),
  };
}
export type Report = ReturnType<typeof overview>;

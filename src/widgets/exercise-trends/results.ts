import { selectExercisePerformance } from '@entities/analytics/lib/selectExercisePerformance';
import type { AnalyticsExercise } from '@entities/analytics/model/types';
import type { SetResult } from '@entities/analytics/repository/exerciseSets';

export function exerciseKey(x: AnalyticsExercise) {
  return JSON.stringify([x.exerciseId ?? x.name, x.metricType, x.measurementType, x.weightMode ?? null]);
}
export function exerciseMode(x: AnalyticsExercise) {
  if (x.metricType === 'duration') return 'На время';
  if (x.measurementType === 'bodyweight_reps') return 'Свой вес';
  if (x.measurementType === 'assisted_reps') return 'С помощью';
  return x.weightMode === 'per_dumbbell'
    ? 'Вес одной гантели'
    : x.weightMode === 'total'
      ? 'Общий вес'
      : 'Вес и повторения';
}
const metricLabels = {
  total: ['Сумма повторений', 'повт.'],
  weight: ['Рабочий вес', 'кг'],
  maxWeight: ['Максимальный вес', 'кг'],
  peak: ['Лучший подход', 'повт.'],
  average: ['Среднее за подход', 'повт.'],
  count: ['Число подходов', 'подх.'],
  duration: ['Лучший подход', 'с'],
  sumDuration: ['Сумма времени', 'с'],
  rest: ['Средний отдых', 'с'],
} as const;
export type Metric = keyof typeof metricLabels;
export const labelFor = (key: Metric) => metricLabels[key][0];
export const fmt = (value: number) => String(Number(value.toFixed(1))).replace('.', ',');
export const valueFor = (value: number | null, key: Metric) =>
  value === null ? '—' : fmt(value) + ' ' + metricLabels[key][1];
export const localDate = (iso: string, year = true) => {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return pad(date.getDate()) + '.' + pad(date.getMonth() + 1) + (year ? '.' + date.getFullYear() : '');
};
export function metrics(x: AnalyticsExercise): Metric[] {
  if (x.metricType === 'duration') return ['duration', 'sumDuration', 'count', 'rest'];
  const list: Metric[] = ['total'];
  if (x.measurementType === 'weight_reps') list.push('weight', 'maxWeight');
  return [...list, 'peak', 'average', 'count', 'rest'];
}

const sum = (a: number[]) => a.reduce((v, n) => v + n, 0);
function result(sets: SetResult[]) {
  const { sessionId, date } = sets[0]!;
  const best = selectExercisePerformance(sets)!;
  const seconds = sets.flatMap((x) => (x.seconds === null ? [] : [x.seconds]));
  const rests = sets.flatMap((x) => (x.rest === null ? [] : [x.rest]));
  const total = sum(sets.map((x) => x.actualReps));
  return {
    sessionId,
    date,
    sets,
    best,
    total,
    weight: best.bestWeight,
    maxWeight: best.bestSingleWeight,
    peak: Math.max(...sets.map((x) => x.actualReps)),
    average: total / sets.length,
    count: sets.length,
    duration: seconds.length ? Math.max(...seconds) : null,
    sumDuration: seconds.length === sets.length ? sum(seconds) : null,
    rest: rests.length ? Math.round(sum(rests) / rests.length) : null,
  };
}
export type Result = ReturnType<typeof result>;
export function results(sets: SetResult[]) {
  const groups = new Map<string, SetResult[]>();
  for (const set of sets) {
    const group = groups.get(set.sessionId);
    if (group) group.push(set);
    else groups.set(set.sessionId, [set]);
  }
  return Array.from(groups.values(), result);
}

export function difference(row: Result, prev: Result | undefined, metric: Metric, weighted: boolean) {
  if (!prev || row[metric] === null || prev[metric] === null) return null;
  if ((metric === 'total' || metric === 'sumDuration') && row.count !== prev.count) return null;
  if (weighted && ['total', 'average', 'peak'].includes(metric)) {
    const weights = (r: Result) =>
      r.sets
        .map((s) => s.actualWeight)
        .sort((a, b) => a - b)
        .join(',');
    if (weights(row) !== weights(prev)) return null;
  }
  return Number((row[metric] - prev[metric]).toFixed(1));
}

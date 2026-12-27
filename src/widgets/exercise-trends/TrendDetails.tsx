import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card } from '@shared/ui/Card';
import { useThemeColors } from '@shared/ui/theme';
import type { AnalyticsExercise } from '@entities/analytics/model/types';
import { difference, fmt, labelFor, localDate, valueFor, type Result, type Metric } from './results';

interface Props {
  rows: Result[];
  index: number;
  exercise: AnalyticsExercise;
  metric: Metric;
  openWorkout: (id: string) => void;
}
export function TrendDetails({ rows, index, exercise, metric, openWorkout }: Props) {
  const c = useThemeColors();
  const [limit, extend] = useState(10);
  const current = rows[index]!;
  const timed = exercise.metricType === 'duration';
  const weighted = exercise.measurementType === 'weight_reps';
  const assisted = exercise.measurementType === 'assisted_reps';
  const totalKey = timed ? 'sumDuration' : 'total';
  const best = useMemo(() => {
    const working = rows
      .map((r) => r.best)
      .reduce((a, b) =>
        b.bestWeight > a.bestWeight ||
        (b.bestWeight === a.bestWeight && b.repsAtBestWeight > a.repsAtBestWeight)
          ? b
          : a,
      );
    const single = rows
      .map((r) => r.best)
      .reduce((a, b) =>
        b.bestSingleWeight > a.bestSingleWeight ||
        (b.bestSingleWeight === a.bestSingleWeight && b.repsAtBestSingleWeight > a.repsAtBestSingleWeight)
          ? b
          : a,
      );
    const peaks = rows.flatMap((x) => (x.duration === null ? [] : [x.duration]));
    return {
      working,
      single,
      peak: Math.max(...rows.map((r) => r.peak)),
      duration: peaks.length ? Math.max(...peaks) : null,
    };
  }, [rows]);
  const line = (a: string, b: string) => (
    <View key={a} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
      <Text style={{ color: c.muted }}>{a}</Text>
      <Text style={{ color: c.text, fontWeight: '700' }}>{b}</Text>
    </View>
  );
  const link = (text: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center' }}
    >
      <Text style={{ color: c.primary, fontWeight: '800' }}>{text}</Text>
    </Pressable>
  );
  return (
    <>
      <Card>
        <Text style={{ fontSize: 18, fontWeight: '800', color: c.text }}>
          Все подходы · {localDate(current.date)}
        </Text>
        {current.sets.map((s, i) =>
          line(
            'Подход ' + (i + 1),
            timed
              ? valueFor(s.seconds, 'duration')
              : weighted || assisted
                ? fmt(s.actualWeight) + ' кг × ' + s.actualReps
                : s.actualReps + ' повт.',
          ),
        )}
        {line('За тренировку', valueFor(current[totalKey], totalKey))}
        {line('Средний отдых', valueFor(current.rest, 'rest'))}
        {link('Открыть тренировку →', () => openWorkout(current.sessionId))}
      </Card>
      <Card>
        <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>Лучшие результаты</Text>
        {weighted ? (
          <>
            {line('Рабочий подход', fmt(best.working.bestWeight) + ' кг × ' + best.working.repsAtBestWeight)}
            {line(
              'Отдельный подход',
              fmt(best.single.bestSingleWeight) + ' кг × ' + best.single.repsAtBestSingleWeight,
            )}
          </>
        ) : (
          line('Лучший подход', timed ? valueFor(best.duration, 'duration') : valueFor(best.peak, 'peak'))
        )}
        {line('Записано тренировок', String(rows.length))}
      </Card>
      <Card>
        <Text style={{ color: c.text, fontWeight: '800', fontSize: 18 }}>Последние результаты</Text>
        <Text style={{ color: c.muted }}>{labelFor(metric)} · Подходы · Тренд</Text>
        {rows
          .slice(-limit)
          .reverse()
          .map((r, i) => {
            const delta = difference(r, rows[rows.length - i - 2], metric, weighted);
            const neutral = metric === 'rest' || metric === 'count' || assisted;
            return (
              <Pressable
                key={r.sessionId}
                accessibilityRole="button"
                onPress={() => openWorkout(r.sessionId)}
                style={{
                  minHeight: 44,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 6,
                  flexWrap: 'wrap',
                  borderBottomWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Text style={{ color: c.text, fontSize: 13 }}>{localDate(r.date)}</Text>
                <Text style={{ color: c.text, fontWeight: '700' }}>{valueFor(r[metric], metric)}</Text>
                <Text style={{ color: c.muted }}>{r.count}</Text>
                <Text
                  style={{
                    color: neutral || !delta ? c.muted : delta > 0 ? c.success : c.danger,
                    fontWeight: '800',
                  }}
                >
                  {delta === null ? '—' : delta === 0 ? '=' : delta > 0 ? '↑' : '↓'}
                </Text>
              </Pressable>
            );
          })}
        {rows.length > limit ? link('Показать ещё', () => extend(limit + 10)) : null}
      </Card>
    </>
  );
}

import { useState, useMemo, useCallback } from 'react';
import { ActivityIndicator, Text, Pressable, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useDatabase } from '@app/providers/DatabaseProvider';
import { AnalyticsRepository } from '@entities/analytics/repository/analyticsRepository';
import { readExerciseSets } from '@entities/analytics/repository/exerciseSets';
import type { AnalyticsExercise } from '@entities/analytics/model/types';
import { Card } from '@shared/ui/Card';
import { EmptyState } from '@shared/ui/EmptyState';
import { TextField } from '@shared/ui/TextField';
import { useThemeColors } from '@shared/ui/theme';
import { exerciseKey, exerciseMode, metrics, results, type Result, type Metric } from './results';
import { TrendChart } from './TrendChart';
import { TrendDetails } from './TrendDetails';

interface Props {
  scope: 'all' | 'active';
  initialKey?: string;
  openWorkout: (id: string) => void;
}
export function ExerciseTrends({ scope, initialKey, openWorkout }: Props) {
  return <Picker key={initialKey} scope={scope} openWorkout={openWorkout} initialKey={initialKey ?? ''} />;
}
function Picker({ scope, initialKey, openWorkout }: Props) {
  const db = useDatabase();
  const c = useThemeColors();
  const [key, choose] = useState(initialKey);
  const [items, setItems] = useState<AnalyticsExercise[]>();
  const [open, toggle] = useState(false);
  const [query, search] = useState('');
  const [failed, fail] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      fail(false);
      const repo = new AnalyticsRepository(db);
      void repo
        .listExercises(scope)
        .then(async (list) => {
          const preferred = scope === 'all' ? await repo.listExercises('active') : list;
          if (!active) return;
          setItems(list);
          const first = preferred[0] ?? list[0];
          choose((old) => (list.some((x) => exerciseKey(x) === old) ? old : first ? exerciseKey(first) : ''));
        })
        .catch(() => {
          if (active) fail(true);
        });
      return () => {
        active = false;
      };
    }, [db, scope]),
  );
  const selected = items?.find((x) => exerciseKey(x) === key);
  if (failed) return <EmptyState text="Не удалось загрузить список упражнений." />;
  if (!items) return <ActivityIndicator color={c.primary} />;
  if (!selected) return <EmptyState text="Заверши хотя бы один подход, чтобы увидеть прогресс." />;
  return (
    <>
      <Card>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          style={{ minHeight: 44 }}
          onPress={() => toggle(!open)}
        >
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 18 }}>{selected.name}</Text>
          <Text style={{ color: c.muted }}>{exerciseMode(selected)}</Text>
          <Text style={{ color: c.primary, fontWeight: '700', marginTop: 6 }}>
            {open ? 'Скрыть список ▴' : 'Сменить упражнение ▾'}
          </Text>
        </Pressable>
        {open ? (
          <View style={{ gap: 10 }}>
            <TextField label="Поиск" placeholder="Название упражнения" value={query} onChangeText={search} />
            {items
              .filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()))
              .map((x) => {
                const id = exerciseKey(x);
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: key === id }}
                    style={{
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: key === id ? c.secondarySurface : c.background,
                    }}
                    onPress={() => {
                      choose(id);
                      toggle(false);
                      search('');
                    }}
                  >
                    <Text style={{ color: c.text, fontWeight: '700' }}>{x.name}</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>{exerciseMode(x)}</Text>
                  </Pressable>
                );
              })}
          </View>
        ) : null}
      </Card>
      <ExerciseSeries key={scope + key} exercise={selected} scope={scope} openWorkout={openWorkout} />
    </>
  );
}
function ExerciseSeries({ exercise, scope, openWorkout }: Props & { exercise: AnalyticsExercise }) {
  const db = useDatabase();
  const c = useThemeColors();
  const options = useMemo(() => metrics(exercise), [exercise]);
  const [metric, setMetric] = useState<Metric>(options[0]!);
  const [id, setId] = useState<string>();
  const [rows, load] = useState<Result[]>();
  const [failed, fail] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      fail(false);
      void readExerciseSets(db, exercise, scope)
        .then((sets) => {
          if (active) load(results(sets));
        })
        .catch(() => {
          if (active) fail(true);
        });
      return () => {
        active = false;
      };
    }, [db, exercise, scope]),
  );
  if (failed) return <EmptyState text="Не удалось загрузить подходы." />;
  if (!rows) return <ActivityIndicator color={c.primary} />;
  if (!rows.length) return <EmptyState text="Нет завершённых подходов." />;
  const found = rows.findIndex((row) => row.sessionId === id);
  const index = found < 0 ? rows.length - 1 : found;
  return (
    <>
      <TrendChart
        rows={rows}
        index={index}
        select={(i) => setId(rows[i]!.sessionId)}
        metric={metric}
        setMetric={setMetric}
        options={options}
      />
      <TrendDetails rows={rows} index={index} exercise={exercise} openWorkout={openWorkout} metric={metric} />
    </>
  );
}

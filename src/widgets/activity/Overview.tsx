import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { shortDate, type Report } from '@entities/analytics/lib/overview';
import { Card } from '@shared/ui/Card';
import { useThemeColors } from '@shared/ui/theme';

import { Bar, Choices, Label, Link, Row, type Panel } from './Controls';

interface Props {
  data: Report;
  go: (page: Panel) => void;
  openWorkout: (id: string) => void;
}

type Bucket = Report['current'];
const fields = ['count', 'minutes', 'sets'] as const;
const units = ['трен.', 'мин', 'подх.'];
function dates(period: Bucket) {
  return shortDate(period.first) + ' — ' + shortDate(period.last);
}

function duration(minutes: number | null) {
  if (minutes === null) return '—';
  if (minutes < 60) return minutes + ' мин';
  return Math.floor(minutes / 60) + ' ч ' + (minutes % 60) + ' мин';
}

function WeeklyGraph({ buckets, openWorkout }: { buckets: Bucket[]; openWorkout: Props['openWorkout'] }) {
  const colors = useThemeColors();
  const scroll = useRef<ScrollView>(null);
  const [metric, setMetric] = useState(0);
  const [chosen, setChosen] = useState(buckets.length - 1);
  const field = fields[metric]!;
  const max = Math.max(1, ...buckets.map((item) => item[field] ?? 0));
  const period = buckets[chosen] ?? buckets[buckets.length - 1];
  if (!period) return null;
  return (
    <>
      <Choices items={['Занятия', 'Время', 'Подходы']} value={metric} onChange={setMetric} />
      <ScrollView
        horizontal
        ref={scroll}
        contentContainerStyle={{ flexGrow: 1, alignItems: 'flex-end' }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        {buckets.map((bucket, index) => {
          const selected = bucket === period;
          const value = bucket[field];
          const color = selected ? colors.primary : colors.muted;
          return (
            <Pressable
              key={bucket.first}
              accessibilityRole="button"
              accessibilityLabel={
                dates(bucket) + ', ' + (value === null ? 'нет данных' : value + ' ' + units[metric])
              }
              accessibilityState={{ selected }}
              onPress={() => setChosen(index)}
              style={{ flexGrow: 1, minWidth: 56, alignItems: 'center', gap: 5, paddingVertical: 4 }}
            >
              <Text style={{ fontWeight: selected ? '800' : '600', color }}>{value ?? '—'}</Text>
              <View
                style={{
                  width: 32,
                  height: ((value ?? 0) / max) * 84,
                  backgroundColor: colors.primary,
                  borderRadius: 6,
                  opacity: selected ? 1 : 0.38,
                }}
              />
              <Text style={{ color, fontWeight: selected ? '800' : '500', fontSize: 12 }}>
                {shortDate(bucket.first)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ padding: 12, backgroundColor: colors.secondarySurface, borderRadius: 12 }}>
        <Row>
          <Label>{dates(period)}</Label>
          <Label>{period[field] === null ? 'Нет данных' : period[field] + ' ' + units[metric]}</Label>
        </Row>
        {period.records.length === 0 && <Label muted>Нет завершённых тренировок</Label>}
        {period.records.map((session) => (
          <Pressable
            key={session.id}
            accessibilityRole="button"
            onPress={() => openWorkout(session.id)}
            style={{ minHeight: 42, alignItems: 'center', flexDirection: 'row', gap: 8 }}
          >
            <Text style={{ color: colors.secondaryText, fontSize: 13 }}>{shortDate(session.date)}</Text>
            <Text style={{ color: colors.secondaryText, fontWeight: '600', flex: 1 }}>{session.name}</Text>
            <Text style={{ color: colors.secondaryText, fontSize: 20 }}>›</Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

export function Overview({ data, go, openWorkout }: Props) {
  const { current, buckets, groups } = data;
  return (
    <>
      <Card>
        <Row>
          <Label large>По неделям</Label>
          <Link label="Сравнить ›" onPress={() => go('Сравнение')} />
        </Row>
        <Row>
          <View>
            <Label large>{current.count}</Label>
            <Label muted>Занятия</Label>
          </View>
          <View>
            <Label large>{duration(current.minutes)}</Label>
            <Label muted>Время</Label>
          </View>
          <View>
            <Label large>{current.sets}</Label>
            <Label muted>Подходы</Label>
          </View>
        </Row>
        {current.minutes === null && (
          <Label muted>
            Время записано для {current.timed} из {current.count} тренировок
          </Label>
        )}
        <WeeklyGraph buckets={buckets} openWorkout={openWorkout} />
      </Card>
      <Card>
        <Row>
          <Label large>Нагрузка</Label>
          <Link label="Детали ›" onPress={() => go('Нагрузка')} />
        </Row>
        <Label muted>
          {groups.length ? 'Подходы по основным группам мышц' : 'Нет выполненных подходов за период'}
        </Label>
        {groups.slice(0, 2).map((group) => (
          <View key={group.name} style={{ gap: 6 }}>
            <Row>
              <Label>{group.name}</Label>
              <Label>{group.sets}</Label>
            </Row>
            <Bar value={group.sets} max={Math.max(1, groups[0]!.sets)} />
          </View>
        ))}
        <Link label="Частота упражнений ›" onPress={() => go('Частота')} />
      </Card>
    </>
  );
}

const comparisons = [
  ['count', 'Тренировки'],
  ['minutes', 'Минуты'],
  ['sets', 'Выполненные подходы'],
  ['average', 'Минут за тренировку'],
] as const;

export function Compare({ data: { current, previous }, go }: Props) {
  return (
    <>
      <Card>
        <Label large>Два равных периода</Label>
        <Row>
          <Label>Сейчас</Label>
          <Label>{dates(current)}</Label>
        </Row>
        <Row>
          <Label muted>Ранее</Label>
          <Label muted>{dates(previous)}</Label>
        </Row>
        {comparisons.map(([field, title]) => {
          const a = current[field];
          const b = previous[field];
          const diff = a === null || b === null ? null : a - b;
          const max = Math.max(1, a ?? 0, b ?? 0);
          return (
            <View key={field} style={{ gap: 6 }}>
              <Row>
                <Label>{title}</Label>
                <Label>{diff === null ? '—' : (diff > 0 ? '+' : '') + diff}</Label>
              </Row>
              {[a, b].map((value, index) => (
                <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Bar value={value ?? 0} max={max} faint={index === 1} />
                  </View>
                  <Label muted={index === 1}>{value ?? '—'}</Label>
                </View>
              ))}
            </View>
          );
        })}
        <Label muted>
          Сверху — выбранный период, снизу — предыдущий. Среднее учитывает только занятия с записанным
          временем.
        </Label>
      </Card>
      <Card>
        <Link label="Нагрузка по группам мышц ›" onPress={() => go('Нагрузка')} />
      </Card>
    </>
  );
}

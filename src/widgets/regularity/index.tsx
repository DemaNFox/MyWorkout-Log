import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  activityWindow,
  localToday,
  monday,
  shift,
  trainingRhythm,
  weekdays,
} from '@entities/analytics/lib/regularity';
import type { Activity } from '@entities/analytics/model/activity';
import { Card } from '@shared/ui/Card';
import { useThemeColors } from '@shared/ui/theme';

interface Base {
  sessions: Activity[];
  goal: number;
  openWorkout: (id: string) => void;
}

type WeekProps = Base & { onProgress: () => void; onDay: (date: string) => void };
type CalendarProps = Base & {
  initialDay?: string | undefined;
  onFrequency: (end: string) => void;
  onGoal: (goal: number) => void;
};
const months = [
  'янв.',
  'февр.',
  'мар.',
  'апр.',
  'мая',
  'июня',
  'июля',
  'авг.',
  'сент.',
  'окт.',
  'нояб.',
  'дек.',
];
const dateLabel = (date: string) => Number(date.slice(8)) + ' ' + months[Number(date.slice(5, 7)) - 1];
const numberLabel = (n: number | null) =>
  n === null ? '—' : String(Math.round(n * 10) / 10).replace('.', ',');
const countLabel = (n: number, goal: number) => (goal ? n + ' из ' + goal : String(n));

function time(seconds: number | null) {
  if (seconds === null) return '—';
  if (seconds < 60) return seconds + ' с';
  const minutes = Math.round(seconds / 60);
  return (minutes >= 60 ? Math.floor(minutes / 60) + ' ч ' : '') + (minutes % 60) + ' мин';
}

function Header({ title, action, onPress }: { title: string; action: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <View style={styles.row}>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Pressable accessibilityRole="button" onPress={onPress} style={styles.tap}>
        <Text style={{ color: colors.primary, fontWeight: '700' }}>{action} ›</Text>
      </Pressable>
    </View>
  );
}

function Stats({ items }: { items: [string, string][] }) {
  const colors = useThemeColors();
  return (
    <View style={styles.row}>
      {items.map(([value, label]) => (
        <View key={label} style={{ flexGrow: 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>{value}</Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

function Days({
  period,
  selected,
  onDay,
}: {
  period: ReturnType<typeof activityWindow>;
  selected: string;
  onDay: (date: string) => void;
}) {
  const colors = useThemeColors();
  const weekOnly = period.dates.length === 7;
  const today = localToday();
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {weekdays.map((day, i) => (
        <View key={day} style={{ flex: 1, gap: 4 }}>
          <Text style={{ textAlign: 'center', color: colors.muted, fontSize: 12 }}>{day}</Text>
          {period.dates
            .filter((_, index) => index % 7 === i)
            .map((date) => {
              const count = period.byDate.get(date)?.length ?? 0;
              const chosen = selected === date;
              const backgroundColor = chosen
                ? colors.primary
                : count
                  ? colors.secondarySurface
                  : colors.surface;
              const color = chosen ? colors.primaryText : count ? colors.secondaryText : colors.muted;
              return (
                <Pressable
                  key={date}
                  disabled={!count}
                  accessibilityRole="button"
                  accessibilityLabel={dateLabel(date) + ', тренировок: ' + count}
                  accessibilityState={{ selected: chosen, disabled: !count }}
                  style={[styles.tap, { backgroundColor, opacity: date > today ? 0.45 : 1 }]}
                  onPress={() => onDay(date)}
                >
                  <Text
                    style={{
                      color,
                      fontWeight: count ? '800' : '400',
                      textDecorationLine: date === today ? 'underline' : 'none',
                    }}
                  >
                    {weekOnly ? (count ? '✓' : '·') : Number(date.slice(8))}
                  </Text>
                  {!weekOnly && count > 0 && (
                    <View
                      style={{
                        backgroundColor: color,
                        height: 3,
                        width: count > 1 ? 11 : 4,
                        borderRadius: 2,
                      }}
                    />
                  )}
                </Pressable>
              );
            })}
        </View>
      ))}
    </View>
  );
}

export function WeekSummary({ sessions, goal, onProgress, onDay }: WeekProps) {
  const today = localToday();
  const period = activityWindow(sessions, monday(today), 1, today);
  return (
    <Card>
      <Header title="Эта неделя" action="Прогресс" onPress={onProgress} />
      <Days period={period} selected="" onDay={onDay} />
      <Stats
        items={[
          [countLabel(period.count, goal), 'Тренировки'],
          [time(period.duration), 'Время'],
          [String(period.sets), 'Подходы'],
        ]}
      />
    </Card>
  );
}

export function Regularity({ sessions, initialDay, goal, onGoal, openWorkout, onFrequency }: CalendarProps) {
  const colors = useThemeColors();
  const today = localToday();
  const current = shift(monday(today), -21);
  const [page, setPage] = useState<string | null>(null);
  const [selected, setSelected] = useState(initialDay);
  const [editing, setEditing] = useState(false);
  const first = page ?? (initialDay && initialDay < current ? shift(monday(initialDay), -21) : current);
  const end = shift(first, 27);
  const period = activityWindow(sessions, first, 4, today);
  const rhythm = trainingRhythm(period);
  const chosen = selected && period.byDate.has(selected) ? selected : [...period.byDate.keys()].pop();
  const turn = (amount: number) => {
    const next = shift(first, amount);
    setPage(next > current ? current : next);
    setSelected(undefined);
  };
  return (
    <>
      <Card>
        <View style={styles.row}>
          {[-28, 28].map((amount, index) => {
            const disabled = index === 0 ? !sessions.some((item) => item.date < first) : first >= current;
            return (
              <View
                key={amount}
                style={{ flexDirection: 'row', alignItems: 'center', flex: index ? undefined : 1 }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={index ? 'Следующие 4 недели' : 'Предыдущие 4 недели'}
                  disabled={disabled}
                  style={[
                    styles.tap,
                    { width: 36, backgroundColor: colors.secondarySurface, opacity: disabled ? 0.4 : 1 },
                  ]}
                  onPress={() => turn(amount)}
                >
                  <Text style={{ fontSize: 22, color: colors.secondaryText }}>{index ? '›' : '‹'}</Text>
                </Pressable>
                {!index && (
                  <Text style={{ flex: 1, textAlign: 'center', color: colors.text, fontWeight: '700' }}>
                    {dateLabel(first)} — {dateLabel(end)} {end.slice(0, 4)}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
        <Days period={period} selected={chosen ?? ''} onDay={setSelected} />
        {chosen ? (
          period.byDate.get(chosen)?.map((session) => (
            <Pressable
              key={session.id}
              accessibilityRole="button"
              onPress={() => openWorkout(session.id)}
              style={[
                styles.row,
                { backgroundColor: colors.secondarySurface, padding: 12, borderRadius: 12 },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{session.name}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  {dateLabel(chosen)} · {time(session.duration)} · Подходы: {session.sets}
                </Text>
              </View>
              <Text style={{ color: colors.secondaryText, fontSize: 20 }}>›</Text>
            </Pressable>
          ))
        ) : (
          <Text style={{ color: colors.muted }}>За этот период тренировок нет.</Text>
        )}
      </Card>
      <Card>
        <Header title="Ритм тренировок" action="Упражнения" onPress={() => onFrequency(end)} />
        <Stats
          items={[
            [numberLabel(rhythm.perWeek), 'В неделю'],
            [numberLabel(rhythm.averageGap), 'Интервал, дн.'],
            [numberLabel(rhythm.maxGap), 'Макс., дн.'],
          ]}
        />
        <Text style={{ color: colors.text }}>Лучшая серия недель подряд: {rhythm.longest}</Text>
        <Text style={{ color: colors.text }}>Частые дни: {rhythm.popular.join(' · ') || '—'}</Text>
        <Header
          title={goal ? 'За 4 недели: ' + countLabel(period.count, 4 * goal) : 'Цель на неделю'}
          action={editing ? 'Закрыть' : goal ? 'Изменить' : 'Задать'}
          onPress={() => setEditing(!editing)}
        />
        {goal > 0 && (
          <>
            <View style={{ backgroundColor: colors.border, height: 8, borderRadius: 4 }}>
              <View
                style={{
                  backgroundColor: colors.primary,
                  height: 8,
                  borderRadius: 4,
                  width: `${Math.min(100, (period.count * 25) / goal)}%`,
                }}
              />
            </View>
            <Text style={{ color: colors.muted }}>Тренировок в неделю по цели: {goal}</Text>
          </>
        )}
        {editing && (
          <View style={styles.row}>
            {[1, 2, 3, 4, 5, 6, 7, 0].map((value) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: value === goal }}
                accessibilityLabel={value ? 'Тренировок в неделю: ' + value : 'Без цели'}
                onPress={() => {
                  onGoal(value);
                  setEditing(false);
                }}
                style={[
                  styles.tap,
                  {
                    minWidth: value ? 40 : 80,
                    backgroundColor: value === goal ? colors.primary : colors.secondarySurface,
                  },
                ]}
              >
                <Text style={{ color: value === goal ? colors.primaryText : colors.secondaryText }}>
                  {value || 'Без цели'}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  tap: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  title: { fontSize: 17, fontWeight: '800' },
});

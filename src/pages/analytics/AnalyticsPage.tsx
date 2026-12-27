import { useState, useCallback, useMemo, useEffect } from 'react';
import { Alert, BackHandler, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MainTabParamList, RootStackParamList } from '@app/navigation/types';
import { useDatabase } from '@app/providers/DatabaseProvider';
import { SettingsRepository } from '@entities/settings/repository/settingsRepository';
import { loadActivity } from '@entities/analytics/repository/activityRepository';
import type { SessionActivity } from '@entities/analytics/model/activity';
import { overview, shortDate, stamp, shiftDay } from '@entities/analytics/lib/overview';
import { Screen } from '@shared/ui/Screen';
import { Regularity } from '@widgets/regularity';
import { ExerciseTrends } from '@widgets/exercise-trends/ExerciseTrends';
import { Overview, Compare } from '@widgets/activity/Overview';
import { Load, Frequency } from '@widgets/activity/Breakdown';
import { Choices, Label, Link, Row, type Panel } from '@widgets/activity/Controls';

const tabs: Panel[] = ['Обзор', 'Упражнения', 'Регулярность'];
const periods = [1, 2, 4, 12];

export function AnalyticsPage() {
  const db = useDatabase();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { params } = useRoute<RouteProp<MainTabParamList, 'Analytics'>>();
  const [panel, go] = useState<Panel>('Обзор');
  const [exercise, choose] = useState('');
  const [scope, setScope] = useState<'all' | 'active'>('all');
  const [sessions, update] = useState<SessionActivity[]>([]);
  const [loading, wait] = useState(true);
  const [error, fail] = useState(false);
  const [goal, setGoal] = useState(0);
  const [period, setPeriod] = useState(2);
  const [offset, move] = useState(0);
  const [today, setToday] = useState(() => stamp(new Date()));
  const [calendarEnd, setCalendarEnd] = useState<string>();
  const [date, setDate] = useState<string>();
  useEffect(() => {
    if (!params) return;
    setScope('all');
    move(0);
    setCalendarEnd(undefined);
    setDate(params.day);
    go(params.view === 'calendar' ? 'Регулярность' : 'Обзор');
  }, [params]);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      setToday(stamp(new Date()));
      fail(false);
      void Promise.all([loadActivity(db, scope), new SettingsRepository(db).get()])
        .then(([items, settings]) => {
          if (live) {
            update(items);
            setGoal(settings.weeklyGoal ?? 0);
          }
        })
        .catch(() => {
          if (live) fail(true);
        })
        .finally(() => {
          if (live) wait(false);
        });
      return () => {
        live = false;
      };
    }, [db, scope]),
  );
  const detail = !tabs.includes(panel);
  useFocusEffect(
    useCallback(() => {
      if (!detail) return;
      const listener = BackHandler.addEventListener('hardwareBackPress', () => {
        go('Обзор');
        return true;
      });
      return () => listener.remove();
    }, [detail]),
  );
  const weeks = periods[period]!;
  const anchor = calendarEnd ?? today;
  const data = useMemo(
    () => overview(sessions, shiftDay(anchor, -offset * 7 * weeks), weeks),
    [sessions, anchor, offset, weeks],
  );
  const openWorkout = (workoutId: string) => navigation.navigate('WorkoutDetails', { workoutId });
  const props = {
    data,
    go,
    openWorkout,
    choose: (key: string) => {
      choose(key);
      go('Упражнения');
    },
  };
  const onGoal = (value: number) => {
    void new SettingsRepository(db)
      .setWeeklyGoal(value)
      .then(() => setGoal(value))
      .catch(() => Alert.alert('Не удалось сохранить цель'));
  };
  return (
    <Screen key={panel} title={detail ? panel : 'Прогресс'} eyebrow="Динамика">
      {detail ? (
        <Link label="‹ Обзор" onPress={() => go('Обзор')} />
      ) : (
        <Choices items={tabs} value={tabs.indexOf(panel)} onChange={(i) => go(tabs[i]!)} />
      )}
      <Choices
        items={['Все программы', 'Текущая']}
        value={scope === 'all' ? 0 : 1}
        onChange={(i) => {
          const next = i ? 'active' : 'all';
          if (next !== scope) {
            wait(true);
            setScope(next);
            choose('');
            move(0);
          }
        }}
      />
      {panel === 'Упражнения' ? (
        <ExerciseTrends scope={scope} initialKey={exercise} openWorkout={openWorkout} />
      ) : loading ? (
        <ActivityIndicator />
      ) : error ? (
        <Label>Не удалось загрузить историю тренировок.</Label>
      ) : panel === 'Регулярность' ? (
        <Regularity
          key={date}
          initialDay={date}
          sessions={sessions}
          openWorkout={openWorkout}
          goal={goal}
          onGoal={onGoal}
          onFrequency={(end) => {
            setCalendarEnd(end);
            setDate(end);
            move(0);
            setPeriod(2);
            go('Частота');
          }}
        />
      ) : (
        <>
          <Choices
            items={['7 дней', '14 дней', '4 недели', '12 недель']}
            value={period}
            onChange={(i) => {
              move(0);
              setCalendarEnd(undefined);
              setPeriod(i);
            }}
          />
          <Row>
            <Link label="‹ Ранее" onPress={() => move(offset + 1)} />
            <Label>
              {shortDate(data.current.first)} — {shortDate(data.current.last)}.{data.current.last.slice(0, 4)}
            </Label>
            {offset === 0 && calendarEnd && calendarEnd !== today ? (
              <Link label="К сегодня" onPress={() => setCalendarEnd(undefined)} />
            ) : null}
            {offset > 0 ? <Link label="Позже ›" onPress={() => move(offset - 1)} /> : null}
          </Row>
          {panel === 'Обзор' ? (
            <Overview key={data.current.first + scope + period} {...props} />
          ) : panel === 'Сравнение' ? (
            <Compare {...props} />
          ) : panel === 'Нагрузка' ? (
            <Load {...props} />
          ) : (
            <Frequency {...props} />
          )}
        </>
      )}
    </Screen>
  );
}

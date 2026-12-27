import { fireEvent, render } from '@testing-library/react-native';
import type { SetResult } from '@entities/analytics/repository/exerciseSets';
import { TrendChart } from './TrendChart';
import { TrendDetails } from './TrendDetails';
import { difference, metrics, results, exerciseKey } from './results';

const set = (sessionId: string, actualReps: number, actualWeight = 16): SetResult => ({
  sessionId,
  date: '2026-12-0' + sessionId + 'T12:00:00',
  actualWeight,
  actualReps,
  seconds: null,
  rest: null,
});
const rows = results([
  set('1', 10),
  set('1', 8),
  set('1', 7),
  set('2', 10),
  set('2', 9),
  set('2', 8),
  set('3', 10, 17),
  set('3', 9),
  set('3', 8),
]);
const exercise = {
  name: 'Жим',
  exerciseId: 'press',
  metricType: 'reps',
  measurementType: 'weight_reps',
  weightMode: 'per_dumbbell',
} as const;
it('separates working, single and total, comparing equal set and weight profiles only', () => {
  expect(rows[0]).toMatchObject({ total: 25, peak: 10, count: 3, rest: null });
  expect(rows[2]).toMatchObject({ weight: 16, maxWeight: 17, average: 9 });
  expect(difference(rows[1]!, rows[0], 'total', true)).toBe(2);
  expect(difference(rows[2]!, rows[1], 'total', true)).toBeNull();
  expect(difference(rows[1]!, results([set('4', 10)])[0], 'total', true)).toBeNull();
  expect(exerciseKey(exercise)).toBe('["press","reps","weight_reps","per_dumbbell"]');
});
it('uses recorded times, excludes missing rest and leaves incomplete duration totals unknown', () => {
  const history = results([
    { ...set('1', 0), seconds: 50, rest: 50 },
    { ...set('1', 0), seconds: 40, rest: 60 },
    { ...set('1', 0), seconds: 45 },
    { ...set('2', 0), seconds: 55 },
    set('2', 0),
  ]);
  expect(history[0]).toMatchObject({ duration: 50, sumDuration: 135, rest: 55 });
  expect(history[1]).toMatchObject({ duration: 55, sumDuration: null, rest: null });
  expect(metrics({ ...exercise, metricType: 'duration', measurementType: 'duration' })).not.toContain(
    'weight',
  );
});
it('allows selecting a point and another metric', () => {
  const select = jest.fn(),
    setMetric = jest.fn();
  const screen = render(
    <TrendChart
      rows={rows}
      index={1}
      select={select}
      options={metrics(exercise)}
      metric="total"
      setMetric={setMetric}
    />,
  );
  fireEvent.press(screen.getByLabelText('01.12.2026: 25 повт.'));
  expect(select).toHaveBeenCalledWith(0);
  fireEvent.press(screen.getByText(/Сумма повторений/));
  fireEvent.press(screen.getByText('Средний отдых'));
  expect(setMetric).toHaveBeenCalledWith('rest');
});
it('opens the selected workout with its individual sets', () => {
  const open = jest.fn();
  const screen = render(
    <TrendDetails exercise={exercise} rows={rows} index={0} metric="total" openWorkout={open} />,
  );
  expect(screen.getByText('16 кг × 7')).toBeTruthy();
  fireEvent.press(screen.getByText('Открыть тренировку →'));
  expect(open).toHaveBeenCalledWith('1');
});

import { fireEvent, render, screen } from '@testing-library/react-native';
import { activityWindow, monday, shift, trainingRhythm } from '@entities/analytics/lib/regularity';
import { Regularity, WeekSummary } from './index';

const workout = (date: string, name = 'Ноги') => ({ id: name + date, date, name, duration: 120, sets: 3 });
const sessions = [
  workout('2026-11-29'),
  workout('2026-11-30', 'Спина'),
  workout('2026-12-21'),
  workout('2026-12-21', 'Грудь'),
  workout('2026-12-25'),
];

it('computes local weeks at year, leap and daylight-saving boundaries', () => {
  expect(monday('2027-01-03')).toBe('2026-12-28');
  expect(shift('2024-03-01', -1)).toBe('2024-02-29');
  expect(shift('2026-03-28', 2)).toBe('2026-03-30');
});

it('counts separate sessions while measuring intervals between distinct training days', () => {
  const period = activityWindow(sessions, '2026-11-30', 4, '2026-12-27');
  expect(period.count).toBe(4);
  expect(period.sets).toBe(12);
  expect(period.duration).toBe(480);
  expect(trainingRhythm(period)).toEqual({
    perWeek: 1,
    averageGap: 12.5,
    maxGap: 21,
    longest: 1,
    popular: ['Пн'],
  });
  const partial = activityWindow(
    [...sessions, { ...workout('2026-12-24'), duration: null }],
    '2026-12-21',
    1,
    '2026-12-24',
  );
  expect(partial.duration).toBeNull();
  expect(partial.count).toBe(3);
  expect(trainingRhythm(activityWindow([], '2026-11-30', 4, '2026-12-27'))).toMatchObject({
    maxGap: null,
    averageGap: null,
    popular: [],
    longest: 0,
  });
});

describe('activity cards', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 27, 12));
  });
  afterEach(() => {
    jest.useRealTimers();
  });
  it('opens each workout on the chosen day, changes page and updates target', () => {
    const openWorkout = jest.fn();
    const onGoal = jest.fn();
    render(
      <Regularity
        sessions={sessions}
        openWorkout={openWorkout}
        onGoal={onGoal}
        goal={0}
        onFrequency={jest.fn()}
      />,
    );
    fireEvent.press(screen.getByLabelText('21 дек., тренировок: 2'));
    fireEvent.press(screen.getByText('Грудь'));
    expect(openWorkout).toHaveBeenCalledWith('Грудь2026-12-21');
    fireEvent.press(screen.getByLabelText('Предыдущие 4 недели'));
    expect(screen.getByLabelText('29 нояб., тренировок: 1')).toBeTruthy();
    fireEvent.press(screen.getByText('Задать ›'));
    fireEvent.press(screen.getByLabelText('Тренировок в неделю: 4'));
    expect(onGoal).toHaveBeenCalledWith(4);
  });
  it('links current week to calendar and overview', () => {
    const onDay = jest.fn();
    const onProgress = jest.fn();
    render(
      <WeekSummary
        sessions={sessions}
        goal={4}
        onDay={onDay}
        onProgress={onProgress}
        openWorkout={jest.fn()}
      />,
    );
    expect(screen.getByText('3 из 4')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('25 дек., тренировок: 1'));
    expect(onDay).toHaveBeenCalledWith('2026-12-25');
    fireEvent.press(screen.getByText('Прогресс ›'));
    expect(onProgress).toHaveBeenCalledTimes(1);
  });
});

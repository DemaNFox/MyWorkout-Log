import { fireEvent, render, screen } from '@testing-library/react-native';
import { overview } from '@entities/analytics/lib/overview';
import { Overview, Compare } from './Overview';
import { Frequency, Load } from './Breakdown';

const move = { name: 'Жим', key: 'bench', mode: 'Вес', sets: 2, muscle: 'chest' };
const session = (date: string) => ({
  id: date,
  name: 'Грудь и плечи',
  date,
  duration: 600,
  sets: 4,
  movements: [move, move],
});
const data = overview(
  ['2026-11-15', '2026-11-16', '2026-12-07', '2026-12-14', '2026-12-20', '2026-12-21'].map(session),
  '2026-12-20',
  2,
);
const props = { data, go: jest.fn(), openWorkout: jest.fn(), choose: jest.fn() };

it('counts each session once per exercise while retaining all its sets and exact period edges', () => {
  expect(data.current).toMatchObject({ count: 3, minutes: 30, sets: 12, first: '2026-12-07' });
  expect(data.previous).toMatchObject({ count: 0, first: '2026-11-23', last: '2026-12-06' });
  expect(data.frequency[0]).toMatchObject({ count: 3, interval: 6.5 });
  expect(data.groups).toEqual([{ name: 'Грудь', sets: 12, last: '2026-12-20' }]);
  expect(data.buckets.map((x) => x.count)).toEqual([1, 2]);
});
it('keeps missing durations and unclassified sets distinct from zero', () => {
  const result = overview(
    [
      { ...session('2026-12-14'), duration: null, sets: 2, movements: [{ ...move, muscle: null }] },
      session('2026-12-13'),
    ],
    '2026-12-20',
    1,
  );
  expect(result.current.minutes).toBeNull();
  expect(result.previous.minutes).toBe(10);
  expect(result.groups[0]?.name).toBe('Без классификации');
  expect(result.frequency[0]?.interval).toBeNull();
});
it('selects a week and opens its workout and comparison', () => {
  render(<Overview {...props} />);
  fireEvent.press(screen.getByRole('button', { name: 'Время' }));
  fireEvent.press(screen.getByLabelText(/07.12 — 13.12, 10 мин/));
  fireEvent.press(screen.getByText('Грудь и плечи'));
  expect(props.openWorkout).toHaveBeenCalledWith('2026-12-07');
  fireEvent.press(screen.getByText(/Сравнить/));
  expect(props.go).toHaveBeenCalledWith('Сравнение');
});
it('shows two periods, load, and a link to the matching exercise', () => {
  const view = render(<Compare {...props} />);
  expect(screen.getByText('+12')).toBeTruthy();
  view.unmount();
  const loadView = render(<Load {...props} />);
  fireEvent.press(screen.getByText('Последний раз'));
  expect(screen.getByText('20.12')).toBeTruthy();
  loadView.unmount();
  render(<Frequency {...props} />);
  fireEvent.press(screen.getByText('Интервалы'));
  expect(screen.getByText('6,5 дн.')).toBeTruthy();
  fireEvent.press(screen.getByText(/Жим/));
  expect(props.choose).toHaveBeenCalledWith('bench');
});

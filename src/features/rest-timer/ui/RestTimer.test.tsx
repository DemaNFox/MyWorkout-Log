import { act, fireEvent, render, screen } from '@testing-library/react-native';


import {
  cancelScheduledTimerAlert, requestTimerAlertPermission, scheduleTimerAlert,
} from '@shared/lib/timerAlert';

import { RestTimer } from './RestTimer';

const mockDatabase = { getFirst: jest.fn() };
jest.mock('@app/providers/DatabaseProvider', () => ({ useDatabase: () => mockDatabase }));
jest.mock('@expo/vector-icons', () => ({ MaterialIcons: () => null }));
jest.mock('@shared/lib/timerAlert', () => ({
  cancelScheduledTimerAlert: jest.fn(),
  isNativeTimerAlertActive: jest.fn(async () => false),
  requestTimerAlertPermission: jest.fn(),
  scheduleTimerAlert: jest.fn(),
  subscribeToNativeTimerAlertStopped: jest.fn(() => jest.fn()),
}));

const settings = { timer_alert: 'sound', timer_sound_uri: 'tone', timer_sound_volume: 0.7, default_rest_sec: 120 };
const flush = async () => { await act(async () => { await Promise.resolve(); }); };

describe('RestTimer', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T10:00:00Z'));
    mockDatabase.getFirst.mockResolvedValue(settings);
    jest.mocked(requestTimerAlertPermission).mockResolvedValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('waits for persisted settings, schedules before permission, and reset cannot be undone by permission', async () => {
    let confirm!: (granted: boolean) => void;
    jest.mocked(requestTimerAlertPermission).mockReturnValue(new Promise(resolve => { confirm = resolve; }));
    const onStarted = jest.fn();
    render(<RestTimer autoStartKey={1} onStarted={onStarted} />);
    expect(scheduleTimerAlert).not.toHaveBeenCalled();
    await flush();
    expect(onStarted).toHaveBeenCalledWith(120);
    expect(scheduleTimerAlert).toHaveBeenCalledWith(120000, 'sound', 'tone', 0.7, 'rest');
    fireEvent.press(screen.getByLabelText('Сбросить отдых'));
    expect(cancelScheduledTimerAlert).toHaveBeenCalledTimes(1);
    confirm(false);
    await flush();
    expect(scheduleTimerAlert).toHaveBeenCalledTimes(1);
  });

  it('keeps elapsed time on preset change and completes a shortened timer exactly once', async () => {
    const onStarted = jest.fn();
    const onComplete = jest.fn();
    const props = { autoStartKey: 1, onStarted, onComplete };
    const started = new Date().toISOString();
    const { rerender } = render(<RestTimer {...props} />);
    await flush();
    rerender(<RestTimer {...props} resumeStartedAt={started} resumeTargetSec={120} />);
    expect(scheduleTimerAlert).toHaveBeenCalledTimes(1);
    act(() => { jest.advanceTimersByTime(10250); });
    fireEvent.press(screen.getByText('1:30'));
    expect(scheduleTimerAlert).toHaveBeenLastCalledWith(79750, 'sound', 'tone', 0.7, 'rest');
    rerender(<RestTimer {...props} resumeStartedAt={started} resumeTargetSec={90} />);
    act(() => { jest.advanceTimersByTime(51000); });
    fireEvent.press(screen.getByText('1:00'));
    expect(scheduleTimerAlert).toHaveBeenLastCalledWith(1, 'sound', 'tone', 0.7, 'rest');
    expect(screen.getByText('Отдых завершён')).toBeTruthy();
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onStarted).toHaveBeenCalledTimes(1);
    expect(cancelScheduledTimerAlert).not.toHaveBeenCalled();
  });

  it('restores exact remaining duration in silent mode without replaying a finished timer', async () => {
    mockDatabase.getFirst.mockResolvedValue({ ...settings, timer_alert: 'silent' });
    const onComplete = jest.fn();
    const props = { resumeStartedAt: new Date(Date.now() - 8500).toISOString(), resumeTargetSec: 10, onComplete };
    const { rerender } = render(<RestTimer {...props} />);
    await flush();
    expect(scheduleTimerAlert).toHaveBeenCalledWith(1500, 'silent', 'tone', 0.7, 'rest');
    act(() => { jest.advanceTimersByTime(2000); });
    expect(onComplete).toHaveBeenCalledWith(10);
    expect(screen.queryByText('Отдых завершён')).toBeNull();
    rerender(<RestTimer {...props} />);
    expect(scheduleTimerAlert).toHaveBeenCalledTimes(1);
    expect(cancelScheduledTimerAlert).not.toHaveBeenCalled();
  });

  it('leaves the exercise alarm untouched and starts once on the next completed set', async () => {
    const { rerender } = render(<RestTimer autoStartKey={1} />);
    await flush();
    rerender(<RestTimer autoStartKey={1} disabled />);
    rerender(<RestTimer autoStartKey={1} />);
    expect(scheduleTimerAlert).toHaveBeenCalledTimes(1);
    expect(cancelScheduledTimerAlert).not.toHaveBeenCalled();
    rerender(<RestTimer autoStartKey={2} />);
    expect(scheduleTimerAlert).toHaveBeenCalledTimes(2);
  });
});

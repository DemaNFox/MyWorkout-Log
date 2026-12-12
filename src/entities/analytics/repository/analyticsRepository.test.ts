import type { Database, ExecuteResult, SqlValue } from '@shared/db/types';

import type { AnalyticsExercise } from '../model/types';
import { AnalyticsRepository } from './analyticsRepository';

class AnalyticsDatabaseStub implements Database {
  historyParams: readonly SqlValue[] = [];
  listSql = '';
  historySql = '';

  async execute(): Promise<ExecuteResult> {
    return { changes: 0 };
  }

  async getAll<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    if (sql.includes('GROUP BY COALESCE')) {
      this.listSql = sql;
      return [
        {
          exercise_id: 'custom-landmine-press',
          name_snapshot: 'Landmine press',
          metric_type: 'reps',
          measurement_type: 'weight_reps',
          weight_mode: 'total',
        },
      ] as T[];
    }
    if (sql.includes('ORDER BY ws.started_at ASC')) {
      this.historySql = sql;
      this.historyParams = params;
      if (params[0] !== 'custom-landmine-press') {
        return [];
      }
      return [
        {
          workoutSessionId: 'session-1',
          workoutExerciseId: 'workout-exercise-1',
          date: '2026-07-22T18:00:00.000Z',
          actualWeight: 30,
          actualReps: 10,
        },
      ] as T[];
    }
    return [];
  }

  async getFirst<T>(): Promise<T | null> {
    return { id: 'active-plan' } as T;
  }

  async transaction(work: () => Promise<void>): Promise<void> {
    await work();
  }
}

describe('AnalyticsRepository', () => {
  it('loads custom exercise history by its stable database ID', async () => {
    const db = new AnalyticsDatabaseStub();
    const repository = new AnalyticsRepository(db);

    const exercises = await repository.listExercises();
    const exercise = exercises[0];

    expect(exercise).toEqual({
      exerciseId: 'custom-landmine-press',
      name: 'Landmine press',
      metricType: 'reps',
      measurementType: 'weight_reps',
      weightMode: 'total',
    });
    await expect(repository.getExerciseHistory(exercise as AnalyticsExercise)).resolves.toEqual([
      expect.objectContaining({
        workoutSessionId: 'session-1',
        bestWeight: 30,
        repsAtBestWeight: 10,
      }),
    ]);
    expect(db.historyParams.slice(0, 3)).toEqual([
      'custom-landmine-press',
      'custom-landmine-press',
      'Landmine press',
    ]);
  });

  it('can list and chart the same compatible exercise across programs', async () => {
    const db = new AnalyticsDatabaseStub();
    const repository = new AnalyticsRepository(db);
    const exercise = (await repository.listExercises('all'))[0];
    expect(db.listSql).not.toContain('AND ws.source_plan_id = ?');
    expect(await repository.getExerciseHistoryAcrossPlans(exercise as AnalyticsExercise)).toHaveLength(1);
    expect(db.historySql).not.toContain('AND ws.source_plan_id = ?');
    expect(db.historySql).toContain('AND we.weight_mode IS ?');
    expect(db.historyParams).toEqual([
      'custom-landmine-press', 'custom-landmine-press', 'Landmine press', 'reps', 'weight_reps', 'total',
    ]);
    await repository.getExerciseHistory(exercise as AnalyticsExercise);
    expect(db.historySql).toContain('AND ws.source_plan_id = ?');
  });
});

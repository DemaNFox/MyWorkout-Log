import type { Database } from '@shared/db/types';
import type { AnalyticsExercise } from '../model/types';

export interface SetResult {
  sessionId: string;
  date: string;
  actualWeight: number;
  actualReps: number;
  seconds: number | null;
  rest: number | null;
}

export const readExerciseSets = (db: Database, exercise: AnalyticsExercise, scope: 'all' | 'active') =>
  db.getAll<SetResult>(
    `SELECT ws.id AS sessionId, COALESCE(ws.started_at,ws.finished_at,ws.created_at) AS date,
 s.actual_weight AS actualWeight, s.actual_reps AS actualReps,
 s.actual_duration_sec AS seconds, s.rest_duration_sec AS rest
 FROM workout_sessions ws
 JOIN workout_exercises we ON we.workout_session_id=ws.id
 JOIN workout_sets s ON s.workout_exercise_id=we.id
 WHERE ws.status='completed' AND s.completed=1
 AND we.exercise_id IS ? AND (we.exercise_id IS NOT NULL OR we.name_snapshot=?)
 AND we.metric_type=? AND we.measurement_type=? AND we.weight_mode IS ?
 ${scope === 'active' ? "AND ws.source_plan_id IN (SELECT id FROM plans WHERE status='active')" : ''}
 ORDER BY date, ws.id, we.sort_order, we.id, s.set_index`,
    [
      exercise.exerciseId,
      exercise.name,
      exercise.metricType ?? 'reps',
      exercise.measurementType ?? 'weight_reps',
      exercise.weightMode ?? null,
    ],
  );

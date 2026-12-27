import type { Database } from '@shared/db/types';
import type { SessionActivity } from '../model/activity';
import type { MeasurementType, WeightMode } from '@shared/types/domain';

interface Row {
  id: string;
  date: string | null;
  duration: number | null;
  name: string | null;
  exerciseId: string | null;
  snapshot: string | null;
  currentName: string | null;
  muscle: string | null;
  metric: string | null;
  measurement: MeasurementType | null;
  weightMode: WeightMode | null;
  sets: number;
}

export async function loadActivity(
  db: Database,
  scope: 'all' | 'active',
  recent = false,
): Promise<SessionActivity[]> {
  const rows =
    await db.getAll<Row>(`SELECT s.id, date(COALESCE(s.started_at,s.finished_at,s.created_at),'localtime') AS date,
 s.duration_sec AS duration,s.training_day_name_snapshot AS name,
 e.exercise_id AS exerciseId,e.name_snapshot AS snapshot,c.name AS currentName,c.primary_muscle AS muscle,
 e.metric_type AS metric,e.measurement_type AS measurement,e.weight_mode AS weightMode, COUNT(w.id) AS sets
 FROM workout_sessions s
 LEFT JOIN workout_exercises e ON e.workout_session_id=s.id
 LEFT JOIN custom_exercises c ON c.id=e.exercise_id
 LEFT JOIN workout_sets w ON w.workout_exercise_id=e.id AND w.completed=1
 WHERE s.status='completed'
 ${scope === 'active' ? "AND s.source_plan_id=(SELECT id FROM plans WHERE status='active' LIMIT 1)" : ''}
 ${recent ? "AND date(COALESCE(s.started_at,s.finished_at,s.created_at),'localtime') >= date('now','localtime','-7 days')" : ''}
 GROUP BY s.id,e.id ORDER BY date,s.started_at,s.id,e.sort_order`);
  const sessions = new Map<string, SessionActivity>();
  for (const row of rows) {
    if (!row.date) continue;
    const session: SessionActivity = sessions.get(row.id) ?? {
      id: row.id,
      date: row.date,
      duration: row.duration,
      name: row.name ?? 'Тренировка',
      sets: 0,
      movements: [],
    };
    if (row.snapshot !== null && row.sets) {
      const mode =
        row.metric === 'duration'
          ? 'Время'
          : row.measurement === 'bodyweight_reps'
            ? 'Свой вес'
            : row.measurement === 'assisted_reps'
              ? 'С поддержкой'
              : row.weightMode === 'per_dumbbell'
                ? 'На гантель'
                : row.weightMode === 'total'
                  ? 'Общий вес'
                  : 'Вес';
      session.movements.push({
        key: JSON.stringify([row.exerciseId ?? row.snapshot, row.metric, row.measurement, row.weightMode]),
        name: row.currentName ?? row.snapshot,
        muscle: row.muscle,
        sets: row.sets,
        mode,
      });
      session.sets += row.sets;
    }
    sessions.set(row.id, session);
  }
  return [...sessions.values()];
}

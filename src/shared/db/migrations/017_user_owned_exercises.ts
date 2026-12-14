import { getAllExercises } from '@entities/exercise/model/exerciseCatalog';
import { legacyExerciseNames } from '@entities/exercise/model/legacyExerciseNames';
import type { Database } from '../types';
import { nowIso } from '../../lib/date';

export const userOwnedExercisesMigration = {
  id: 17,
  async up(db: Database): Promise<void> {
    const referenceTables = [
      'planned_exercises', 'workout_exercises', 'exercise_comment_entries',
      'progress_transfer_baselines',
    ];
    const referenced = new Set<string>();
    for (const table of referenceTables) {
      const rows = await db.getAll<{ exercise_id: string | null }>(`SELECT exercise_id FROM ${table}`);
      rows.forEach(row => { if (row.exercise_id) referenced.add(row.exercise_id); });
    }
    const merges = await db.getAll<{ target_id: string }>('SELECT target_id FROM exercise_merges');
    merges.forEach(row => referenced.add(row.target_id));
    const custom = await db.getAll<{ id: string; name: string }>('SELECT id, name FROM custom_exercises');
    const existingIds = new Set(custom.map(row => row.id));
    const existingNames = new Set(custom.map(row => row.name.trim().toLocaleLowerCase()));
    const timestamp = nowIso();

    for (const exercise of getAllExercises()) {
      if (!referenced.has(exercise.id) || existingIds.has(exercise.id)) continue;
      const baseName = legacyExerciseNames[exercise.id] ?? exercise.name;
      let name = baseName;
      if (existingNames.has(name.toLocaleLowerCase())) {
        name = `${baseName} (из прежнего каталога)`;
      }
      if (existingNames.has(name.toLocaleLowerCase())) {
        name = `${baseName} (${exercise.id})`;
      }
      await db.execute(
        `INSERT INTO custom_exercises
         (id, name, equipment_type, primary_muscle, movement_type,
          default_measurement_type, default_weight_mode, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [exercise.id, name, exercise.equipmentType, exercise.primaryMuscles[0] ?? 'core',
          exercise.movementType, exercise.defaultMeasurementType,
          exercise.defaultWeightMode ?? null, timestamp, timestamp],
      );
      existingNames.add(name.toLocaleLowerCase());
    }
  },
};

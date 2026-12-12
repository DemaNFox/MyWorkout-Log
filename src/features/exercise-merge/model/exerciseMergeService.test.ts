import { ExerciseCommentRepository } from '@entities/exercise-comment/repository/exerciseCommentRepository';
import { ExerciseCatalogRepository } from '@entities/exercise/repository/exerciseCatalogRepository';
import { ImportService } from '@features/import-data/model/importService';
import { PlanRepository } from '@entities/plan/repository/planRepository';
import { TrainingDayRepository } from '@entities/training-day/repository/trainingDayRepository';
import { WorkoutRepository } from '@entities/workout/repository/workoutRepository';
import { runMigrations } from '@shared/db/migrations';
import { MemoryDatabase } from '@shared/testing/memoryDatabase';
import type { SqlValue } from '@shared/db/types';

import { ExerciseMergeService } from './exerciseMergeService';

const createExercise = (db: MemoryDatabase, name: string, mode: 'total' | 'per_dumbbell' = 'total') =>
  new ExerciseCatalogRepository(db).create({
    name, equipmentType: 'dumbbell', primaryMuscle: 'back', movementType: 'row',
    defaultMeasurementType: 'weight_reps', defaultWeightMode: mode,
  });

it('merges references while preserving completed sets, snapshots and comments', async () => {
  const db = new MemoryDatabase();
  await runMigrations(db);
  const source = await createExercise(db, 'Old row');
  const target = await createExercise(db, 'Main row');
  const plan = await new PlanRepository(db).create('Routine');
  const day = await new TrainingDayRepository(db).createDay(plan.id, 'Back');
  const planned = await new TrainingDayRepository(db).addExercise({
    trainingDayId: day.id, name: source.name, exerciseId: source.id,
    targetSets: 1, targetReps: 8, targetWeight: 12,
  });
  const workouts = new WorkoutRepository(db);
  const session = await workouts.createSession({
    sourcePlanId: plan.id, sourceTrainingDayId: day.id,
    planNameSnapshot: plan.name, trainingDayNameSnapshot: day.name,
  });
  const exercise = await workouts.addExercise({
    workoutSessionId: session.id, sourcePlannedExerciseId: planned.id,
    exerciseId: source.id, nameSnapshot: source.name, noteSnapshot: null,
    measurementType: 'weight_reps', weightMode: 'total', order: 1,
  });
  const set = await workouts.addSet({
    workoutExerciseId: exercise.id, setIndex: 1,
    targetWeight: 12, targetReps: 8, actualWeight: 14, actualReps: 9,
  });
  await workouts.completeSet(set.id, 14, 9);
  await workouts.finishSession(session.id, 'completed');
  await new ExerciseCommentRepository(db).save(source.id, 'Keep elbows close');
  await db.execute('INSERT INTO progress_transfer_baselines (id, exercise_id) VALUES (?, ?)', ['baseline-1', source.id]);
  const originalSet = await workouts.getSet(set.id);

  const service = new ExerciseMergeService(db);
  await expect(service.preview(source.id, target.id)).resolves.toMatchObject({
    plannedCount: 1, historyCount: 1, commentCount: 1,
  });
  await service.merge(source.id, target.id);

  expect((await new TrainingDayRepository(db).listExercises(day.id))[0]?.exerciseId).toBe(target.id);
  expect((await workouts.listExercises(session.id))[0]).toMatchObject({ exerciseId: target.id, nameSnapshot: source.name });
  expect(await workouts.getSet(set.id)).toEqual(originalSet);
  expect((await new ExerciseCommentRepository(db).list(target.id))[0]?.text).toBe('Keep elbows close');
  expect((await db.getFirst<{ exercise_id: string }>('SELECT * FROM progress_transfer_baselines WHERE id = ?', ['baseline-1']))?.exercise_id).toBe(target.id);
  const catalog = new ExerciseCatalogRepository(db);
  expect((await catalog.list()).some(item => item.id === source.id)).toBe(false);
  expect((await catalog.getById(source.id))?.id).toBe(target.id);
  expect((await catalog.findByName(source.name))?.id).toBe(target.id);
  await expect(catalog.delete(target.id)).rejects.toMatchObject({ code: 'exercise.mergeTargetInUse' });
});

it('uses the canonical exercise for later imports with an old ID or name', async () => {
  const db = new MemoryDatabase();
  await runMigrations(db);
  const source = await createExercise(db, 'Old row');
  const target = await createExercise(db, 'Main row');
  await new ExerciseMergeService(db).merge(source.id, target.id);
  const program = (exerciseId?: string) => JSON.stringify({
    schemaVersion: 2, type: 'workout-programs', exportedAt: '2026-12-12T12:00:00.000Z',
    payload: {
      exerciseDictionary: exerciseId ? [{ ...source, isCustom: true }] : [],
      programs: [{ name: 'Imported', days: [{ name: 'Day', order: 1, exercises: [{
        name: source.name, ...(exerciseId ? { exerciseId } : {}),
        measurementType: 'weight_reps', weightMode: 'total',
        targetSets: 2, targetReps: 8, targetWeight: 10, note: null, order: 1,
      }] }] }],
    },
  });
  for (const id of [source.id, undefined]) {
    const result = await new ImportService(db).importJson(program(id));
    const days = await new TrainingDayRepository(db).listDays(result.importedPlanIds[0] ?? '');
    const exercises = await new TrainingDayRepository(db).listExercises(days[0]?.id ?? '');
    expect(exercises[0]?.exerciseId).toBe(target.id);
  }
});

it('flattens a second merge and rejects incompatible or open-workout merges', async () => {
  const db = new MemoryDatabase();
  await runMigrations(db);
  const first = await createExercise(db, 'First row');
  const second = await createExercise(db, 'Second row');
  const final = await createExercise(db, 'Final row');
  const incompatible = await createExercise(db, 'Per dumbbell row', 'per_dumbbell');
  const service = new ExerciseMergeService(db);
  await expect(service.preview(first.id, incompatible.id)).rejects.toMatchObject({ code: 'exerciseMerge.incompatible' });
  const plan = await new PlanRepository(db).create('Routine');
  const open = await new WorkoutRepository(db).createSession({
    sourcePlanId: plan.id, sourceTrainingDayId: null,
    planNameSnapshot: plan.name, trainingDayNameSnapshot: null,
  });
  await expect(service.preview(first.id, second.id)).rejects.toMatchObject({ code: 'exerciseMerge.openWorkout' });
  await new WorkoutRepository(db).finishSession(open.id, 'completed');
  await service.merge(first.id, second.id);
  await service.merge(second.id, final.id);
  expect(await new ExerciseCatalogRepository(db).resolveId(first.id)).toBe(final.id);
  await expect(service.merge(first.id, final.id)).rejects.toMatchObject({ code: 'exerciseMerge.invalidSelection' });
});

it('rolls back all references when a merge write fails', async () => {
  class FailingDatabase extends MemoryDatabase {
    override async execute(sql: string, params: readonly SqlValue[] = []) {
      if (sql.startsWith('UPDATE workout_exercises SET exercise_id')) throw new Error('write failed');
      return super.execute(sql, params);
    }
  }
  const db = new FailingDatabase();
  await runMigrations(db);
  const source = await createExercise(db, 'Old row');
  const target = await createExercise(db, 'Main row');
  const plan = await new PlanRepository(db).create('Routine');
  const day = await new TrainingDayRepository(db).createDay(plan.id, 'Back');
  const planned = await new TrainingDayRepository(db).addExercise({
    trainingDayId: day.id, name: source.name, exerciseId: source.id,
    targetSets: 1, targetReps: 8, targetWeight: 12,
  });
  await expect(new ExerciseMergeService(db).merge(source.id, target.id)).rejects.toThrow('write failed');
  expect((await new TrainingDayRepository(db).listExercises(day.id))[0]?.id).toBe(planned.id);
  expect((await new TrainingDayRepository(db).listExercises(day.id))[0]?.exerciseId).toBe(source.id);
  expect(await new ExerciseCatalogRepository(db).resolveId(source.id)).toBe(source.id);
});

import { PlanRepository } from '@entities/plan/repository/planRepository';
import { TrainingDayRepository } from '@entities/training-day/repository/trainingDayRepository';
import { runMigrations } from '@shared/db/migrations';
import { MemoryDatabase } from '@shared/testing/memoryDatabase';
import { userOwnedExercisesMigration } from '@shared/db/migrations/017_user_owned_exercises';

import { ExerciseCatalogRepository } from './exerciseCatalogRepository';

const customExercise = {
  name: 'Single-arm landmine press',
  equipmentType: 'barbell' as const,
  primaryMuscle: 'shoulders' as const,
  movementType: 'vertical_press' as const,
  defaultMeasurementType: 'weight_reps' as const,
  defaultWeightMode: 'total' as const,
};

describe('ExerciseCatalogRepository', () => {
  it('creates and edits a custom exercise without changing its stable ID', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const repository = new ExerciseCatalogRepository(db);

    const created = await repository.create(customExercise);
    await repository.update(created.id, { ...customExercise, name: 'Half-kneeling landmine press' });

    await expect(repository.getById(created.id)).resolves.toMatchObject({
      id: created.id,
      name: 'Half-kneeling landmine press',
      equipmentType: 'barbell',
      isCustom: true,
    });
  });

  it('uses custom exercises in plans and protects referenced records from deletion', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const catalog = new ExerciseCatalogRepository(db);
    const custom = await catalog.create(customExercise);
    const plan = await new PlanRepository(db).create('Program');
    const days = new TrainingDayRepository(db);
    const day = await days.createDay(plan.id, 'Day');

    const planned = await days.addExercise({
      trainingDayId: day.id,
      exerciseId: custom.id,
      name: custom.name,
      targetSets: 3,
      targetReps: 8,
      targetWeight: 20,
    });

    expect(planned).toMatchObject({
      exerciseId: custom.id,
      measurementType: 'weight_reps',
      weightMode: 'total',
    });
    await expect(catalog.delete(custom.id)).rejects.toMatchObject({ code: 'exercise.inUse' });
  });

  it('deletes an unused custom exercise', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const repository = new ExerciseCatalogRepository(db);
    const custom = await repository.create({
      ...customExercise,
      name: 'Temporary exercise',
      equipmentType: 'bodyweight',
      defaultMeasurementType: 'bodyweight_reps',
      defaultWeightMode: null,
    });

    await repository.delete(custom.id);

    await expect(repository.getById(custom.id)).resolves.toBeNull();
  });

  it('keeps an exercise that is referenced only by completed history', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const catalog = new ExerciseCatalogRepository(db);
    const custom = await catalog.create(customExercise);
    await db.execute('INSERT INTO workout_exercises (id, exercise_id) VALUES (?, ?)', ['old-entry', custom.id]);
    await expect(catalog.delete(custom.id)).rejects.toMatchObject({ code: 'exercise.inUse' });
  });

  it('starts with an empty user-owned catalog', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    expect(await new ExerciseCatalogRepository(db).list()).toEqual([]);
  });

  it('promotes only referenced legacy exercises to editable records with stable IDs', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const plan = await new PlanRepository(db).create('Program');
    const day = await new TrainingDayRepository(db).createDay(plan.id, 'Push');
    await new TrainingDayRepository(db).addExercise({
      trainingDayId: day.id, name: 'Bench Press', exerciseId: 'barbell-bench-press',
      targetSets: 3, targetReps: 8, targetWeight: 60,
    });
    await userOwnedExercisesMigration.up(db);
    const catalog = new ExerciseCatalogRepository(db);
    expect(await catalog.list()).toEqual([
      expect.objectContaining({ id: 'barbell-bench-press', name: 'Жим штанги лёжа', isCustom: true }),
    ]);
    await catalog.update('barbell-bench-press', {
      name: 'Мой жим штанги', equipmentType: 'barbell', primaryMuscle: 'chest',
      movementType: 'horizontal_press', defaultMeasurementType: 'weight_reps', defaultWeightMode: 'total',
    });
    expect((await catalog.getById('barbell-bench-press'))?.name).toBe('Мой жим штанги');
    await expect(catalog.delete('barbell-bench-press')).rejects.toMatchObject({ code: 'exercise.inUse' });
  });
});

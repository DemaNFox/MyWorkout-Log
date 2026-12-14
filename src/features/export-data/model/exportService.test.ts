import { PlanRepository } from '@entities/plan/repository/planRepository';
import { TrainingDayRepository } from '@entities/training-day/repository/trainingDayRepository';
import { WorkoutRepository } from '@entities/workout/repository/workoutRepository';
import { ExerciseCommentRepository } from '@entities/exercise-comment/repository/exerciseCommentRepository';
import { ExerciseCatalogRepository } from '@entities/exercise/repository/exerciseCatalogRepository';
import { runMigrations } from '@shared/db/migrations';
import { MemoryDatabase } from '@shared/testing/memoryDatabase';

import { ExportService } from './exportService';

describe('ExportService', () => {
  it('exports exercise comments separately with their exercise dictionary', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    await new ExerciseCatalogRepository(db).ensureLegacyBuiltIn('back-squat');
    await new ExerciseCommentRepository(db).save('back-squat', 'Keep the chest up');

    const exported = await new ExportService(db).exportExerciseComments();

    expect(exported.type).toBe('exercise-comments');
    expect(exported.payload.comments).toEqual([
      expect.objectContaining({ exerciseId: 'back-squat', text: 'Keep the chest up' }),
    ]);
    expect(exported.payload.exerciseDictionary).toEqual([
      expect.objectContaining({ id: 'back-squat', name: 'Приседания со штангой' }),
    ]);
  });

  it('exports selected programs as one importable JSON envelope', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    await new ExerciseCatalogRepository(db).ensureLegacyBuiltIn('barbell-bench-press');
    const plans = new PlanRepository(db);
    const days = new TrainingDayRepository(db);

    const firstPlan = await plans.create('Strength');
    const firstDay = await days.createDay(firstPlan.id, 'Push');
    await days.addExercise({
      trainingDayId: firstDay.id,
      name: 'Жим штанги лёжа',
      targetSets: 4,
      targetReps: 5,
      targetWeight: 80,
      note: null,
    });
    const secondPlan = await plans.create('Pull');

    const exported = await new ExportService(db).exportPrograms([firstPlan.id, secondPlan.id]);

    expect(exported.type).toBe('workout-programs');
    expect(exported.schemaVersion).toBe(2);
    expect(exported.payload.exerciseDictionary).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'barbell-bench-press',
          equipmentType: 'barbell',
          defaultWeightMode: 'total',
        }),
      ]),
    );
    expect(exported.payload.programs).toEqual([
      {
        name: 'Strength',
        days: [
          {
            name: 'Push',
            order: 1,
            exercises: [
              {
                exerciseId: 'barbell-bench-press',
                measurementType: 'weight_reps',
                metricType: 'reps',
                name: 'Жим штанги лёжа',
                targetSets: 4,
                targetReps: 5,
                targetWeight: 80,
                weightMode: 'total',
                targetDurationSec: null,
                note: null,
                order: 1,
              },
            ],
          },
        ],
      },
      {
        name: 'Pull',
        days: [],
      },
    ]);
  });

  it('can include the full catalog while retaining stable IDs in a program', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const catalog = new ExerciseCatalogRepository(db);
    await catalog.ensureLegacyBuiltIn('barbell-bench-press');
    const extra = await catalog.create({
      name: 'Travel band row', equipmentType: 'band', primaryMuscle: 'back',
      movementType: 'row', defaultMeasurementType: 'weight_reps', defaultWeightMode: 'total',
    });
    const plan = await new PlanRepository(db).create('Routine');
    const day = await new TrainingDayRepository(db).createDay(plan.id, 'Day');
    await new TrainingDayRepository(db).addExercise({
      trainingDayId: day.id, name: 'Жим штанги лёжа', targetSets: 3, targetReps: 8, targetWeight: 50,
    });

    const service = new ExportService(db);
    const selectedOnly = await service.exportPrograms([plan.id]);
    const fullCatalog = await service.exportPrograms([plan.id], true);
    expect(selectedOnly.payload.exerciseDictionary?.some(exercise => exercise.id === extra.id)).toBe(false);
    expect(fullCatalog.payload.exerciseDictionary?.some(exercise => exercise.id === extra.id)).toBe(true);
    expect(fullCatalog.payload.programs[0]?.days[0]?.exercises[0]?.exerciseId).toBe('barbell-bench-press');
  });

  it('exports selected program history with sessions and exercise progress', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const plans = new PlanRepository(db);
    const days = new TrainingDayRepository(db);
    const workouts = new WorkoutRepository(db);

    const inactivePlan = await plans.create('Strength');
    const activePlan = await plans.create('Hypertrophy');
    await plans.activate(activePlan.id);
    const day = await days.createDay(inactivePlan.id, 'Push');
    const plannedExercise = await days.addExercise({
      trainingDayId: day.id,
      name: 'Bench Press',
      targetSets: 2,
      targetReps: 5,
      targetWeight: 80,
    });

    const firstSession = await workouts.createSession({
      sourcePlanId: inactivePlan.id,
      sourceTrainingDayId: day.id,
      planNameSnapshot: inactivePlan.name,
      trainingDayNameSnapshot: day.name,
    });
    const firstExercise = await workouts.addExercise({
      workoutSessionId: firstSession.id,
      sourcePlannedExerciseId: plannedExercise.id,
      nameSnapshot: plannedExercise.name,
      noteSnapshot: null,
      order: 1,
    });
    await workouts.updateExerciseNote(firstExercise.id, 'Pause on the chest');
    const firstSet = await workouts.addSet({
      workoutExerciseId: firstExercise.id,
      setIndex: 1,
      targetWeight: 80,
      targetReps: 5,
      actualWeight: 80,
      actualReps: 5,
    });
    await workouts.completeSet(firstSet.id, 80, 5);
    await workouts.startRest(firstSet.id, 90);
    await workouts.finishRest(firstSet.id, 75);
    const variedSet = await workouts.addSet({
      workoutExerciseId: firstExercise.id,
      setIndex: 2,
      targetWeight: 80,
      targetReps: 5,
      actualWeight: 80,
      actualReps: 5,
    });
    await workouts.completeSet(variedSet.id, 70, 8);

    const secondSession = await workouts.createSession({
      sourcePlanId: inactivePlan.id,
      sourceTrainingDayId: day.id,
      planNameSnapshot: inactivePlan.name,
      trainingDayNameSnapshot: day.name,
    });
    const secondExercise = await workouts.addExercise({
      workoutSessionId: secondSession.id,
      sourcePlannedExerciseId: plannedExercise.id,
      nameSnapshot: plannedExercise.name,
      noteSnapshot: null,
      order: 1,
    });
    const secondSet = await workouts.addSet({
      workoutExerciseId: secondExercise.id,
      setIndex: 1,
      targetWeight: 82.5,
      targetReps: 5,
      actualWeight: 82.5,
      actualReps: 5,
    });
    await workouts.completeSet(secondSet.id, 82.5, 5);

    const exported = await new ExportService(db).exportProgramHistory([inactivePlan.id]);
    const exportedProgram = exported.payload.programs[0];

    expect(exported.type).toBe('program-history');
    expect(exported.payload.programs).toHaveLength(1);
    expect(exportedProgram?.plan).toEqual({
      id: inactivePlan.id,
      name: 'Strength',
      status: 'inactive',
    });
    expect(exportedProgram?.sessions).toHaveLength(2);
    expect(
      exportedProgram?.sessions
        .flatMap(session => session.exercises)
        .flatMap(exercise => exercise.sets)
        .some(set => set.actualWeight === 82.5 && set.actualReps === 5 && set.completed),
    ).toBe(true);
    expect(
      exportedProgram?.sessions
        .flatMap(session => session.exercises)
        .flatMap(exercise => exercise.sets),
    ).toEqual(expect.arrayContaining([
      expect.objectContaining({
        index: 1,
        actualWeight: 80,
        actualReps: 5,
        restDurationSec: 75,
        restTargetSec: 90,
      }),
      expect.objectContaining({
        index: 2,
        actualWeight: 70,
        actualReps: 8,
      }),
    ]));
    expect(
      exportedProgram?.sessions
        .flatMap(session => session.exercises)
        .some(exercise => exercise.note === 'Pause on the chest'),
    ).toBe(true);
    expect(exportedProgram?.exerciseProgress).toEqual([
      {
        exerciseName: 'Bench Press',
        bestResult: {
          weight: 82.5,
          reps: 5,
          date: expect.any(String),
        },
        history: [
          expect.objectContaining({
            bestWeight: 80,
            repsAtBestWeight: 5,
            trend: 'none',
          }),
          expect.objectContaining({
            bestWeight: 82.5,
            repsAtBestWeight: 5,
            trend: 'up',
          }),
        ],
      },
    ]);
  });
});

import { PlanRepository } from '@entities/plan/repository/planRepository';
import { TrainingDayRepository } from '@entities/training-day/repository/trainingDayRepository';
import { runMigrations } from '@shared/db/migrations';
import { MemoryDatabase } from '@shared/testing/memoryDatabase';

import { WorkoutRepository } from './workoutRepository';

describe('WorkoutRepository', () => {
  it('lists completed workouts from older and active programs together', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const plans = new PlanRepository(db);
    const workouts = new WorkoutRepository(db);
    const oldPlan = await plans.create('Old routine');
    const newPlan = await plans.create('New routine');
    const oldSession = await workouts.createSession({ sourcePlanId: oldPlan.id, sourceTrainingDayId: null, planNameSnapshot: oldPlan.name, trainingDayNameSnapshot: 'Day A' });
    const newSession = await workouts.createSession({ sourcePlanId: newPlan.id, sourceTrainingDayId: null, planNameSnapshot: newPlan.name, trainingDayNameSnapshot: 'Day B' });
    await workouts.finishSession(oldSession.id, 'completed');
    await workouts.finishSession(newSession.id, 'completed');

    expect((await workouts.listFinishedSessionsAcrossPlans()).map(session => session.id)).toEqual(
      expect.arrayContaining([oldSession.id, newSession.id]),
    );
  });

  it('stores exercise timer state separately from rest and saves the note for future workouts', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const plans = new PlanRepository(db);
    const days = new TrainingDayRepository(db);
    const workouts = new WorkoutRepository(db);
    const plan = await plans.create('Core');
    const day = await days.createDay(plan.id, 'Day');
    const plannedExercise = await days.addExercise({
      trainingDayId: day.id,
      name: 'Plank',
      metricType: 'duration',
      targetSets: 1,
      targetReps: 0,
      targetWeight: 0,
      targetDurationSec: 60,
    });
    const session = await workouts.createSession({
      sourcePlanId: plan.id,
      sourceTrainingDayId: day.id,
      planNameSnapshot: plan.name,
      trainingDayNameSnapshot: day.name,
    });
    const exercise = await workouts.addExercise({
      workoutSessionId: session.id,
      sourcePlannedExerciseId: plannedExercise.id,
      nameSnapshot: plannedExercise.name,
      noteSnapshot: null,
      metricType: 'duration',
      order: 1,
    });
    const set = await workouts.addSet({
      workoutExerciseId: exercise.id,
      setIndex: 1,
      targetWeight: 0,
      targetReps: 0,
      targetDurationSec: 60,
      actualWeight: 0,
      actualReps: 0,
      actualDurationSec: 60,
    });

    await workouts.startExerciseTimer(set.id);
    expect(await workouts.getSet(set.id)).toMatchObject({
      exerciseStartedAt: expect.any(String),
      restStartedAt: null,
    });
    await workouts.stopExerciseTimer(set.id, 42);
    await workouts.updateExerciseNote(exercise.id, 'Harder on the left side');

    expect(await workouts.getSet(set.id)).toMatchObject({
      exerciseStartedAt: null,
      actualDurationSec: 42,
      restStartedAt: null,
    });
    expect((await workouts.listExercises(session.id))[0]?.noteSnapshot).toBe('Harder on the left side');
    expect((await days.listExercises(day.id))[0]?.note).toBe('Harder on the left side');
  });

  it('saves a workout comment for the same exercise in every plan day', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const plans = new PlanRepository(db);
    const days = new TrainingDayRepository(db);
    const workouts = new WorkoutRepository(db);
    const plan = await plans.create('Strength');
    const firstDay = await days.createDay(plan.id, 'Push A');
    const secondDay = await days.createDay(plan.id, 'Push B');
    const firstPlannedExercise = await days.addExercise({
      trainingDayId: firstDay.id,
      name: 'Bench press',
      targetSets: 1,
      targetReps: 5,
      targetWeight: 80,
    });
    await days.addExercise({
      trainingDayId: secondDay.id,
      name: 'BENCH PRESS',
      targetSets: 1,
      targetReps: 8,
      targetWeight: 70,
    });
    const session = await workouts.createSession({
      sourcePlanId: plan.id,
      sourceTrainingDayId: firstDay.id,
      planNameSnapshot: plan.name,
      trainingDayNameSnapshot: firstDay.name,
    });
    const workoutExercise = await workouts.addExercise({
      workoutSessionId: session.id,
      sourcePlannedExerciseId: firstPlannedExercise.id,
      nameSnapshot: firstPlannedExercise.name,
      noteSnapshot: null,
      order: 1,
    });

    await workouts.updateExerciseNote(workoutExercise.id, 'Use a controlled eccentric');

    await expect(days.listExercises(firstDay.id)).resolves.toEqual([
      expect.objectContaining({ note: 'Use a controlled eccentric' }),
    ]);
    await expect(days.listExercises(secondDay.id)).resolves.toEqual([
      expect.objectContaining({ note: 'Use a controlled eccentric' }),
    ]);
  });

  it('updates editable values of a pending set', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const workouts = new WorkoutRepository(db);
    const session = await workouts.createSession({
      sourcePlanId: null,
      sourceTrainingDayId: null,
      planNameSnapshot: 'Plan',
      trainingDayNameSnapshot: 'Day',
    });
    const exercise = await workouts.addExercise({
      workoutSessionId: session.id,
      sourcePlannedExerciseId: null,
      nameSnapshot: 'Plank',
      noteSnapshot: null,
      metricType: 'duration',
      order: 1,
    });
    const set = await workouts.addSet({
      workoutExerciseId: exercise.id,
      setIndex: 2,
      targetWeight: 0,
      targetReps: 0,
      targetDurationSec: 40,
      actualWeight: 0,
      actualReps: 0,
      actualDurationSec: 40,
    });

    await workouts.updatePendingSetValues(set.id, {
      actualWeight: 0,
      actualReps: 0,
      actualDurationSec: 60,
      targetDurationSec: 60,
    });

    await expect(workouts.getSet(set.id)).resolves.toMatchObject({
      completed: false,
      targetDurationSec: 60,
      actualDurationSec: 60,
    });
  });

  it('prefills the next pending set from the latest completed set after completion and edits', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const workouts = new WorkoutRepository(db);
    const session = await workouts.createSession({
      sourcePlanId: null,
      sourceTrainingDayId: null,
      planNameSnapshot: 'Plan',
      trainingDayNameSnapshot: 'Day',
    });
    const exercise = await workouts.addExercise({
      workoutSessionId: session.id,
      sourcePlannedExerciseId: null,
      nameSnapshot: 'Bench Press',
      noteSnapshot: null,
      order: 1,
    });
    const first = await workouts.addSet({
      workoutExerciseId: exercise.id,
      setIndex: 1,
      targetWeight: 80,
      targetReps: 5,
      actualWeight: 80,
      actualReps: 5,
    });
    const second = await workouts.addSet({
      workoutExerciseId: exercise.id,
      setIndex: 2,
      targetWeight: 80,
      targetReps: 5,
      actualWeight: 0,
      actualReps: 0,
    });
    const third = await workouts.addSet({
      workoutExerciseId: exercise.id,
      setIndex: 3,
      targetWeight: 80,
      targetReps: 5,
      actualWeight: 0,
      actualReps: 0,
    });

    await workouts.completeSet(first.id, 82.5, 6);
    await expect(workouts.getSet(second.id)).resolves.toMatchObject({
      actualWeight: 82.5,
      actualReps: 6,
    });

    await workouts.completeSet(second.id, 85, 5);
    await workouts.updateCompletedSetResult(second.id, 87.5, 4);
    await expect(workouts.getSet(third.id)).resolves.toMatchObject({
      actualWeight: 87.5,
      actualReps: 4,
    });

    await workouts.updateCompletedSetResult(first.id, 70, 10);
    await expect(workouts.getSet(third.id)).resolves.toMatchObject({
      actualWeight: 87.5,
      actualReps: 4,
    });
  });

  it('lists workout sessions only for the active plan', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const plans = new PlanRepository(db);
    const workouts = new WorkoutRepository(db);

    const inactivePlan = await plans.create('Inactive');
    const activePlan = await plans.create('Active');
    await plans.activate(activePlan.id);

    await workouts.createSession({
      sourcePlanId: inactivePlan.id,
      sourceTrainingDayId: null,
      planNameSnapshot: inactivePlan.name,
      trainingDayNameSnapshot: 'Day',
    });
    const activeSession = await workouts.createSession({
      sourcePlanId: activePlan.id,
      sourceTrainingDayId: null,
      planNameSnapshot: activePlan.name,
      trainingDayNameSnapshot: 'Day',
    });

    const sessions = await workouts.listSessionsForActivePlan();

    expect(sessions.map(session => session.id)).toEqual([activeSession.id]);
  });

  it('returns no display history when there is no active plan', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const plans = new PlanRepository(db);
    const workouts = new WorkoutRepository(db);

    const plan = await plans.create('Inactive');
    await workouts.createSession({
      sourcePlanId: plan.id,
      sourceTrainingDayId: null,
      planNameSnapshot: plan.name,
      trainingDayNameSnapshot: 'Day',
    });

    await expect(workouts.listSessionsForActivePlan()).resolves.toEqual([]);
  });

  it('returns the open workout session for the active plan', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const plans = new PlanRepository(db);
    const workouts = new WorkoutRepository(db);

    const inactivePlan = await plans.create('Inactive');
    const activePlan = await plans.create('Active');
    await plans.activate(activePlan.id);

    await workouts.createSession({
      sourcePlanId: inactivePlan.id,
      sourceTrainingDayId: null,
      planNameSnapshot: inactivePlan.name,
      trainingDayNameSnapshot: 'Inactive day',
    });
    const activeSession = await workouts.createSession({
      sourcePlanId: activePlan.id,
      sourceTrainingDayId: null,
      planNameSnapshot: activePlan.name,
      trainingDayNameSnapshot: 'Active day',
    });

    await expect(workouts.getOpenSessionForActivePlan()).resolves.toMatchObject({
      id: activeSession.id,
      trainingDayNameSnapshot: 'Active day',
    });

    await workouts.finishSession(activeSession.id, 'completed');

    await expect(workouts.getOpenSessionForActivePlan()).resolves.toBeNull();
  });

  it('closes stale open sessions for the same plan when a workout is completed', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const plans = new PlanRepository(db);
    const workouts = new WorkoutRepository(db);

    const activePlan = await plans.create('Active');
    await plans.activate(activePlan.id);

    const staleSession = await workouts.createSession({
      sourcePlanId: activePlan.id,
      sourceTrainingDayId: null,
      planNameSnapshot: activePlan.name,
      trainingDayNameSnapshot: 'Push',
    });
    const currentSession = await workouts.createSession({
      sourcePlanId: activePlan.id,
      sourceTrainingDayId: null,
      planNameSnapshot: activePlan.name,
      trainingDayNameSnapshot: 'Push',
    });

    await workouts.finishSession(currentSession.id, 'completed');

    await expect(workouts.getSession(currentSession.id)).resolves.toMatchObject({
      status: 'completed',
      finishedAt: expect.any(String),
    });
    await expect(workouts.getSession(staleSession.id)).resolves.toMatchObject({
      status: 'interrupted',
      finishedAt: expect.any(String),
    });
    await expect(workouts.getOpenSessionForActivePlan()).resolves.toBeNull();
  });

  it('deletes a workout session with its exercises and sets', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const workouts = new WorkoutRepository(db);

    const session = await workouts.createSession({
      sourcePlanId: null,
      sourceTrainingDayId: null,
      planNameSnapshot: 'Plan',
      trainingDayNameSnapshot: 'Day',
    });
    const exercise = await workouts.addExercise({
      workoutSessionId: session.id,
      sourcePlannedExerciseId: null,
      nameSnapshot: 'Bench Press',
      noteSnapshot: null,
      order: 1,
    });
    const set = await workouts.addSet({
      workoutExerciseId: exercise.id,
      setIndex: 1,
      targetWeight: 80,
      targetReps: 5,
      actualWeight: 80,
      actualReps: 5,
    });

    await workouts.deleteSession(session.id);

    await expect(workouts.getSession(session.id)).resolves.toBeNull();
    await expect(workouts.listExercises(session.id)).resolves.toEqual([]);
    await expect(workouts.getSet(set.id)).resolves.toBeNull();
  });

  it('clears finished history for the active plan without deleting open workouts', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const plans = new PlanRepository(db);
    const workouts = new WorkoutRepository(db);

    const activePlan = await plans.create('Active');
    await plans.activate(activePlan.id);
    const finishedSession = await workouts.createSession({
      sourcePlanId: activePlan.id,
      sourceTrainingDayId: null,
      planNameSnapshot: activePlan.name,
      trainingDayNameSnapshot: 'Push',
    });
    await workouts.finishSession(finishedSession.id, 'completed');
    const openSession = await workouts.createSession({
      sourcePlanId: activePlan.id,
      sourceTrainingDayId: null,
      planNameSnapshot: activePlan.name,
      trainingDayNameSnapshot: 'Pull',
    });

    await expect(workouts.clearFinishedSessionsForActivePlan()).resolves.toBe(1);

    await expect(workouts.getSession(finishedSession.id)).resolves.toBeNull();
    await expect(workouts.getSession(openSession.id)).resolves.toMatchObject({ id: openSession.id });
  });

  it('tracks rest timing for a completed set', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const workouts = new WorkoutRepository(db);

    const session = await workouts.createSession({
      sourcePlanId: null,
      sourceTrainingDayId: null,
      planNameSnapshot: 'Plan',
      trainingDayNameSnapshot: 'Day',
    });
    const exercise = await workouts.addExercise({
      workoutSessionId: session.id,
      sourcePlannedExerciseId: null,
      nameSnapshot: 'Bench Press',
      noteSnapshot: null,
      order: 1,
    });
    const set = await workouts.addSet({
      workoutExerciseId: exercise.id,
      setIndex: 1,
      targetWeight: 80,
      targetReps: 5,
      actualWeight: 80,
      actualReps: 5,
    });

    await workouts.completeSet(set.id, 80, 5);
    await workouts.startRest(set.id, 120);
    const runningRest = await workouts.getSet(set.id);

    expect(runningRest).toMatchObject({
      restFinishedAt: null,
      restDurationSec: null,
      restTargetSec: 120,
    });
    expect(runningRest?.restStartedAt).toEqual(expect.any(String));

    await workouts.finishRest(set.id);
    const finishedRest = await workouts.getSet(set.id);

    expect(finishedRest?.restFinishedAt).toEqual(expect.any(String));
    expect(finishedRest?.restDurationSec).toEqual(expect.any(Number));

    await workouts.updateRestDuration(set.id, 180);
    await expect(workouts.getSet(set.id)).resolves.toMatchObject({
      restDurationSec: 180,
    });

    await workouts.resetRest(set.id);
    await expect(workouts.getSet(set.id)).resolves.toMatchObject({
      restStartedAt: null,
      restFinishedAt: null,
      restDurationSec: null,
    });
  });

  it('requires sets of an exercise to be completed in order', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const workouts = new WorkoutRepository(db);
    const session = await workouts.createSession({
      sourcePlanId: null,
      sourceTrainingDayId: null,
      planNameSnapshot: 'Plan',
      trainingDayNameSnapshot: 'Day',
    });
    const exercise = await workouts.addExercise({
      workoutSessionId: session.id,
      sourcePlannedExerciseId: null,
      nameSnapshot: 'Bench Press',
      noteSnapshot: null,
      order: 1,
    });
    const first = await workouts.addSet({
      workoutExerciseId: exercise.id,
      setIndex: 1,
      targetWeight: 80,
      targetReps: 5,
      actualWeight: 80,
      actualReps: 5,
    });
    const second = await workouts.addSet({
      workoutExerciseId: exercise.id,
      setIndex: 2,
      targetWeight: 80,
      targetReps: 5,
      actualWeight: 80,
      actualReps: 5,
    });

    await expect(workouts.completeSet(second.id, 80, 5)).rejects.toMatchObject({
      code: 'workout.setOutOfOrder',
    });
    await workouts.completeSet(first.id, 80, 5);
    await expect(workouts.completeSet(second.id, 80, 5)).resolves.toBeUndefined();
  });

  it('stores the workout comment and keeps repeated completion idempotent', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const workouts = new WorkoutRepository(db);
    const session = await workouts.createSession({
      sourcePlanId: null,
      sourceTrainingDayId: null,
      planNameSnapshot: 'Plan',
      trainingDayNameSnapshot: 'Day',
    });

    await workouts.finishSession(session.id, 'completed', '  Strong session  ');
    const firstFinished = await workouts.getSession(session.id);
    await workouts.finishSession(session.id, 'completed', 'Must not overwrite');

    await expect(workouts.getSession(session.id)).resolves.toEqual(firstFinished);
    expect(firstFinished?.comment).toBe('Strong session');
  });

  it('stores effort on each completed set', async () => {
    const db = new MemoryDatabase();
    await runMigrations(db);
    const workouts = new WorkoutRepository(db);
    const session = await workouts.createSession({
      sourcePlanId: null,
      sourceTrainingDayId: null,
      planNameSnapshot: 'Plan',
      trainingDayNameSnapshot: 'Day',
    });
    const exercise = await workouts.addExercise({
      workoutSessionId: session.id,
      sourcePlannedExerciseId: null,
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Bench Press',
      noteSnapshot: null,
      measurementType: 'weight_reps',
      weightMode: 'total',
      order: 1,
    });
    const set = await workouts.addSet({
      workoutExerciseId: exercise.id,
      setIndex: 1,
      targetWeight: 80,
      targetReps: 5,
      actualWeight: 80,
      actualReps: 5,
    });

    await workouts.completeSet(set.id, 80, 5, null, 'hard');

    await expect(workouts.getSet(set.id)).resolves.toMatchObject({ effort: 'hard' });
  });
});

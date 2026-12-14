import { parseImportEnvelope } from '@entities/import-export/lib/validateImportEnvelope';
import { PlanRepository } from '@entities/plan/repository/planRepository';
import type { WorkoutPlanPayload } from '@entities/import-export/model/types';
import type { Exercise } from '@entities/exercise/model/types';
import { ExerciseCatalogRepository } from '@entities/exercise/repository/exerciseCatalogRepository';
import { TrainingDayRepository } from '@entities/training-day/repository/trainingDayRepository';
import type { Database } from '@shared/db/types';
import { AppError } from '@shared/lib/errors';
import { ExerciseCommentRepository } from '@entities/exercise-comment/repository/exerciseCommentRepository';

export interface ImportResult {
  importedPlanIds: string[];
  importedCommentCount?: number;
}

const hasCompatibleIdentity = (local: Exercise, incoming: Exercise): boolean =>
  local.equipmentType === incoming.equipmentType &&
  local.movementType === incoming.movementType &&
  local.defaultMeasurementType === incoming.defaultMeasurementType &&
  (local.defaultWeightMode ?? null) === (incoming.defaultWeightMode ?? null);

export class ImportService {
  constructor(private readonly db: Database) {}

  async importJson(raw: string): Promise<ImportResult> {
    const envelope = parseImportEnvelope(raw);
    if (envelope.type === 'workout-plan') {
      return this.importPrograms([envelope.payload], []);
    }
    if (envelope.type === 'workout-programs') {
      return this.importPrograms(
        envelope.payload.programs,
        envelope.payload.exerciseDictionary ?? [],
      );
    }
    if (envelope.type === 'exercise-comments') {
      let importedCommentCount = 0;
      await this.db.transaction(async () => {
        const catalog = new ExerciseCatalogRepository(this.db);
        await this.prepareCommentExerciseCatalog(
          envelope.payload.comments.map(comment => comment.exerciseId),
          envelope.payload.exerciseDictionary,
        );
        const comments = await Promise.all(envelope.payload.comments.map(async comment => ({
          ...comment,
          exerciseId: (await catalog.ensureLegacyBuiltIn(comment.exerciseId))?.id ??
            await catalog.resolveId(comment.exerciseId),
        })));
        importedCommentCount = await new ExerciseCommentRepository(this.db).import(
          comments,
        );
      });
      return {
        importedPlanIds: [],
        importedCommentCount,
      };
    }
    return { importedPlanIds: [] };
  }

  private async prepareCommentExerciseCatalog(
    exerciseIds: string[],
    exerciseDictionary: Exercise[],
  ): Promise<void> {
    const catalog = new ExerciseCatalogRepository(this.db);
    for (const exerciseId of new Set(exerciseIds)) {
      if (await catalog.getById(exerciseId) || await catalog.ensureLegacyBuiltIn(exerciseId)) {
        continue;
      }
      const metadata = exerciseDictionary.find(exercise => exercise.id === exerciseId);
      if (!metadata) {
        throw new AppError(
          `Exercise “${exerciseId}” is missing from the exercise dictionary`,
          'import.exerciseMissingMetadata',
        );
      }
      await catalog.importAsCustom({ ...metadata, isCustom: true });
    }
  }

  private async importPrograms(
    payloads: WorkoutPlanPayload[],
    exerciseDictionary: Exercise[],
  ): Promise<ImportResult> {
    const plans = new PlanRepository(this.db);
    const days = new TrainingDayRepository(this.db);
    const catalog = new ExerciseCatalogRepository(this.db);
    const importedPlanIds: string[] = [];

    await this.db.transaction(async () => {
      const resolvedExerciseIds = await this.prepareExerciseCatalog(payloads, exerciseDictionary);
      for (const payload of payloads) {
        const plan = await plans.create(payload.name);
        importedPlanIds.push(plan.id);
        const sortedDays = [...payload.days].sort((left, right) => left.order - right.order);
        for (const dayPayload of sortedDays) {
          const day = await days.createDay(plan.id, dayPayload.name);
          const sortedExercises = [...dayPayload.exercises].sort((left, right) => left.order - right.order);
          for (const exercise of sortedExercises) {
            const byName = exercise.exerciseId ? null :
              await catalog.findByName(exercise.name) ?? await catalog.ensureLegacyBuiltIn(exercise.name);
            const nameMatch = byName &&
              (!exercise.measurementType || exercise.measurementType === byName.defaultMeasurementType) &&
              (!exercise.weightMode || exercise.weightMode === byName.defaultWeightMode)
              ? byName.id : null;
            await days.addExercise({
              trainingDayId: day.id,
              name: exercise.name,
              exerciseId: exercise.exerciseId
                ? resolvedExerciseIds.get(exercise.exerciseId) ?? await catalog.resolveId(exercise.exerciseId)
                : nameMatch,
              metricType: exercise.metricType ?? 'reps',
              ...(exercise.measurementType
                ? { measurementType: exercise.measurementType }
                : {}),
              weightMode: exercise.weightMode ?? null,
              targetSets: exercise.targetSets,
              targetReps: exercise.targetReps,
              targetWeight: exercise.targetWeight,
              targetDurationSec: exercise.targetDurationSec ?? null,
              note: exercise.note,
            });
          }
        }
      }
    });

    return { importedPlanIds };
  }

  private async prepareExerciseCatalog(
    payloads: WorkoutPlanPayload[],
    exerciseDictionary: Exercise[],
  ): Promise<Map<string, string>> {
    const catalog = new ExerciseCatalogRepository(this.db);
    const resolvedIds = new Map<string, string>();
    const exercises = payloads.flatMap(program =>
      program.days.flatMap(day => day.exercises),
    );

    for (const metadata of exerciseDictionary) {
      const canonicalId = await catalog.resolveId(metadata.id);
      if (canonicalId !== metadata.id) {
        resolvedIds.set(metadata.id, canonicalId);
        continue;
      }
      const legacy = await catalog.ensureLegacyBuiltIn(metadata.id);
      if (legacy) {
        if (!hasCompatibleIdentity(legacy, metadata)) {
          throw new AppError(`Exercise “${metadata.name}” conflicts with the local catalog`, 'import.exerciseConflict');
        }
        resolvedIds.set(metadata.id, legacy.id);
        continue;
      }
      const byId = await catalog.getById(metadata.id);
      if (byId) {
        if (!hasCompatibleIdentity(byId, metadata)) {
          throw new AppError(`Exercise “${metadata.name}” conflicts with the local catalog`, 'import.exerciseConflict');
        }
        continue;
      }
      const byName = await catalog.findByName(metadata.name);
      if (byName) {
        if (!hasCompatibleIdentity(byName, metadata)) {
          throw new AppError(`Exercise “${metadata.name}” conflicts with the local catalog`, 'import.exerciseConflict');
        }
        resolvedIds.set(metadata.id, byName.id);
      } else {
        await catalog.importAsCustom({ ...metadata, isCustom: true });
      }
    }

    for (const plannedExercise of exercises) {
      const originalId = plannedExercise.exerciseId;
      const resolvedId = originalId ? resolvedIds.get(originalId) ?? await catalog.resolveId(originalId) : null;
      if (resolvedId && await catalog.getById(resolvedId)) {
        if (originalId && resolvedId !== originalId) resolvedIds.set(originalId, resolvedId);
        continue;
      }
      const byName = await catalog.findByName(plannedExercise.name) ??
        await catalog.ensureLegacyBuiltIn(originalId ?? plannedExercise.name);
      if (byName && (!plannedExercise.measurementType || plannedExercise.measurementType === byName.defaultMeasurementType) &&
          (!plannedExercise.weightMode || plannedExercise.weightMode === byName.defaultWeightMode)) {
        if (originalId) resolvedIds.set(originalId, byName.id);
        continue;
      }
      if (!originalId) {
        const metadata = exerciseDictionary.find(candidate =>
          candidate.name.trim().toLocaleLowerCase() === plannedExercise.name.trim().toLocaleLowerCase(),
        );
        if (metadata && await catalog.getById(resolvedIds.get(metadata.id) ?? metadata.id)) {
          continue;
        }
      }
      throw new AppError(
        `Exercise “${plannedExercise.name}” is missing from the exercise dictionary`,
        'import.exerciseMissingMetadata',
      );
    }
    return resolvedIds;
  }
}

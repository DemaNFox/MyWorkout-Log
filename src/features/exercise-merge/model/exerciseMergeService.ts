import { ExerciseCatalogRepository } from '@entities/exercise/repository/exerciseCatalogRepository';
import type { Database } from '@shared/db/types';
import { nowIso } from '@shared/lib/date';
import { AppError } from '@shared/lib/errors';

export interface ExerciseMergePreview {
  sourceId: string;
  sourceName: string;
  targetId: string;
  targetName: string;
  plannedCount: number;
  historyCount: number;
  commentCount: number;
}

export class ExerciseMergeService {
  private readonly catalog: ExerciseCatalogRepository;

  constructor(private readonly db: Database) {
    this.catalog = new ExerciseCatalogRepository(db);
  }

  async preview(sourceId: string, targetId: string): Promise<ExerciseMergePreview> {
    if (sourceId === targetId || await this.catalog.resolveId(sourceId) !== sourceId ||
        await this.catalog.resolveId(targetId) !== targetId) {
      throw new AppError('Choose two different, unmerged exercises', 'exerciseMerge.invalidSelection');
    }
    const source = await this.catalog.getById(sourceId);
    const target = await this.catalog.getById(targetId);
    if (!source || !target) {
      throw new AppError('Exercise was not found', 'exerciseMerge.notFound');
    }
    if (source.defaultMeasurementType !== target.defaultMeasurementType ||
        (source.defaultWeightMode ?? null) !== (target.defaultWeightMode ?? null)) {
      throw new AppError('Exercises use different measurement or weight modes', 'exerciseMerge.incompatible');
    }
    const sessions = await this.db.getAll<{ status: string; finished_at: string | null }>(
      'SELECT status, finished_at FROM workout_sessions',
    );
    if (sessions.some(session => session.status === 'planned' && !session.finished_at)) {
      throw new AppError('Finish or cancel the open workout before merging exercises', 'exerciseMerge.openWorkout');
    }
    const planned = await this.db.getAll<{ id: string }>(
      'SELECT id FROM planned_exercises WHERE exercise_id = ?', [sourceId],
    );
    const history = await this.db.getAll<{ id: string }>(
      'SELECT id FROM workout_exercises WHERE exercise_id = ?', [sourceId],
    );
    const comments = await this.db.getAll<{ id: string }>(
      'SELECT id FROM exercise_comment_entries WHERE exercise_id = ?', [sourceId],
    );
    return {
      sourceId, sourceName: source.name, targetId, targetName: target.name,
      plannedCount: planned.length, historyCount: history.length, commentCount: comments.length,
    };
  }

  async merge(sourceId: string, targetId: string): Promise<ExerciseMergePreview> {
    let result: ExerciseMergePreview | null = null;
    await this.db.transaction(async () => {
      const preview = await this.preview(sourceId, targetId);
      await this.db.execute('UPDATE planned_exercises SET exercise_id = ? WHERE exercise_id = ?', [targetId, sourceId]);
      await this.db.execute('UPDATE workout_exercises SET exercise_id = ? WHERE exercise_id = ?', [targetId, sourceId]);
      await this.db.execute('UPDATE exercise_comment_entries SET exercise_id = ? WHERE exercise_id = ?', [targetId, sourceId]);
      await this.db.execute('UPDATE progress_transfer_baselines SET exercise_id = ? WHERE exercise_id = ?', [targetId, sourceId]);
      await this.db.execute('UPDATE exercise_merges SET target_id = ? WHERE target_id = ?', [targetId, sourceId]);
      await this.db.execute(
        'INSERT INTO exercise_merges (source_id, target_id, source_name, created_at) VALUES (?, ?, ?, ?)',
        [sourceId, targetId, preview.sourceName, nowIso()],
      );
      result = preview;
    });
    if (!result) {
      throw new AppError('Exercise merge was not saved', 'exerciseMerge.notSaved');
    }
    return result;
  }
}

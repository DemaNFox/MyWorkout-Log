import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Modal, Pressable, ScrollView, Text, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';

import type { RootStackParamList } from '@app/navigation/types';
import { useDatabase } from '@app/providers/DatabaseProvider';
import { getRestLabel } from '@entities/workout/lib/getRestLabel';
import type { ExerciseHistoryRow } from '@entities/analytics/model/types';
import { AnalyticsRepository } from '@entities/analytics/repository/analyticsRepository';
import type { ExerciseCommentEntry } from '@entities/exercise-comment/model/types';
import { ExerciseCommentRepository } from '@entities/exercise-comment/repository/exerciseCommentRepository';
import type { WorkoutDetails, WorkoutExercise, WorkoutSet } from '@entities/workout/model/types';
import { WorkoutRepository } from '@entities/workout/repository/workoutRepository';
import type { TimerAlertMode } from '@entities/settings/model/types';
import { SettingsRepository } from '@entities/settings/repository/settingsRepository';
import { RestTimer } from '@features/rest-timer/ui/RestTimer';
import { ExerciseNoteField } from '@features/workout-note/ui/ExerciseNoteField';
import { ExerciseCommentHistoryModal } from '@features/workout-note/ui/ExerciseCommentHistoryModal';
import { formatDuration } from '@shared/lib/date';
import {
  cancelScheduledTimerAlert,
  isNativeTimerAlertActive,
  requestTimerAlertPermission,
  scheduleTimerAlert,
  stopTimerSound,
} from '@shared/lib/timerAlert';
import { useTimerAlertDismissal } from '@shared/lib/useTimerAlertDismissal';
import { Button } from '@shared/ui/Button';
import { Card } from '@shared/ui/Card';
import { EmptyState } from '@shared/ui/EmptyState';
import { Screen } from '@shared/ui/Screen';
import { TextField } from '@shared/ui/TextField';
import { useLayoutMetrics } from '@shared/ui/layout';
import { spacing, useThemeColors } from '@shared/ui/theme';
import type { SetEffort } from '@shared/types/domain';
import { ExerciseInfoModal } from '@widgets/exercise-info-modal/ExerciseInfoModal';

type Props = NativeStackScreenProps<RootStackParamList, 'WorkoutSession'>;
const workoutScrollOffsets = new Map<string, number>();

export const WorkoutSessionPage = ({ route, navigation }: Props) => {
  const db = useDatabase();
  const colors = useThemeColors();
  const layout = useLayoutMetrics();
  const scrollRef = useRef<ScrollView | null>(null);
  const exerciseOffsetsRef = useRef(new Map<string, number>());
  const restorePendingRef = useRef(true);
  const timerRevision = useRef(0);
  const exerciseAlarmRef = useRef<string | null>(null);
  const exerciseTimerFinishingRef = useRef(false);
  const exerciseTimerWasBackgroundedRef = useRef(false);
  const exerciseTimerAlertModeRef = useRef<TimerAlertMode>('vibrate');
  const [details, setDetails] = useState<WorkoutDetails | null>(null);
  const [expandedExerciseId, setExpandedExerciseId] = useState<string | null>(null);
  const [exerciseNotes, setExerciseNotes] = useState<Record<string, string>>({});
  const [workoutComment, setWorkoutComment] = useState('');
  const [isFinishing, setIsFinishing] = useState(false);
  const [editingExerciseNoteId, setEditingExerciseNoteId] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, {
    weight: string;
    reps: string;
    durationMinutes: string;
    durationSeconds: string;
    durationInput: string;
    effort: SetEffort;
  }>>({});
  const [setEdit, setSetEdit] = useState<{
    setId: string;
    metricType: WorkoutExercise['metricType'];
    weight: string;
    reps: string;
    durationMinutes: string;
    durationSeconds: string;
    restMinutes: string;
    restSeconds: string;
    canEditRest: boolean;
    effort: SetEffort;
  } | null>(null);
  const [activeRestSetId, setActiveRestSetId] = useState<string | null>(null);
  const [activeRestRemainingSec, setActiveRestRemainingSec] = useState<number | null>(null);
  const [activeRestStartedAt, setActiveRestStartedAt] = useState<string | null>(null);
  const [activeRestTargetSec, setActiveRestTargetSec] = useState<number | null>(null);
  const [restTimerStartKey, setRestTimerStartKey] = useState(0);
  const [activeExerciseSetId, setActiveExerciseSetId] = useState<string | null>(null);
  const [exerciseElapsedSec, setExerciseElapsedSec] = useState(0);
  const [exerciseAlertVisible, setExerciseAlertVisible] = useState(false);
  const [infoExercise, setInfoExercise] = useState<WorkoutExercise | null>(null);
  const [infoHistory, setInfoHistory] = useState<ExerciseHistoryRow[]>([]);
  const [infoLoading, setInfoLoading] = useState(false);
  const [commentHistoryExercise, setCommentHistoryExercise] = useState<WorkoutExercise | null>(null);
  const [commentHistory, setCommentHistory] = useState<ExerciseCommentEntry[]>([]);
  const [commentHistoryLoading, setCommentHistoryLoading] = useState(false);
  const dismissExerciseAlert = useCallback(() => setExerciseAlertVisible(false), []);

  useTimerAlertDismissal(exerciseAlertVisible, dismissExerciseAlert);

  const load = useCallback(async () => {
    const token = timerRevision.current;
    const nextDetails = await new WorkoutRepository(db).getDetails(route.params.workoutId);
    if (token !== timerRevision.current) return;
    const exerciseSet = nextDetails ? findActiveExerciseSet(nextDetails) : null;
    if (exerciseSet?.exerciseStartedAt && exerciseAlarmRef.current !== exerciseSet.exerciseStartedAt) {
      const settings = await new SettingsRepository(db).get();
      if (token !== timerRevision.current) return;
      const target = exerciseSet.targetDurationSec ?? exerciseSet.actualDurationSec ?? 0;
      const delay = Date.parse(exerciseSet.exerciseStartedAt) + target * 1000 - Date.now();
      exerciseTimerAlertModeRef.current = settings.timerAlert;
      exerciseAlarmRef.current = exerciseSet.exerciseStartedAt;
      exerciseTimerWasBackgroundedRef.current = delay <= 0 || AppState.currentState === 'background';
      if (delay > 0) {
        scheduleTimerAlert(delay, settings.timerAlert, settings.timerSoundUri, settings.timerSoundVolume, 'exercise');
        void requestTimerAlertPermission();
      }
    }
    setDetails(nextDetails);
    if (nextDetails) {
      const nextEdits: typeof edits = {};
      nextDetails.exercises.forEach(exercise => {
        exercise.sets.forEach(set => {
          const durationSec = set.actualDurationSec ?? set.targetDurationSec ?? 0;
          nextEdits[set.id] = {
            weight: String(set.actualWeight),
            reps: String(set.actualReps),
            durationMinutes: String(Math.floor(durationSec / 60)),
            durationSeconds: String(durationSec % 60),
            durationInput: formatDurationInput(durationSec),
            effort: set.effort ?? 'moderate',
          };
        });
      });
      setEdits(nextEdits);
      setExerciseNotes(
        Object.fromEntries(nextDetails.exercises.map(exercise => [exercise.id, exercise.noteSnapshot ?? ''])),
      );
      setWorkoutComment(nextDetails.session.comment ?? '');
      const activeRestSet = findActiveRestSet(nextDetails);
      setActiveRestSetId(activeRestSet?.id ?? null);
      setActiveRestStartedAt(activeRestSet?.restStartedAt ?? null);
      setActiveRestTargetSec(activeRestSet?.restTargetSec ?? null);
      const activeExerciseSet = findActiveExerciseSet(nextDetails);
      setActiveExerciseSetId(activeExerciseSet?.id ?? null);
      setExerciseElapsedSec(getExerciseElapsedSec(activeExerciseSet?.exerciseStartedAt ?? null));
    }
  }, [db, route.params.workoutId]);

  useEffect(() => {
    void load();
    return () => { timerRevision.current++; };
  }, [load]);

  useEffect(() => {
    restorePendingRef.current = true;
    exerciseOffsetsRef.current.clear();
  }, [route.params.workoutId]);

  useEffect(() => {
    if (!activeExerciseSetId) {
      return undefined;
    }
    const activeSet = details?.exercises
      .flatMap(exercise => exercise.sets)
      .find(set => set.id === activeExerciseSetId);
    if (!activeSet?.exerciseStartedAt) {
      return undefined;
    }
    const targetDurationSec = activeSet.targetDurationSec ?? activeSet.actualDurationSec ?? 0;
    const updateElapsed = async () => {
      const elapsedSec = getExerciseElapsedSec(activeSet.exerciseStartedAt);
      setExerciseElapsedSec(Math.min(elapsedSec, targetDurationSec));
      if (
        targetDurationSec <= 0 ||
        elapsedSec < targetDurationSec ||
        exerciseTimerFinishingRef.current
      ) {
        return;
      }
      const revision = timerRevision.current;
      exerciseTimerFinishingRef.current = true;
      try {
        await new WorkoutRepository(db).stopExerciseTimer(activeSet.id, targetDurationSec);
        const shouldShowAlert =
          exerciseTimerAlertModeRef.current !== 'silent' &&
          (!exerciseTimerWasBackgroundedRef.current || (await isNativeTimerAlertActive()));
        if (revision !== timerRevision.current) return;
        setExerciseAlertVisible(shouldShowAlert);
        setActiveExerciseSetId(null);
        setExerciseElapsedSec(targetDurationSec);
        await load();
      } finally {
        exerciseTimerFinishingRef.current = false;
      }
    };
    void updateElapsed();
    const intervalId = setInterval(() => void updateElapsed(), 1000);
    return () => clearInterval(intervalId);
  }, [activeExerciseSetId, db, details, load]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active' && activeExerciseSetId) {
        exerciseTimerWasBackgroundedRef.current = true;
      }
    });
    return () => subscription.remove();
  }, [activeExerciseSetId]);

  const completeSet = async (setId: string) => {
    const edit = edits[setId];
    const exercise = details?.exercises.find(candidate => candidate.sets.some(set => set.id === setId));
    if (!edit || !exercise) {
      return;
    }
    try {
      const enteredDurationSec = parseDurationInput(edit.durationInput);
      const completedDurationSec =
        exercise.metricType === 'duration' && activeExerciseSetId === setId
          ? exerciseElapsedSec
          : enteredDurationSec;
      if (exercise.metricType === 'duration' && (completedDurationSec === null || completedDurationSec <= 0)) {
        Alert.alert('Cannot complete set', 'Duration must be greater than zero.');
        return;
      }
      const repository = new WorkoutRepository(db);
      const token = ++timerRevision.current;
      if (activeExerciseSetId) {
        cancelScheduledTimerAlert();
        await repository.stopExerciseTimer(activeExerciseSetId, exerciseElapsedSec);
      }
      if (activeRestSetId && activeRestSetId !== setId) {
        await repository.finishRest(activeRestSetId);
      }
      await repository.completeSet(
        setId,
        exercise.metricType === 'reps' ? Number(edit.weight) : 0,
        exercise.metricType === 'reps' ? Number(edit.reps) : 0,
        exercise.metricType === 'duration' ? completedDurationSec : null,
        edit.effort,
      );
      setActiveExerciseSetId(null);
      setExerciseElapsedSec(0);
      // Refresh before dispatching auto-start so a pending read cannot clear the new rest id.
      await load();
      if (token !== timerRevision.current) return;
      setActiveRestSetId(setId);
      setActiveRestRemainingSec(null);
      setActiveRestStartedAt(null);
      setActiveRestTargetSec(null);
      setRestTimerStartKey(current => current + 1);
      setExpandedExerciseId(null);
    } catch (error) {
      Alert.alert('Cannot complete set', error instanceof Error ? error.message : 'Unknown error');
    }
  };

  const openSetEdit = (exercise: WorkoutExercise, set: WorkoutSet, canEditRest: boolean) => {
    const restSec = getEditableRestSec(set, activeRestTargetSec);
    const durationSec = set.actualDurationSec ?? set.targetDurationSec ?? 0;
    setSetEdit({
      setId: set.id,
      metricType: exercise.metricType,
      weight: String(set.actualWeight),
      reps: String(set.actualReps),
      durationMinutes: String(Math.floor(durationSec / 60)),
      durationSeconds: String(durationSec % 60),
      restMinutes: String(Math.floor(restSec / 60)),
      restSeconds: String(restSec % 60),
      canEditRest,
      effort: set.effort ?? 'moderate',
    });
  };

  const saveSetEdit = async () => {
    const edit = setEdit;
    if (!edit) {
      return;
    }
    const weight = Number(edit.weight);
    const reps = Number(edit.reps);
    const durationSec = getSecondsFromParts(edit.durationMinutes, edit.durationSeconds);
    const restSec = getSecondsFromParts(edit.restMinutes, edit.restSeconds);
    if (edit.metricType === 'reps' && (!Number.isFinite(weight) || weight < 0 || !Number.isFinite(reps) || reps < 0)) {
      Alert.alert('Cannot update set', 'Weight and reps must be non-negative numbers.');
      return;
    }
    if (edit.metricType === 'duration' && (durationSec === null || durationSec <= 0)) {
      Alert.alert('Cannot update set', 'Duration must be greater than zero.');
      return;
    }
    if (edit.canEditRest && restSec === null) {
      Alert.alert('Cannot update rest', 'Rest time must use non-negative minutes and 0-59 seconds.');
      return;
    }
    try {
      const repository = new WorkoutRepository(db);
      const currentSet = details?.exercises.flatMap(exercise => exercise.sets).find(set => set.id === edit.setId);
      await repository.updateCompletedSetResult(
        edit.setId,
        edit.metricType === 'reps' ? weight : 0,
        edit.metricType === 'reps' ? reps : 0,
        edit.metricType === 'duration' ? durationSec : null,
        edit.effort,
      );
      if (edit.canEditRest && restSec !== null) {
        if (activeRestSetId === edit.setId && currentSet?.restStartedAt && !currentSet.restFinishedAt) {
          await repository.updateRestTarget(edit.setId, restSec);
          setActiveRestTargetSec(restSec);
        } else {
          await repository.updateRestDuration(edit.setId, restSec);
        }
      }
      setSetEdit(null);
      await load();
    } catch (error) {
      Alert.alert('Cannot update set', error instanceof Error ? error.message : 'Unknown error');
    }
  };

  const finish = async () => {
    if (isFinishing) {
      return;
    }
    timerRevision.current++;
    setIsFinishing(true);
    try {
      stopTimerSound();
      const repository = new WorkoutRepository(db);
      if (activeRestSetId) {
        await repository.finishRest(activeRestSetId, getElapsedRestSec(activeRestStartedAt, activeRestTargetSec, activeRestRemainingSec));
      }
      await repository.finishSession(route.params.workoutId, 'completed', workoutComment);
      const finishedSession = await repository.getSession(route.params.workoutId);
      if (finishedSession?.status !== 'completed' || !finishedSession.finishedAt) {
        Alert.alert('Cannot finish workout', 'Workout was not saved as completed. Please try again.');
        return;
      }
      setActiveRestSetId(null);
      setActiveRestRemainingSec(null);
      setActiveRestStartedAt(null);
      setActiveRestTargetSec(null);
      navigation.navigate('MainTabs');
    } catch (error) {
      Alert.alert('Cannot finish workout', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setIsFinishing(false);
    }
  };

  const confirmCancelWorkout = () => {
    Alert.alert(
      'Cancel workout',
      'Cancel this workout? Its sets and notes from this session will be deleted.',
      [
        { text: 'Keep workout', style: 'cancel' },
        {
          text: 'Cancel workout',
          style: 'destructive',
          onPress: () => {
            timerRevision.current++;
            stopTimerSound();
            void new WorkoutRepository(db)
              .deleteSession(route.params.workoutId)
              .then(() => navigation.navigate('MainTabs'))
              .catch(error => {
                Alert.alert('Cannot cancel workout', error instanceof Error ? error.message : 'Unknown error');
              });
          },
        },
      ],
    );
  };

  const saveExerciseNote = async (exerciseId: string) => {
    try {
      const exercise = details?.exercises.find(candidate => candidate.id === exerciseId);
      const text = exerciseNotes[exerciseId] ?? '';
      if (exercise?.exerciseId) {
        await new ExerciseCommentRepository(db).save(exercise.exerciseId, text);
      }
      await new WorkoutRepository(db).updateExerciseNote(exerciseId, text);
      setEditingExerciseNoteId(null);
      await load();
    } catch (error) {
      Alert.alert('Cannot save comment', error instanceof Error ? error.message : 'Unknown error');
    }
  };

  const openExerciseInfo = async (exercise: WorkoutExercise) => {
    setInfoExercise(exercise);
    setInfoHistory([]);
    setInfoLoading(true);
    try {
      const rows = await new AnalyticsRepository(db).getExerciseHistoryAcrossPlans({
        exerciseId: exercise.exerciseId,
        name: exercise.nameSnapshot,
        metricType: exercise.metricType,
        measurementType: exercise.measurementType,
        weightMode: exercise.weightMode,
      });
      setInfoHistory(rows);
    } finally {
      setInfoLoading(false);
    }
  };

  const openCommentHistory = async (exercise: WorkoutExercise) => {
    if (!exercise.exerciseId) {
      return;
    }
    setCommentHistoryExercise(exercise);
    setCommentHistory([]);
    setCommentHistoryLoading(true);
    try {
      setCommentHistory(await new ExerciseCommentRepository(db).list(exercise.exerciseId));
    } finally {
      setCommentHistoryLoading(false);
    }
  };

  const toggleExerciseTimer = async (set: WorkoutSet) => {
    const repository = new WorkoutRepository(db);
    try {
      const token = ++timerRevision.current;
      if (activeExerciseSetId === set.id) {
        cancelScheduledTimerAlert();
        await repository.stopExerciseTimer(set.id, exerciseElapsedSec);
        setActiveExerciseSetId(null);
        setExerciseElapsedSec(0);
        exerciseTimerWasBackgroundedRef.current = false;
        await load();
        return;
      }
      const durationSec = parseDurationInput(edits[set.id]?.durationInput ?? '');
      if (durationSec === null || durationSec <= 0) {
        Alert.alert('Cannot start timer', 'Enter a duration greater than zero in mm:ss format.');
        return;
      }
      if (activeExerciseSetId) {
        cancelScheduledTimerAlert();
        await repository.stopExerciseTimer(activeExerciseSetId, exerciseElapsedSec);
      }
      if (activeRestSetId) {
        await repository.finishRest(activeRestSetId);
        setActiveRestSetId(null);
        setActiveRestStartedAt(null);
        setActiveRestTargetSec(null);
        setActiveRestRemainingSec(null);
      }
      await repository.updatePendingSetValues(set.id, {
        actualWeight: 0,
        actualReps: 0,
        actualDurationSec: durationSec,
        targetDurationSec: durationSec,
      });
      const settings = await new SettingsRepository(db).get();
      if (token !== timerRevision.current) return;
      await repository.startExerciseTimer(set.id);
      exerciseTimerAlertModeRef.current = settings.timerAlert;
      const startedSet = await repository.getSet(set.id);
      if (token !== timerRevision.current || !startedSet?.exerciseStartedAt) return;
      exerciseAlarmRef.current = startedSet.exerciseStartedAt;
      const delay = Date.parse(startedSet.exerciseStartedAt) + durationSec * 1000 - Date.now();
      scheduleTimerAlert(Math.max(1, delay), settings.timerAlert, settings.timerSoundUri, settings.timerSoundVolume, 'exercise');
      void requestTimerAlertPermission();
      exerciseTimerWasBackgroundedRef.current = AppState.currentState === 'background';
      setExerciseAlertVisible(false);
      setActiveExerciseSetId(set.id);
      setExerciseElapsedSec(0);
      await load();
    } catch (error) {
      Alert.alert('Cannot start timer', error instanceof Error ? error.message : 'Unknown error');
    }
  };

  const finishActiveRest = async (durationSec: number) => {
    if (!activeRestSetId) {
      return;
    }
    await new WorkoutRepository(db).finishRest(activeRestSetId, durationSec);
    setActiveRestSetId(null);
    setActiveRestRemainingSec(null);
    setActiveRestStartedAt(null);
    setActiveRestTargetSec(null);
    await load();
  };

  const resetActiveRest = async () => {
    if (!activeRestSetId) {
      return;
    }
    await new WorkoutRepository(db).resetRest(activeRestSetId);
    setActiveRestSetId(null);
    setActiveRestRemainingSec(null);
    setActiveRestStartedAt(null);
    setActiveRestTargetSec(null);
    await load();
  };

  const startActiveRest = async (targetSec: number) => {
    if (!activeRestSetId) {
      return;
    }
    await new WorkoutRepository(db).startRest(activeRestSetId, targetSec);
    await load();
  };

  const updateActiveRestTarget = async (targetSec: number) => {
    if (!activeRestSetId) {
      return;
    }
    setActiveRestTargetSec(targetSec);
    await new WorkoutRepository(db).updateRestTarget(activeRestSetId, targetSec);
  };

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    workoutScrollOffsets.set(route.params.workoutId, event.nativeEvent.contentOffset.y);
  };

  const handleExerciseLayout = (exerciseId: string, event: LayoutChangeEvent) => {
    exerciseOffsetsRef.current.set(exerciseId, event.nativeEvent.layout.y);
    restoreWorkoutPosition();
  };

  const restoreWorkoutPosition = () => {
    if (!details || !restorePendingRef.current) {
      return;
    }
    const savedOffset = workoutScrollOffsets.get(route.params.workoutId);
    const currentExercise = details.exercises.find(exercise => exercise.sets.some(set => !set.completed));
    const currentExerciseOffset = currentExercise ? exerciseOffsetsRef.current.get(currentExercise.id) : undefined;
    const targetOffset = currentExerciseOffset ?? savedOffset;
    if (targetOffset === undefined) {
      return;
    }
    restorePendingRef.current = false;
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, targetOffset - spacing.md), animated: false });
    });
  };

  if (!details) {
    return <Screen title="Тренировка"><EmptyState text="Тренировка не найдена." /></Screen>;
  }

  const currentExercise = details.exercises.find(exercise => exercise.sets.some(set => !set.completed));
  const currentExerciseId = currentExercise?.id ?? details.exercises[0]?.id;
  const completedExerciseCount = details.exercises.filter(exercise => exercise.sets.every(set => set.completed)).length;
  const progress = details.exercises.length > 0 ? completedExerciseCount / details.exercises.length : 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{ padding: layout.screenPadding, paddingBottom: 144 }}
        onContentSizeChange={restoreWorkoutPosition}
        onScroll={handleScroll}
        ref={scrollRef}
        scrollEventThrottle={250}>
        <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginBottom: spacing.xs }}>ТРЕНИРОВКА</Text>
        <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800', marginBottom: spacing.lg }}>
          {details.session.trainingDayNameSnapshot ?? 'Workout'}
        </Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm }}>
          <Text style={{ color: colors.muted }}>Упражнение {Math.min(completedExerciseCount + 1, details.exercises.length)} из {details.exercises.length}</Text>
          <Text style={{ color: colors.muted }}>{Math.round(progress * 100)}%</Text>
        </View>
        <View style={{ height: 6, borderRadius: 6, backgroundColor: colors.border, marginBottom: spacing.lg }}><View style={{ width: `${Math.round(progress * 100)}%`, height: 6, borderRadius: 6, backgroundColor: colors.primary }} /></View>
        <View style={{ gap: spacing.lg }}>
          {details.exercises.map(exercise => (exercise.id !== (expandedExerciseId ?? currentExerciseId) ? (
            <Pressable key={exercise.id} accessibilityRole="button" accessibilityLabel={`Открыть ${exercise.nameSnapshot}`} onPress={() => setExpandedExerciseId(exercise.id)}>
              <Card><View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View><Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>{exercise.nameSnapshot}</Text><Text style={{ color: colors.muted, fontSize: 12 }}>{exercise.sets.filter(set => set.completed).length} из {exercise.sets.length} подходов</Text></View>
                <MaterialIcons name={exercise.sets.every(set => set.completed) ? 'check-circle' : 'chevron-right'} color={colors.primary} size={22} />
              </View></Card>
            </Pressable>
          ) : (
            <View key={exercise.id} onLayout={event => handleExerciseLayout(exercise.id, event)}>
            <Card>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <Text style={{ color: colors.text, flex: 1, fontSize: 20, fontWeight: '800' }}>
                  {exercise.nameSnapshot}
                </Text>
                <Pressable
                  accessibilityLabel={`Information about ${exercise.nameSnapshot}`}
                  accessibilityRole="button"
                  onPress={() => void openExerciseInfo(exercise)}
                  style={({ pressed }) => ({
                    alignItems: 'center',
                    borderColor: colors.secondaryBorder,
                    borderRadius: 20,
                    borderWidth: 1,
                    height: 40,
                    justifyContent: 'center',
                    opacity: pressed ? 0.8 : 1,
                    width: 40,
                  })}>
                  <MaterialIcons color={colors.secondaryText} name="info-outline" size={22} />
                </Pressable>
              </View>
              {exercise.sets.map(set => {
                const restLabel = getRestLabel(details, set.id);
                const firstPendingSet = exercise.sets.find(candidate => !candidate.completed);
                const canCompleteInOrder = set.completed || firstPendingSet?.id === set.id;
                const setEditable = !set.completed && canCompleteInOrder && activeExerciseSetId !== set.id;

                if (set.completed) {
                  return <CompletedSetSummary key={set.id} activeRemainingSec={activeRestSetId === set.id ? activeRestRemainingSec : null} exercise={exercise} onEdit={() => openSetEdit(exercise, set, restLabel !== null)} restLabel={restLabel} set={set} />;
                }
                if (!canCompleteInOrder) {
                  return <View key={set.id} style={{ borderTopColor: colors.border, borderTopWidth: 1, paddingVertical: spacing.sm }}><Text style={{ color: colors.muted }}>Подход {set.setIndex} · далее</Text></View>;
                }

                return (
                <View key={set.id} style={{ gap: 10, backgroundColor: colors.secondarySurface, borderRadius: 14, padding: spacing.md }}>
                  <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12, letterSpacing: 1 }}>СЕЙЧАС · ПОДХОД {set.setIndex} / {exercise.sets.length}</Text>
                  {exercise.metricType === 'reps' ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <TextField
                        editable={setEditable}
                        keyboardType="numeric"
                        label="Вес, кг"
                        onChangeText={value =>
                          setEdits(current => ({
                            ...current,
                            [set.id]: {
                              ...(current[set.id] ?? emptySetEdit()),
                              weight: value,
                            },
                          }))
                        }
                        value={edits[set.id]?.weight ?? ''}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <TextField
                        editable={setEditable}
                        keyboardType="numeric"
                        label="Повторения"
                        onChangeText={value =>
                          setEdits(current => ({
                            ...current,
                            [set.id]: {
                              ...(current[set.id] ?? emptySetEdit()),
                              reps: value,
                            },
                          }))
                        }
                        value={edits[set.id]?.reps ?? ''}
                      />
                    </View>
                  </View>
                  ) : (
                    <TextField
                      editable={setEditable}
                      label="Время (мм:сс)"
                      onChangeText={value =>
                        setEdits(current => ({
                          ...current,
                          [set.id]: {
                            ...(current[set.id] ?? emptySetEdit()),
                            durationInput: sanitizeDurationInput(value),
                          },
                        }))
                      }
                      value={edits[set.id]?.durationInput ?? ''}
                    />
                  )}
                  <EffortPicker
                    value={edits[set.id]?.effort ?? 'moderate'}
                    onChange={effort =>
                      setEdits(current => ({
                        ...current,
                        [set.id]: { ...(current[set.id] ?? emptySetEdit()), effort },
                      }))
                    }
                  />
                  {exercise.metricType === 'duration' ? (
                      <>
                        <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>
                          Таймер упражнения: {formatDuration(
                            activeExerciseSetId === set.id
                              ? Math.max(
                                  0,
                                  (set.targetDurationSec ?? set.actualDurationSec ?? 0) - exerciseElapsedSec,
                                )
                              : set.actualDurationSec,
                          )}
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <View style={{ flex: 1 }}>
                            <Button onPress={() => completeSet(set.id)}>Завершить подход</Button>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Button
                              onPress={() => void toggleExerciseTimer(set)}
                              variant={activeExerciseSetId === set.id ? 'secondary' : 'primary'}>
                              {activeExerciseSetId === set.id ? 'Стоп' : 'Запустить таймер'}
                            </Button>
                          </View>
                        </View>
                      </>
                  ) : (
                    <Button onPress={() => completeSet(set.id)}>Завершить подход</Button>
                  )}
                </View>
                );
              })}
              <ExerciseNoteField
                dirty={isExerciseNoteDirty(exercise, exerciseNotes)}
                editing={editingExerciseNoteId === exercise.id}
                onChangeText={value =>
                  setExerciseNotes(current => ({ ...current, [exercise.id]: value }))
                }
                onEdit={() => setEditingExerciseNoteId(exercise.id)}
                historyDisabled={!exercise.exerciseId}
                onHistory={() => void openCommentHistory(exercise)}
                onSave={() => {
                  if (isExerciseNoteDirty(exercise, exerciseNotes)) {
                    void saveExerciseNote(exercise.id);
                  } else {
                    setEditingExerciseNoteId(null);
                  }
                }}
                value={exerciseNotes[exercise.id] ?? ''}
              />
            </Card>
            </View>
          )))}
          <Card>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Комментарий к тренировке</Text>
            <TextField
              label="Комментарий"
              onChangeText={setWorkoutComment}
              value={workoutComment}
            />
          </Card>
          <Button disabled={isFinishing} onPress={finish}>{isFinishing ? 'Завершение…' : 'Завершить тренировку'}</Button>
          <Button onPress={confirmCancelWorkout} variant="danger">Отменить тренировку</Button>
        </View>
      </ScrollView>
      <ExerciseInfoModal
        exerciseName={infoExercise?.nameSnapshot ?? ''}
        loading={infoLoading}
        onClose={() => setInfoExercise(null)}
        rows={infoHistory}
        visible={infoExercise !== null}
      />
      <ExerciseCommentHistoryModal
        entries={commentHistory}
        exerciseName={commentHistoryExercise?.nameSnapshot ?? ''}
        loading={commentHistoryLoading}
        onClose={() => setCommentHistoryExercise(null)}
        visible={commentHistoryExercise !== null}
      />
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          padding: spacing.md,
          backgroundColor: colors.background,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}>
        <RestTimer
          disabled={Boolean(activeExerciseSetId) || isFinishing}
          autoStartKey={restTimerStartKey}
          onComplete={durationSec => void finishActiveRest(durationSec)}
          onReset={() => void resetActiveRest()}
          onStarted={durationSec => void startActiveRest(durationSec)}
          onStop={durationSec => void finishActiveRest(durationSec)}
          onTargetChanged={durationSec => void updateActiveRestTarget(durationSec)}
          onTick={setActiveRestRemainingSec}
          resumeStartedAt={activeRestStartedAt}
          resumeTargetSec={activeRestTargetSec}
        />
      </View>
      <Modal animationType="fade" transparent visible={setEdit !== null}>
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            padding: 20,
            backgroundColor: 'rgba(0, 0, 0, 0.42)',
          }}>
          <View
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: 8,
              borderWidth: 1,
              gap: 12,
              padding: 16,
            }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Edit set</Text>
            {setEdit?.metricType === 'reps' ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <TextField
                  keyboardType="numeric"
                  label="Weight"
                  onChangeText={value => setSetEdit(current => (current ? { ...current, weight: value } : current))}
                  value={setEdit?.weight ?? ''}
                />
              </View>
              <View style={{ flex: 1 }}>
                <TextField
                  keyboardType="numeric"
                  label="Reps"
                  onChangeText={value => setSetEdit(current => (current ? { ...current, reps: value } : current))}
                  value={setEdit?.reps ?? ''}
                />
              </View>
            </View>
            ) : (
              <TextField
                label="Time (mm:ss)"
                onChangeText={value =>
                  setSetEdit(current => {
                    if (!current) {
                      return current;
                    }
                    const parts = parseDurationParts(value);
                    return { ...current, ...parts };
                  })
                }
                value={formatDurationParts(
                  setEdit?.durationMinutes ?? '0',
                  setEdit?.durationSeconds ?? '0',
                )}
              />
            )}
            <EffortPicker
              value={setEdit?.effort ?? 'moderate'}
              onChange={effort =>
                setSetEdit(current => (current ? { ...current, effort } : current))
              }
            />
            {setEdit?.canEditRest ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <TextField
                    keyboardType="numeric"
                    label="Rest min"
                    onChangeText={value =>
                      setSetEdit(current => (current ? { ...current, restMinutes: value } : current))
                    }
                    value={setEdit.restMinutes}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <TextField
                    keyboardType="numeric"
                    label="Rest sec"
                    onChangeText={value =>
                      setSetEdit(current => (current ? { ...current, restSeconds: value } : current))
                    }
                    value={setEdit.restSeconds}
                  />
                </View>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button onPress={() => setSetEdit(null)} variant="secondary">
                  Cancel
                </Button>
              </View>
              <View style={{ flex: 1 }}>
                <Button onPress={() => void saveSetEdit()}>Save</Button>
              </View>
            </View>
          </View>
        </View>
      </Modal>
      <Modal animationType="fade" transparent visible={exerciseAlertVisible}>
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            padding: 20,
            backgroundColor: 'rgba(0, 0, 0, 0.42)',
          }}>
          <View
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: 8,
              borderWidth: 1,
              gap: 12,
              padding: 16,
            }}>
            <Text style={{ color: colors.text, fontSize: 20, fontWeight: '900' }}>
              Время упражнения истекло
            </Text>
            <Button
              onPress={() => {
                stopTimerSound();
                setExerciseAlertVisible(false);
              }}>
              Остановить сигнал
            </Button>
          </View>
        </View>
      </Modal>
    </View>
  );
};

interface CompletedSetSummaryProps {
  activeRemainingSec: number | null;
  exercise: WorkoutExercise;
  onEdit: () => void;
  restLabel: string | null;
  set: WorkoutSet;
}

const CompletedSetSummary = ({ activeRemainingSec, exercise, onEdit, restLabel, set }: CompletedSetSummaryProps) => {
  const colors = useThemeColors();
  const running = Boolean(set.restStartedAt && !set.restFinishedAt);
  const displaySec = running ? activeRemainingSec : set.restDurationSec;
  const restText = restLabel
    ? `${restLabel}: ${displaySec !== null ? formatDuration(displaySec) : 'не записан'}`
    : 'Без отдыха';
  const statusText = running ? 'Идёт' : displaySec !== null ? 'Записан' : 'Завершён';

  return (
    <View
      style={{
        minHeight: 40,
        alignItems: 'center',
        borderColor: colors.border,
        borderRadius: 8,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 8,
        paddingHorizontal: 10,
        paddingVertical: 4,
      }}>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <Text style={{ color: colors.success, fontSize: 13, fontWeight: '900' }}>Готово</Text>
          <Text style={{ color: colors.text, fontSize: 15, fontWeight: '900' }}>
            {exercise.metricType === 'duration'
              ? formatDuration(set.actualDurationSec)
              : `${set.actualWeight} кг × ${set.actualReps}`}
          </Text>
        </View>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <Text style={{ color: running ? colors.primary : colors.muted, fontSize: 12, fontWeight: '800' }}>
            {restText}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>{statusText}</Text>
          {set.effort ? (
            <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>
              Усилие: {set.effort}
            </Text>
          ) : null}
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={onEdit}
        style={({ pressed }) => ({
          minHeight: 34,
          minWidth: 34,
          alignItems: 'center',
          justifyContent: 'center',
          borderColor: colors.secondaryBorder,
          borderRadius: 8,
          borderWidth: 1,
          opacity: pressed ? 0.82 : 1,
        })}>
        <MaterialIcons color={colors.secondaryText} name="edit" size={18} />
      </Pressable>
    </View>
  );
};

const effortOptions: Array<{ label: string; value: SetEffort }> = [
  { label: 'Легко', value: 'easy' },
  { label: 'Нормально', value: 'moderate' },
  { label: 'Тяжело', value: 'hard' },
  { label: 'До отказа', value: 'failure' },
];

const EffortPicker = ({
  value,
  onChange,
}: {
  value: SetEffort;
  onChange: (effort: SetEffort) => void;
}) => {
  const colors = useThemeColors();
  const [expanded, setExpanded] = useState(false);
  const selectedLabel = effortOptions.find(option => option.value === value)?.label ?? 'Нормально';

  return (
    <View style={{ gap: 4 }}>
      <Pressable
        accessibilityLabel={`Effort: ${selectedLabel}`}
        accessibilityRole="button"
        onPress={() => setExpanded(current => !current)}
        style={({ pressed }) => ({
          alignItems: 'center',
          backgroundColor: colors.secondarySurface,
          borderColor: colors.secondaryBorder,
          borderRadius: 8,
          borderWidth: 1,
          flexDirection: 'row',
          justifyContent: 'space-between',
          minHeight: 42,
          opacity: pressed ? 0.8 : 1,
          paddingHorizontal: 12,
        })}>
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
          Effort: {selectedLabel}
        </Text>
        <MaterialIcons
          color={colors.muted}
          name={expanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
          size={22}
        />
      </Pressable>
      {expanded ? (
        <View
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: 8,
            borderWidth: 1,
            overflow: 'hidden',
          }}>
          {effortOptions.map(option => (
            <Pressable
              accessibilityRole="button"
              key={option.value}
              onPress={() => {
                onChange(option.value);
                setExpanded(false);
              }}
              style={({ pressed }) => ({
                backgroundColor:
                  option.value === value ? colors.secondarySurface : colors.surface,
                minHeight: 40,
                justifyContent: 'center',
                opacity: pressed ? 0.75 : 1,
                paddingHorizontal: 12,
              })}>
              <Text
                style={{
                  color: option.value === value ? colors.primary : colors.text,
                  fontSize: 15,
                  fontWeight: option.value === value ? '800' : '600',
                }}>
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
};

const isExerciseNoteDirty = (
  exercise: WorkoutExercise,
  exerciseNotes: Record<string, string>,
): boolean => (exerciseNotes[exercise.id] ?? '').trim() !== (exercise.noteSnapshot ?? '').trim();

const getEditableRestSec = (set: WorkoutSet, activeRestTargetSec: number | null): number => {
  if (set.restStartedAt && !set.restFinishedAt) {
    return activeRestTargetSec ?? set.restTargetSec ?? set.restDurationSec ?? 0;
  }
  return set.restDurationSec ?? set.restTargetSec ?? 0;
};

const getSecondsFromParts = (minutes: string, seconds: string): number | null => {
  const parsedMinutes = minutes.trim() === '' ? 0 : Number(minutes);
  const parsedSeconds = seconds.trim() === '' ? 0 : Number(seconds);
  if (
    !Number.isFinite(parsedMinutes) ||
    !Number.isFinite(parsedSeconds) ||
    parsedMinutes < 0 ||
    parsedSeconds < 0 ||
    parsedSeconds >= 60
  ) {
    return null;
  }
  return Math.round(parsedMinutes) * 60 + Math.round(parsedSeconds);
};

const emptySetEdit = () => ({
  weight: '0',
  reps: '0',
  durationMinutes: '0',
  durationSeconds: '0',
  durationInput: '',
  effort: 'moderate' as SetEffort,
});

const parseDurationParts = (value: string): { durationMinutes: string; durationSeconds: string } => {
  const sanitized = value.replace(/[^\d:]/g, '');
  const [minutes = '0', seconds = '0'] = sanitized.split(':', 2);
  return {
    durationMinutes: minutes,
    durationSeconds: seconds.slice(0, 2),
  };
};

const formatDurationParts = (minutes: string, seconds: string): string =>
  `${minutes || '0'}:${(seconds || '0').padStart(2, '0')}`;

const sanitizeDurationInput = (value: string): string =>
  value.replace(/[^\d:]/g, '').replace(/(:.*):/g, '$1');

const parseDurationInput = (value: string): number | null => {
  const sanitized = sanitizeDurationInput(value).trim();
  if (!sanitized) {
    return null;
  }
  const parts = sanitized.split(':');
  if (parts.length > 2) {
    return null;
  }
  const minutes = parts.length === 2 ? Number(parts[0] || 0) : 0;
  const seconds = Number(parts.length === 2 ? parts[1] || 0 : parts[0]);
  if (!Number.isInteger(minutes) || !Number.isInteger(seconds) || minutes < 0 || seconds < 0 || seconds >= 60) {
    return null;
  }
  return minutes * 60 + seconds;
};

const formatDurationInput = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

const findActiveRestSet = (details: WorkoutDetails): WorkoutSet | null => {
  for (const exercise of details.exercises) {
    const set = exercise.sets.find(candidate => candidate.restStartedAt && !candidate.restFinishedAt);
    if (set) {
      return set;
    }
  }
  return null;
};

const findActiveExerciseSet = (details: WorkoutDetails): WorkoutSet | null => {
  for (const exercise of details.exercises) {
    const set = exercise.sets.find(candidate => candidate.exerciseStartedAt && !candidate.completed);
    if (set) {
      return set;
    }
  }
  return null;
};

const getExerciseElapsedSec = (startedAt: string | null): number => {
  if (!startedAt) {
    return 0;
  }
  return Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
};

const getElapsedRestSec = (startedAt: string | null, targetSec: number | null, remainingSec: number | null): number | undefined => {
  if (startedAt) {
    return Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  }
  if (targetSec !== null && remainingSec !== null) {
    return Math.max(0, targetSec - remainingSec);
  }
  return undefined;
};

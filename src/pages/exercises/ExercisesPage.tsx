import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { useDatabase } from '@app/providers/DatabaseProvider';
import type { EquipmentType, Exercise, MovementType, MuscleGroup } from '@entities/exercise/model/types';
import {
  ExerciseCatalogRepository,
  type CustomExerciseInput,
} from '@entities/exercise/repository/exerciseCatalogRepository';
import { ExerciseMergeService, type ExerciseMergePreview } from '@features/exercise-merge/model/exerciseMergeService';
import type { MeasurementType, WeightMode } from '@shared/types/domain';
import { Button } from '@shared/ui/Button';
import { Card } from '@shared/ui/Card';
import { Screen } from '@shared/ui/Screen';
import { TextField } from '@shared/ui/TextField';
import { useThemeColors } from '@shared/ui/theme';

const equipmentOptions: EquipmentType[] = [
  'bodyweight',
  'dumbbell',
  'barbell',
  'kettlebell',
  'machine',
  'cable',
  'band',
  'other',
];
const measurementOptions: MeasurementType[] = [
  'weight_reps',
  'bodyweight_reps',
  'duration',
  'assisted_reps',
];
const muscleOptions: MuscleGroup[] = [
  'chest',
  'back',
  'lats',
  'traps',
  'shoulders',
  'front_delts',
  'side_delts',
  'rear_delts',
  'biceps',
  'triceps',
  'forearms',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
  'abs',
  'lower_back',
];
const movementOptions: MovementType[] = [
  'horizontal_press',
  'incline_press',
  'vertical_press',
  'row',
  'vertical_pull',
  'squat',
  'hinge',
  'lunge',
  'isolation',
  'core',
  'calves',
  'forearms',
  'carry',
];

const emptyForm = (): CustomExerciseInput => ({
  name: '',
  equipmentType: 'dumbbell',
  primaryMuscle: 'chest',
  movementType: 'isolation',
  defaultMeasurementType: 'weight_reps',
  defaultWeightMode: 'per_dumbbell',
});

export const ExercisesPage = () => {
  const db = useDatabase();
  const colors = useThemeColors();
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<CustomExerciseInput>(emptyForm());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [mergeMode, setMergeMode] = useState(false);
  const [mergeSource, setMergeSource] = useState<Exercise | null>(null);
  const [mergePreview, setMergePreview] = useState<ExerciseMergePreview | null>(null);

  const load = useCallback(async () => {
    setExercises(await new ExerciseCatalogRepository(db).list());
  }, [db]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    try {
      const repository = new ExerciseCatalogRepository(db);
      if (editingId) {
        await repository.update(editingId, form);
      } else {
        await repository.create(form);
      }
      setEditingId(null);
      setShowForm(false);
      setForm(emptyForm());
      await load();
    } catch (error) {
      Alert.alert('Не удалось сохранить упражнение', error instanceof Error ? error.message : 'Неизвестная ошибка');
    }
  };

  const edit = (exercise: Exercise) => {
    setShowForm(true);
    setEditingId(exercise.id);
    setForm({
      name: exercise.name,
      equipmentType: exercise.equipmentType,
      primaryMuscle: exercise.primaryMuscles[0] ?? 'core',
      movementType: exercise.movementType,
      defaultMeasurementType: exercise.defaultMeasurementType,
      defaultWeightMode: exercise.defaultWeightMode ?? null,
    });
  };

  const confirmDelete = (exercise: Exercise) => {
    Alert.alert('Удалить упражнение', `Удалить «${exercise.name}»?`, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => {
          void new ExerciseCatalogRepository(db)
            .delete(exercise.id)
            .then(load)
            .catch((error: unknown) =>
              Alert.alert('Не удалось удалить упражнение', error instanceof Error ? error.message : 'Неизвестная ошибка'),
            );
        },
      },
    ]);
  };

  const visibleExercises = exercises.filter(exercise =>
    exercise.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  const chooseMergeExercise = async (exercise: Exercise) => {
    if (!mergeSource || mergeSource.id === exercise.id) {
      setMergeSource(exercise);
      setMergePreview(null);
      setQuery('');
      return;
    }
    try {
      const preview = await new ExerciseMergeService(db).preview(mergeSource.id, exercise.id);
      setMergePreview(preview);
      confirmMerge(preview);
    } catch (error) {
      Alert.alert('Нельзя объединить', error instanceof Error ? error.message : 'Неизвестная ошибка');
    }
  };

  const confirmMerge = (preview: ExerciseMergePreview | null = mergePreview) => {
    if (!preview) return;
    Alert.alert(
      'Объединить упражнения?',
      `«${preview.sourceName}» → «${preview.targetName}». Перенесутся ${preview.plannedCount} записей в программах, ${preview.historyCount} записей упражнений в тренировках и ${preview.commentCount} комментариев. Значения подходов и старые названия в истории сохранятся. Отменить объединение автоматически нельзя.`,
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Объединить', onPress: () => {
          void new ExerciseMergeService(db).merge(preview.sourceId, preview.targetId)
            .then(async () => {
              setMergeMode(false);
              setMergeSource(null);
              setMergePreview(null);
              setQuery('');
              await load();
            })
            .catch((error: unknown) => Alert.alert('Не удалось объединить', error instanceof Error ? error.message : 'Неизвестная ошибка'));
        } },
      ],
    );
  };

  return (
    <Screen title="Мои упражнения" eyebrow="Личный каталог" subtitle="Добавляй упражнения и настраивай их под свою программу.">
      <Button onPress={() => { setEditingId(null); setForm(emptyForm()); setShowForm(current => !current); }} variant="secondary">{showForm ? 'Закрыть форму' : '+ Добавить упражнение'}</Button>
      <Button onPress={() => { setMergeMode(current => !current); setMergeSource(null); setMergePreview(null); setQuery(''); setShowForm(false); }} variant="secondary">
        {mergeMode ? 'Закрыть объединение' : 'Объединить упражнения'}
      </Button>
      {mergeMode ? <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Объединение упражнений</Text>
        <Text style={{ color: colors.muted }}>Сначала выберите дубликат, затем основное упражнение. Поиск ниже поможет найти оба.</Text>
        <Text style={{ color: colors.text }}>Дубликат: {mergeSource?.name ?? 'не выбран'}</Text>
        {mergePreview ? <>
          <Text style={{ color: colors.text }}>Основное: {mergePreview.targetName}</Text>
          <Text style={{ color: colors.muted }}>Программ: {mergePreview.plannedCount} · тренировок: {mergePreview.historyCount} · комментариев: {mergePreview.commentCount}</Text>
          <Button onPress={() => confirmMerge()}>Подтвердить объединение</Button>
        </> : null}
        {mergeSource ? <Button variant="secondary" onPress={() => { setMergeSource(null); setMergePreview(null); setQuery(''); }}>Выбрать другой дубликат</Button> : null}
      </Card> : null}
      {showForm ? <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>
          {editingId ? 'Изменить упражнение' : 'Новое упражнение'}
        </Text>
        <TextField label="Название" onChangeText={name => setForm(current => ({ ...current, name }))} value={form.name} />
        <OptionPicker
          label="Оборудование"
          onChange={equipmentType =>
            setForm(current => ({
              ...current,
              equipmentType,
              defaultMeasurementType:
                equipmentType === 'bodyweight' ? 'bodyweight_reps' : current.defaultMeasurementType,
              defaultWeightMode:
                equipmentType === 'bodyweight' ? null : current.defaultWeightMode ?? 'total',
            }))
          }
          options={equipmentOptions}
          value={form.equipmentType}
        />
        <OptionPicker
          label="Как измерять"
          onChange={defaultMeasurementType =>
            setForm(current => ({
              ...current,
              defaultMeasurementType,
              defaultWeightMode:
                defaultMeasurementType === 'weight_reps'
                  ? current.defaultWeightMode ?? 'total'
                  : null,
            }))
          }
          options={measurementOptions}
          value={form.defaultMeasurementType}
        />
        {form.defaultMeasurementType === 'weight_reps' ? (
          <OptionPicker
            label="Как учитывать вес"
            onChange={defaultWeightMode => setForm(current => ({ ...current, defaultWeightMode }))}
            options={['per_dumbbell', 'total'] satisfies WeightMode[]}
            value={form.defaultWeightMode ?? 'total'}
          />
        ) : null}
        <OptionPicker
          label="Основная мышца"
          onChange={primaryMuscle => setForm(current => ({ ...current, primaryMuscle }))}
          options={muscleOptions}
          value={form.primaryMuscle}
        />
        <OptionPicker
          label="Тип движения"
          onChange={movementType => setForm(current => ({ ...current, movementType }))}
          options={movementOptions}
          value={form.movementType}
        />
        <Button disabled={!form.name.trim()} onPress={() => void save()}>
          {editingId ? 'Сохранить изменения' : 'Создать упражнение'}
        </Button>
        {editingId ? (
          <Button
            onPress={() => {
              setEditingId(null);
              setForm(emptyForm());
            }}
            variant="secondary">
            Отмена
          </Button>
        ) : null}
      </Card> : null}

      <TextField label="Поиск упражнений" onChangeText={setQuery} value={query} />
      {exercises.length === 0 && !showForm ? <Text style={{ color: colors.muted }}>
        Упражнений пока нет. Добавьте первое и выберите для него оборудование, мышцы и способ учёта веса.
      </Text> : null}
      {visibleExercises.map(exercise => (
        <Card key={exercise.id}>
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'space-between' }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>{exercise.name}</Text>
              <Text style={{ color: colors.muted }}>
                {formatOption(exercise.equipmentType)} · {formatOption(exercise.defaultMeasurementType)}
                {exercise.defaultWeightMode ? ` · ${formatOption(exercise.defaultWeightMode)}` : ''}
              </Text>
              <Text style={{ color: colors.muted }}>
                {exercise.primaryMuscles.map(formatOption).join(', ')} · {formatOption(exercise.movementType)}
              </Text>
            </View>
            <Text style={{ color: colors.primary, fontWeight: '700' }}>Моё</Text>
          </View>
          {mergeMode ? <Button
            disabled={!!mergeSource && mergeSource.id !== exercise.id &&
              (mergeSource.defaultMeasurementType !== exercise.defaultMeasurementType ||
                (mergeSource.defaultWeightMode ?? null) !== (exercise.defaultWeightMode ?? null))}
            onPress={() => void chooseMergeExercise(exercise)}
            variant={mergeSource?.id === exercise.id ? 'primary' : 'secondary'}>
            {!mergeSource ? 'Выбрать дубликат' : mergeSource.id === exercise.id ? 'Дубликат выбран' : 'Сделать основным'}
          </Button> : null}
          {!mergeMode && exercise.isCustom ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><Button onPress={() => edit(exercise)} variant="secondary">Изменить</Button></View>
              <View style={{ flex: 1 }}><Button onPress={() => confirmDelete(exercise)} variant="danger">Удалить</Button></View>
            </View>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
};

const OptionPicker = <T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
}) => {
  const colors = useThemeColors();
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '700' }}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => setExpanded(current => !current)}
        style={{
          borderColor: colors.border,
          borderRadius: 8,
          borderWidth: 1,
          minHeight: 44,
          justifyContent: 'center',
          paddingHorizontal: 12,
        }}>
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{formatOption(value)} ▾</Text>
      </Pressable>
      {expanded ? (
        <View style={{ borderColor: colors.border, borderRadius: 8, borderWidth: 1, overflow: 'hidden' }}>
          {options.map(option => (
            <Pressable
              key={option}
              onPress={() => {
                onChange(option);
                setExpanded(false);
              }}
              style={{
                backgroundColor: option === value ? colors.secondarySurface : colors.surface,
                minHeight: 40,
                justifyContent: 'center',
                paddingHorizontal: 12,
              }}>
              <Text style={{ color: colors.text }}>{formatOption(option)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
};

const optionLabels: Record<string, string> = {
  bodyweight: 'Без оборудования', dumbbell: 'Гантели', barbell: 'Штанга',
  kettlebell: 'Гиря', machine: 'Тренажёр', cable: 'Блок', band: 'Резинка', other: 'Другое',
  weight_reps: 'Вес и повторения', bodyweight_reps: 'Повторения', duration: 'Время',
  assisted_reps: 'Повторения с помощью', per_dumbbell: 'Вес одной гантели', total: 'Общий вес',
  chest: 'Грудь', back: 'Спина', lats: 'Широчайшие', traps: 'Трапеции', shoulders: 'Плечи',
  front_delts: 'Передние дельты', side_delts: 'Средние дельты', rear_delts: 'Задние дельты',
  biceps: 'Бицепс', triceps: 'Трицепс', forearms: 'Предплечья', quads: 'Квадрицепсы',
  hamstrings: 'Задняя поверхность бедра', glutes: 'Ягодицы', calves: 'Икры', core: 'Кор',
  abs: 'Пресс', lower_back: 'Поясница', horizontal_press: 'Горизонтальный жим',
  incline_press: 'Жим под углом', vertical_press: 'Вертикальный жим', row: 'Тяга',
  vertical_pull: 'Вертикальная тяга', squat: 'Присед', hinge: 'Тазовый наклон',
  lunge: 'Выпад', isolation: 'Изолирующее', carry: 'Перенос веса',
};

const formatOption = (value: string): string => optionLabels[value] ?? value;

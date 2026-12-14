# Exercise dictionary

## Purpose and location

The user's exercise dictionary is stored in the local `custom_exercises` SQLite table. A new
installation starts with an empty dictionary. The former built-in records remain in
`src/entities/exercise/data/exercises.json` only to migrate existing data and import older files.

Workout plans and sessions reference catalog records through a stable `exerciseId`. Completed
history also keeps `nameSnapshot` so a later catalog rename does not rewrite what the user saw at
the time. Muscle groups, movement type, and default measurement settings are never copied into a
workout session.

## Exercise structure

```ts
interface Exercise {
  id: string;
  name: string;
  aliases?: string[];
  primaryMuscles: MuscleGroup[];
  secondaryMuscles?: MuscleGroup[];
  movementType: MovementType;
  equipmentType: EquipmentType;
  defaultMeasurementType: MeasurementType;
  defaultWeightMode?: WeightMode;
}
```

Allowed `MuscleGroup` values:

```txt
chest, back, lats, traps, shoulders, front_delts, side_delts, rear_delts,
biceps, triceps, forearms, quads, hamstrings, glutes, calves, core, abs, lower_back
```

Allowed `MovementType` values:

```txt
horizontal_press, incline_press, vertical_press, row, vertical_pull, squat, hinge,
lunge, isolation, core, calves, forearms, carry
```

Allowed `MeasurementType` values are `weight_reps`, `bodyweight_reps`, `duration`, and
`assisted_reps`. Allowed `WeightMode` values are `per_dumbbell` and `total`.
`defaultWeightMode` is present only when an exercise uses external weight.

Allowed `EquipmentType` values are `bodyweight`, `dumbbell`, `barbell`, `kettlebell`, `machine`,
`cable`, `band`, and `other`. Equipment describes the implement; weight mode describes how its
weight is entered. For example, a barbell normally uses `total`, while dumbbells normally use
`per_dumbbell`.

All exercises shown in the app are personal records and can be edited. Migration 017 copies
previously used built-in IDs into `custom_exercises` with Russian names; unused built-in records
are no longer shown. The existing IDs remain stable, so program links and history continue to
work. An exercise referenced by a program, workout history, comments, or a merge cannot be
deleted. Completed workout history keeps its original name snapshot after a rename.

## Adding an exercise

Open **Мои упражнения** in the app, enter a unique name, choose equipment, the main muscle,
movement type, measurement type, and weight mode when applicable. The app generates a stable ID.
Old JSON files may still use the former built-in IDs; importing one creates a personal record.

Example:

```json
{
  "id": "dumbbell-bench-press",
  "name": "Dumbbell Bench Press",
  "aliases": ["Жим гантелей лёжа"],
  "primaryMuscles": ["chest"],
  "secondaryMuscles": ["triceps", "front_delts"],
  "movementType": "horizontal_press",
  "equipmentType": "dumbbell",
  "defaultMeasurementType": "weight_reps",
  "defaultWeightMode": "per_dumbbell"
}
```

## Using the catalog

Use `ExerciseCatalogRepository` when application code needs the personal catalog. Feature and page
code must not import the legacy JSON file or query `custom_exercises` directly. A session stores `exerciseId`, session-specific
`measurementType`/`weightMode`, individual sets, and optional effort. It must not duplicate muscle
or movement metadata.

Legacy or user-entered names that do not yet exist in the catalog retain a `null` reference during
the non-destructive migration. Add the exercise to the dictionary before relying on metadata-based
analytics for those records.

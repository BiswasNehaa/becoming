import { useId, useRef, useState } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { makeId } from "@/lib/store";
import { COMMON_ACTIVITIES, formatRunPace, isRunActivity, RUN_SOURCES, runDetailsFrom, type ExerciseDraft, type ExerciseEntry, type RunNumberField } from "@/lib/health";

const numberField = (v: string) => (v.trim() === "" ? 0 : Number(v));
const RUN_FIELDS = [
  { key: "distanceKm", label: "Distance (km)", min: 0, step: "any" },
  { key: "effort", label: "Effort (1–10)", min: 1, max: 10, step: 1 },
  { key: "runIntervalMin", label: "Run min / interval", min: 0, step: "any" },
  { key: "walkIntervalMin", label: "Walk min / interval", min: 0, step: "any" },
  { key: "repeats", label: "Repeats", min: 1, step: 1 },
] as const;

export function ExerciseForm({
  date,
  editingEntry,
  plannedRun,
  onSave,
  onCancel,
}: {
  date: string;
  editingEntry: ExerciseEntry | null;
  plannedRun?: ExerciseDraft;
  onSave: (entry: ExerciseEntry) => Promise<boolean>;
  onCancel: () => void;
}) {
  const fieldId = useId();
  const draftId = useRef<string | null>(null);
  const initial = editingEntry ?? plannedRun;
  const [activity, setActivity] = useState(initial?.activity ?? "");
  const [durationMin, setDurationMin] = useState(String(initial?.durationMin ?? ""));
  const [caloriesBurned, setCaloriesBurned] = useState(String(editingEntry?.caloriesBurned ?? ""));
  const [notes, setNotes] = useState(editingEntry?.notes ?? "");
  const [runFields, setRunFields] = useState<Partial<Record<RunNumberField, string>>>(() =>
    Object.fromEntries(RUN_FIELDS.map(({ key }) => [key, String(initial?.run?.[key] ?? "")])),
  );
  const [source, setSource] = useState(initial?.run?.source ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // Keep a stored value we don't list (for example from a future sync) selectable.
  const sourceOptions = source && !(RUN_SOURCES as readonly string[]).includes(source) ? [...RUN_SOURCES, source] : RUN_SOURCES;

  const isRun = isRunActivity(activity);
  const pace = isRun ? formatRunPace(numberField(durationMin), Number(runFields.distanceKm)) : null;

  function reset() {
    draftId.current = null;
    setActivity("");
    setDurationMin("");
    setCaloriesBurned("");
    setNotes("");
    setRunFields({});
    setSource("");
    setError("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!activity.trim()) {
      setError("Say what the activity was.");
      return;
    }
    const run = isRun ? runDetailsFrom(runFields, source) : undefined;

    setError("");
    setSaving(true);
    const saved = await onSave({
      ...editingEntry,
      id: editingEntry?.id ?? plannedRun?.id ?? (draftId.current ??= makeId()),
      date: editingEntry?.date ?? plannedRun?.date ?? date,
      activity: activity.trim(),
      durationMin: numberField(durationMin),
      caloriesBurned: numberField(caloriesBurned),
      notes: notes.trim() || undefined,
      run,
    });
    if (saved && !editingEntry) reset();
    setSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <datalist id={`${fieldId}-activities`}>
        {COMMON_ACTIVITIES.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      <fieldset disabled={saving} className="flex min-w-0 flex-wrap items-end gap-2">
        <div className="flex min-w-36 flex-col gap-1">
          <label htmlFor={`${fieldId}-activity`} className="text-[11px] uppercase tracking-wide text-muted-foreground">Activity</label>
          <Input id={`${fieldId}-activity`} list={`${fieldId}-activities`} value={activity} onChange={(e) => setActivity(e.target.value)} placeholder="Run, gym, yoga…" />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${fieldId}-duration`} className="text-[11px] uppercase tracking-wide text-muted-foreground">Total minutes</label>
          <Input id={`${fieldId}-duration`} type="number" min="0" step="any" inputMode="decimal" value={durationMin} onChange={(e) => setDurationMin(e.target.value)} className="w-24" />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${fieldId}-calories`} className="text-[11px] uppercase tracking-wide text-muted-foreground">kcal burned</label>
          <Input id={`${fieldId}-calories`} type="number" min="0" step="any" inputMode="decimal" value={caloriesBurned} onChange={(e) => setCaloriesBurned(e.target.value)} className="w-24" />
        </div>
        <div className="flex min-w-40 flex-1 flex-col gap-1">
          <label htmlFor={`${fieldId}-notes`} className="text-[11px] uppercase tracking-wide text-muted-foreground">Notes (optional)</label>
          <Input id={`${fieldId}-notes`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="how it felt, sets…" />
        </div>
      </fieldset>
      {isRun && (
        <fieldset disabled={saving} className="grid min-w-0 grid-cols-2 gap-3 rounded-xl bg-accent/25 px-3 pb-3 sm:grid-cols-3">
          <legend className="px-1 text-sm font-medium">Run details <span className="text-xs font-normal text-muted-foreground">(optional)</span></legend>
          {RUN_FIELDS.map(({ key, label, min, step, ...bounds }) => (
            <div key={key} className="flex flex-col gap-1">
              <label htmlFor={`${fieldId}-${key}`} className="text-[11px] text-muted-foreground">{label}</label>
              <Input
                id={`${fieldId}-${key}`}
                type="number"
                min={min}
                {...bounds}
                step={step}
                inputMode={step === "any" ? "decimal" : "numeric"}
                value={runFields[key] ?? ""}
                onChange={(e) => setRunFields((previous) => ({ ...previous, [key]: e.target.value }))}
              />
            </div>
          ))}
          <div className="flex flex-col gap-1">
            <label htmlFor={`${fieldId}-source`} className="text-[11px] text-muted-foreground">Source</label>
            <select
              id={`${fieldId}-source`}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm [color-scheme:light] dark:[color-scheme:dark] shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            >
              <option value="">Not set</option>
              {sourceOptions.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>
          {pace && <p className="self-end pb-2 text-xs text-muted-foreground" aria-live="polite">Pace: {pace}</p>}
        </fieldset>
      )}
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : editingEntry ? "Save changes" : "Add exercise"}</Button>
        {(editingEntry || plannedRun) && (
          <Button type="button" variant="ghost" size="icon" aria-label={editingEntry ? "Cancel edit" : "Cancel planned run"} disabled={saving} onClick={onCancel}>
            <X className="size-4" />
          </Button>
        )}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </form>
  );
}

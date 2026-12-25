import { useId, useState } from "react";
import { Footprints } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useCycleRestDays } from "@/hooks/useCycleRestDays";
import { useSaveForm } from "@/hooks/useSaveForm";
import { applyCollectionChanges, matchesExpectedRecord } from "@/lib/collectionChanges";
import { formatDateId } from "@/lib/dates";
import { isRunActivity, type ExerciseDraft, type ExerciseEntry } from "@/lib/health";
import { countRunDays, DEFAULT_RUNNING_PLAN, isPlanStartDate, latestPlanStartDate, PLAN_WEEKS, planForDate, repeatRunningPlanWeek, undoRunningPlanRepeat, WALK_MINUTES_BEFORE_AND_AFTER, type RunningPlan } from "@/lib/runningPlan";
import { useCollection } from "@/lib/store";

export function RunningPlanCard({ date, exercise, exerciseReady, refreshExercise }: {
  date: string;
  exercise: ExerciseEntry[];
  exerciseReady: boolean;
  refreshExercise: () => Promise<ExerciseEntry[] | null>;
}) {
  const { items, setItems, ready, loading, syncError } = useCollection<RunningPlan>("running_plan");
  const [startDraft, setStartDraft] = useState<string | null>(null);
  const [dateError, setDateError] = useState(false);
  const [undoMessage, setUndoMessage] = useState<string | null>(null);
  const dateFieldId = useId();
  const { save, saving } = useSaveForm();
  const navigate = useNavigate();
  const { restDays } = useCycleRestDays();

  const plan = items.find((item) => item.id === DEFAULT_RUNNING_PLAN.id) ?? DEFAULT_RUNNING_PLAN;
  const scheduled = ready ? planForDate(plan, date, restDays) : null;
  const activeDay = scheduled && "week" in scheduled ? scheduled : null;
  const runLogged = exercise.some((entry) => entry.date === date && isRunActivity(entry.activity));
  const proposedUndo = ready && exerciseReady ? undoRunningPlanRepeat(plan, date, exercise, restDays) : plan;
  const canRepeat = (activeDay || scheduled?.type === "complete") && repeatRunningPlanWeek(plan, date, restDays) !== plan;

  function openRun() {
    if (scheduled?.type !== "run" || !exerciseReady || runLogged) return;
    const plannedRun: ExerciseDraft = {
      id: `planned-run:${date}`, date, activity: "Run", durationMin: scheduled.totalMinutes, run: scheduled.intervals,
    };
    void navigate("/health", { state: { plannedRun } });
  }

  function savePlan(update: (current: RunningPlan) => RunningPlan) {
    if (!ready) return Promise.resolve(false);
    return setItems((previous) => {
      const current = previous.find((item) => item.id === DEFAULT_RUNNING_PLAN.id) ?? DEFAULT_RUNNING_PLAN;
      const updated = update(current);
      return updated === current ? previous : applyCollectionChanges(previous, { upserts: [updated], removedIds: [] });
    }, { ifUnchanged: DEFAULT_RUNNING_PLAN.id });
  }

  function undoRepeat() {
    return save(async () => {
      setUndoMessage(null);
      const latest = await refreshExercise();
      if (!latest) {
        setUndoMessage("Couldn't check the exercise log. The repeat was kept.");
        return false;
      }
      const checkedUndo = undoRunningPlanRepeat(plan, date, latest, restDays);
      if (!matchesExpectedRecord([checkedUndo], plan.id, proposedUndo)) {
        setUndoMessage("The exercise log changed. Review the updated plan before undoing a repeat.");
        return false;
      }
      return savePlan((current) => undoRunningPlanRepeat(current, date, latest, restDays));
    });
  }

  return (
    <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
      <CardHeader className="flex-row items-center gap-2 space-y-0 p-0 pb-4">
        <Footprints className="size-4 text-primary" aria-hidden="true" />
        <CardTitle className="font-display text-lg font-semibold">Running plan</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 p-0">
        <SyncErrorBanner error={syncError} />
        {undoMessage && <p role="status" className="text-sm text-muted-foreground">{undoMessage}</p>}
        {loading && <p className="text-sm text-muted-foreground">Loading running plan…</p>}
        {scheduled?.type === "invalid-start" && <p className="text-sm text-muted-foreground">The saved start date is unsupported. Edit the start date to resume the plan.</p>}
        {scheduled?.type === "before-start" && (
          <p className="text-sm font-medium">
            Starts on {formatDateId(plan.startDate, { month: "long", day: "numeric", year: "numeric" })}
          </p>
        )}
        {scheduled?.type === "complete" && <p className="text-sm font-medium">Plan complete</p>}
        {scheduled?.type === "cycle-rest" && (
          <div className="space-y-1">
            <p className="text-sm font-medium">Rest day</p>
            <p className="text-sm text-muted-foreground">The plan is paused today. Your next session moves to the next day, and the rest of the plan moves with it.</p>
          </div>
        )}
        {activeDay && (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              Week {activeDay.week} of {PLAN_WEEKS} · Day {activeDay.day} of 7
              {activeDay.repeat > 0 && ` · Repeat ${activeDay.repeat}`}
            </p>
            {activeDay.type === "run" ? (
              <p className="text-sm font-medium">
                Run {activeDay.intervals.runIntervalMin} min, walk {activeDay.intervals.walkIntervalMin} min ×{activeDay.intervals.repeats},
                plus {WALK_MINUTES_BEFORE_AND_AFTER} min walk before and after.
              </p>
            ) : <p className="text-sm font-medium">{activeDay.type === "walk" ? "Easy walk" : "Rest"}</p>}
            {exerciseReady && <p className="text-sm text-muted-foreground">Runs done this week: {countRunDays(exercise, activeDay)} / 3</p>}
            {activeDay.type === "run" && runLogged && <p className="text-sm text-sage">Run logged today</p>}
          </div>
        )}
        {ready && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {scheduled?.type === "run" && exerciseReady && !runLogged && (
                <Button type="button" size="sm" onClick={openRun}>
                  Mark done
                </Button>
              )}
              {startDraft === null && (
                <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => {
                  setDateError(false);
                  setStartDraft(scheduled?.type === "invalid-start" ? DEFAULT_RUNNING_PLAN.startDate : plan.startDate);
                }}>
                  Edit start date
                </Button>
              )}
              {canRepeat && (
                <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => {
                  setUndoMessage(null);
                  return save(() => savePlan((current) => repeatRunningPlanWeek(current, date, restDays)));
                }}>
                  {activeDay ? "Repeat this week" : "Repeat last week"}
                </Button>
              )}
              {proposedUndo !== plan && (
                <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={undoRepeat}>
                  Undo repeat
                </Button>
              )}
            </div>
            {startDraft !== null && (
              <form className="flex flex-wrap items-end gap-2" onSubmit={async (event) => {
                event.preventDefault();
                if (!isPlanStartDate(startDraft, plan)) {
                  setDateError(true);
                  return;
                }
                setUndoMessage(null);
                if (await save(() => savePlan((current) => ({ ...current, startDate: startDraft })))) setStartDraft(null);
              }}>
                <div className="flex flex-col gap-1">
                  <label htmlFor={dateFieldId} className="text-xs text-muted-foreground">Start date</label>
                  <Input id={dateFieldId} type="date" className="w-40" required max={latestPlanStartDate(plan)} value={startDraft} disabled={saving} onChange={(event) => {
                    setStartDraft(event.target.value);
                    setDateError(false);
                  }} />
                </div>
                <Button type="submit" size="sm" disabled={saving}>Save start date</Button>
                <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setStartDraft(null)}>Cancel</Button>
                {dateError && <p role="alert" className="basis-full text-xs text-muted-foreground">Choose a valid start date that leaves room for the full plan.</p>}
              </form>
            )}
          </>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">Stop and get medical help for chest pain, fainting or unusual breathlessness.</p>
      </CardContent>
    </Card>
  );
}

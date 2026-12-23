import { useMemo, useState } from "react";
import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DayNavHeader } from "@/components/DayNavHeader";
import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { ExerciseForm } from "@/components/health/ExerciseForm";
import { ExerciseList } from "@/components/health/ExerciseList";
import { HealthWeeklyReviewCard } from "@/components/health/HealthWeeklyReviewCard";
import { StepsTracker } from "@/components/health/StepsTracker";
import { useDayNav } from "@/hooks/useDayNav";
import { computeHealthWeekStats, dailyActivitySeries, generateHealthWeeklyReview } from "@/lib/healthReview";
import { lastDateIds } from "@/lib/streaks";
import { useCollection } from "@/lib/store";
import { DEFAULT_HEALTH_TARGETS, totalCaloriesBurned, totalExerciseMinutes, type ExerciseEntry, type HealthTargets, type StepsLog } from "@/lib/health";

export function Health() {
  const { today, viewDate, isToday, label, goPrev, goNext, goToday } = useDayNav();
  const { items: allExercise, setItems: setAllExercise, loading, syncError: exerciseSyncError } = useCollection<ExerciseEntry>("exercise_entries");
  const { items: allSteps, setItems: setAllSteps, syncError: stepsSyncError } = useCollection<StepsLog>("steps_logs");
  const { items: targetDocs, setItems: setTargetDocs, syncError: targetsSyncError } = useCollection<HealthTargets>("health_targets");
  const [editingEntry, setEditingEntry] = useState<ExerciseEntry | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState("");

  const targets = useMemo(() => ({ ...DEFAULT_HEALTH_TARGETS, ...targetDocs[0] }), [targetDocs]);
  const dayExercise = useMemo(() => allExercise.filter((e) => e.date === viewDate), [allExercise, viewDate]);
  const caloriesBurned = useMemo(() => totalCaloriesBurned(dayExercise), [dayExercise]);
  const exerciseMinutes = useMemo(() => totalExerciseMinutes(dayExercise), [dayExercise]);
  const daySteps = allSteps.find((s) => s.date === viewDate)?.steps ?? 0;

  const { weeklyReview, chartDays } = useMemo(() => {
    const thisWeekDays = lastDateIds(7, today);
    const lastWeekDays = lastDateIds(14, today).slice(0, 7);
    const thisWeek = computeHealthWeekStats(allExercise, allSteps, thisWeekDays, targets);
    const lastWeek = computeHealthWeekStats(allExercise, allSteps, lastWeekDays, targets);
    return {
      weeklyReview: generateHealthWeeklyReview(thisWeek, lastWeek, thisWeekDays.length),
      chartDays: dailyActivitySeries(allExercise, allSteps, thisWeekDays),
    };
  }, [allExercise, allSteps, targets, today]);

  function saveEntry(entry: ExerciseEntry) {
    setAllExercise((prev) => {
      const exists = prev.some((e) => e.id === entry.id);
      return exists ? prev.map((e) => (e.id === entry.id ? entry : e)) : [...prev, entry];
    });
    setEditingEntry(null);
  }

  function deleteEntry(id: string) {
    setAllExercise((prev) => prev.filter((e) => e.id !== id));
    if (editingEntry?.id === id) setEditingEntry(null);
  }

  function saveSteps(steps: number) {
    setAllSteps((prev) => [...prev.filter((s) => s.date !== viewDate), { id: viewDate, date: viewDate, steps }]);
  }

  function saveGoal(e: React.FormEvent) {
    e.preventDefault();
    setTargetDocs((prev) => [{ ...DEFAULT_HEALTH_TARGETS, ...prev[0], stepsGoal: Number(goalDraft) || targets.stepsGoal }, ...prev.slice(1)]);
    setEditingGoal(false);
  }

  return (
    <div className="subtle-rise space-y-5">
      <SyncErrorBanner error={exerciseSyncError ?? stepsSyncError ?? targetsSyncError} />

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <DayNavHeader label={label} isToday={isToday} onPrev={goPrev} onNext={goNext} onToday={goToday} />
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs uppercase tracking-widest text-muted-foreground">Calories burned</p>
                <p className="mt-1 font-display text-2xl font-bold">{Math.round(caloriesBurned)} kcal</p>
                <p className="text-xs text-muted-foreground">{exerciseMinutes}m of activity {isToday ? "today" : "that day"}</p>
              </div>
              <StepsTracker steps={daySteps} targetSteps={targets.stepsGoal} onSave={saveSteps} />
            </div>
            <div className="mt-4 border-t border-line pt-4">
              {editingGoal ? (
                <form onSubmit={saveGoal} className="flex items-end gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] uppercase tracking-wide text-muted-foreground">Daily step goal</label>
                    <Input autoFocus type="number" min="0" inputMode="numeric" value={goalDraft} onChange={(e) => setGoalDraft(e.target.value)} className="w-28" />
                  </div>
                  <Button type="submit" size="sm">
                    Save
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEditingGoal(false)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => {
                    setGoalDraft(String(targets.stepsGoal));
                    setEditingGoal(true);
                  }}
                >
                  <Pencil className="size-3.5" /> Edit step goal
                </Button>
              )}
            </div>
          </>
        )}
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">{editingEntry ? "Edit exercise" : "Log exercise"}</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          <ExerciseForm date={viewDate} editingEntry={editingEntry} onSave={saveEntry} onCancelEdit={() => setEditingEntry(null)} />
        </CardContent>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">Activity</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          <ExerciseList entries={dayExercise} onEdit={setEditingEntry} onDelete={deleteEntry} />
        </CardContent>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Weekly review</p>
          <CardTitle className="mt-1 font-display text-2xl font-semibold">Your week</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-5">
          <HealthWeeklyReviewCard review={weeklyReview} days={chartDays} />
        </CardContent>
      </Card>
    </div>
  );
}

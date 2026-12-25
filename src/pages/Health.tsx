import { useEffect, useMemo, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DayNavHeader } from "@/components/DayNavHeader";
import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { BodyCard } from "@/components/health/BodyCard";
import { CycleCard } from "@/components/health/CycleCard";
import { ExerciseForm } from "@/components/health/ExerciseForm";
import { ExerciseList } from "@/components/health/ExerciseList";
import { HealthWeeklyReviewCard } from "@/components/health/HealthWeeklyReviewCard";
import { SleepCard } from "@/components/health/SleepCard";
import { StepsTracker } from "@/components/health/StepsTracker";
import { useDayNav } from "@/hooks/useDayNav";
import { useSaveForm } from "@/hooks/useSaveForm";
import { formatDateId } from "@/lib/dates";
import { computeHealthWeekStats, dailyActivitySeries, generateHealthWeeklyReview } from "@/lib/healthReview";
import { lastDateIds } from "@/lib/streaks";
import { useCollection } from "@/lib/store";
import { currentTargets, DEFAULT_HEALTH_TARGETS, DEFAULT_SLEEP_GOAL_HOURS, isRunActivity, totalCaloriesBurned, totalExerciseMinutes, type ExerciseDraft, type ExerciseEntry, type HealthTargets, type StepsLog, updateTargets } from "@/lib/health";
import type { TimeEntry } from "@/lib/types";

function hasLoggedSuggestion(exercise: ExerciseEntry[], draft: ExerciseDraft) {
  return exercise.some((entry) => entry.id === draft.id || (entry.date === draft.date && isRunActivity(entry.activity)));
}

export function Health() {
  const location = useLocation();
  const navigate = useNavigate();
  const { plannedRun: suggestedRun, sleep } = (location.state as { plannedRun?: ExerciseDraft; sleep?: TimeEntry["sleep"] } | null) ?? {};
  const { today, viewDate, isToday, label, goPrev, goNext, goToday } = useDayNav(sleep?.wakeDay);
  const { items: allExercise, setItems: setAllExercise, loading, ready: exerciseReady, syncError: exerciseSyncError } = useCollection<ExerciseEntry>("exercise_entries");
  const { items: allSteps, setItems: setAllSteps, ready: stepsReady, syncError: stepsSyncError } = useCollection<StepsLog>("steps_logs");
  const { items: targetDocs, setItems: setTargetDocs, ready: targetsReady, syncError: targetsSyncError } = useCollection<HealthTargets>("health_targets");
  const [editingEntry, setEditingEntry] = useState<ExerciseEntry | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState("");
  const [sleepGoalDraft, setSleepGoalDraft] = useState<string | null>(null);
  const { save: saveGoalDraft, saving: savingGoal } = useSaveForm();
  const exerciseCard = useRef<HTMLDivElement>(null);
  const [finishedSuggestionKey, setFinishedSuggestionKey] = useState<string | null>(null);
  const plannedRun = !editingEntry && exerciseReady && suggestedRun?.id && finishedSuggestionKey !== location.key
    && !hasLoggedSuggestion(allExercise, suggestedRun) ? suggestedRun : undefined;

  useEffect(() => {
    if (plannedRun && exerciseReady) exerciseCard.current?.scrollIntoView({ block: "start" });
  }, [plannedRun, exerciseReady]);

  useEffect(() => {
    if (finishedSuggestionKey !== location.key) return;
    void navigate(location.pathname, { replace: true });
  }, [finishedSuggestionKey, location.key, location.pathname, navigate]);

  function clearPlannedRun() {
    setFinishedSuggestionKey(location.key);
  }

  const targets = useMemo(() => ({ ...DEFAULT_HEALTH_TARGETS, ...currentTargets(targetDocs) }), [targetDocs]);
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

  async function saveEntry(entry: ExerciseEntry) {
    const saved = await setAllExercise((prev) => {
      if (plannedRun && hasLoggedSuggestion(prev, plannedRun)) return prev;
      const exists = prev.some((e) => e.id === entry.id);
      return exists ? prev.map((e) => (e.id === entry.id ? entry : e)) : [...prev, entry];
    }, plannedRun ? { ifUnchanged: entry.id } : undefined);
    if (saved) {
      setEditingEntry((current) => current?.id === entry.id ? null : current);
      if (plannedRun) clearPlannedRun();
    }
    return saved;
  }

  async function deleteEntry(id: string) {
    if (await setAllExercise((prev) => prev.filter((e) => e.id !== id))) {
      setEditingEntry((current) => current?.id === id ? null : current);
    }
  }

  function saveSteps(steps: number) {
    return setAllSteps((prev) => [...prev.filter((s) => s.date !== viewDate), { id: viewDate, date: viewDate, steps }]);
  }

  async function saveGoal(e: React.FormEvent) {
    e.preventDefault();
    const saved = await saveGoalDraft(() => setTargetDocs((prev) => updateTargets(prev, { stepsGoal: Number(goalDraft) || targets.stepsGoal }), { ifUnchanged: DEFAULT_HEALTH_TARGETS.id }));
    if (saved) setEditingGoal(false);
  }

  async function saveSleepGoal(e: React.FormEvent) {
    e.preventDefault();
    const hours = Number(sleepGoalDraft);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 16) return;
    const saved = await saveGoalDraft(() => setTargetDocs((prev) => updateTargets(prev, { sleepGoalHours: hours }), { ifUnchanged: DEFAULT_HEALTH_TARGETS.id }));
    if (saved) setSleepGoalDraft(null);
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
              {stepsReady && <StepsTracker key={viewDate} steps={daySteps} targetSteps={targets.stepsGoal} onSave={saveSteps} />}
            </div>
            <div className="mt-4 border-t border-line pt-4">
              {editingGoal ? (
                <form onSubmit={saveGoal} className="flex items-end gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] uppercase tracking-wide text-muted-foreground">Daily step goal</label>
                    <Input autoFocus type="number" min="0" inputMode="numeric" value={goalDraft} disabled={savingGoal} onChange={(e) => setGoalDraft(e.target.value)} className="w-28" />
                  </div>
                  <Button type="submit" size="sm" disabled={savingGoal}>
                    Save
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={savingGoal} onClick={() => setEditingGoal(false)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  disabled={!targetsReady}
                  onClick={() => {
                    setGoalDraft(String(targets.stepsGoal));
                    setEditingGoal(true);
                  }}
                >
                  <Pencil className="size-3.5" /> Edit step goal
                </Button>
              )}
              {sleepGoalDraft !== null ? (
                <form onSubmit={saveSleepGoal} className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="space-y-1 text-sm">
                    Sleep target (hours)
                    <Input autoFocus type="number" inputMode="decimal" min="0.1" max="16" step="any" required className="w-28" value={sleepGoalDraft} disabled={savingGoal} onChange={(e) => setSleepGoalDraft(e.target.value)} />
                  </label>
                  <Button type="submit" size="sm" disabled={savingGoal}>Save sleep target</Button>
                  <Button type="button" variant="ghost" size="sm" disabled={savingGoal} onClick={() => setSleepGoalDraft(null)}>Cancel</Button>
                </form>
              ) : (
                <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" disabled={!targetsReady || savingGoal}
                  onClick={() => setSleepGoalDraft(String(targets.sleepGoalHours ?? DEFAULT_SLEEP_GOAL_HOURS))}>
                  <Pencil className="size-3.5" /> Edit sleep target
                </Button>
              )}
            </div>
          </>
        )}
      </Card>

      <SleepCard date={viewDate} isToday={isToday} targetHours={targetsReady ? targets.sleepGoalHours ?? DEFAULT_SLEEP_GOAL_HOURS : null} initialEditId={sleep?.groupId} />

      <Card ref={exerciseCard} className="glass-panel scroll-mt-4 rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">{editingEntry ? "Edit exercise" : plannedRun ? "Log planned run" : "Log exercise"}</CardTitle>
          {plannedRun && <CardDescription>{formatDateId(plannedRun.date, { weekday: "long", month: "long", day: "numeric" })}</CardDescription>}
        </CardHeader>
        <CardContent className="p-0 pt-4">
          {exerciseReady && (
            <ExerciseForm
              key={editingEntry?.id ?? (plannedRun ? location.key : viewDate)}
              date={viewDate}
              editingEntry={editingEntry}
              plannedRun={plannedRun}
              onSave={saveEntry}
              onCancel={plannedRun ? clearPlannedRun : () => setEditingEntry(null)}
            />
          )}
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

      <BodyCard today={today} />

      <CycleCard today={today} />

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

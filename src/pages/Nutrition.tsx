import { useMemo, useState } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DayNavHeader } from "@/components/DayNavHeader";
import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { FoodEntryForm } from "@/components/nutrition/FoodEntryForm";
import { MacroSummary } from "@/components/nutrition/MacroSummary";
import { MealList } from "@/components/nutrition/MealList";
import { NutritionWeeklyReviewCard } from "@/components/nutrition/NutritionWeeklyReviewCard";
import { TargetsEditor } from "@/components/nutrition/TargetsEditor";
import { WaterTracker } from "@/components/nutrition/WaterTracker";
import { useDayNav } from "@/hooks/useDayNav";
import { computeNutritionWeekStats, generateNutritionWeeklyReview } from "@/lib/nutritionReview";
import { lastDateIds } from "@/lib/streaks";
import { useCollection } from "@/lib/store";
import { DEFAULT_TARGETS, totalMacros, type FoodEntry, type NutritionTargets, type WaterEntry } from "@/lib/nutrition";

export function Nutrition() {
  const { today, viewDate, isToday, label, goPrev, goNext, goToday } = useDayNav();
  const { items: allFood, setItems: setAllFood, loading, ready: foodReady, syncError: foodSyncError } = useCollection<FoodEntry>("food_entries");
  const { items: allWater, setItems: setAllWater, ready: waterReady, syncError: waterSyncError } = useCollection<WaterEntry>("water_entries");
  const { items: targetDocs, setItems: setTargetDocs, ready: targetsReady, syncError: targetsSyncError } = useCollection<NutritionTargets>("nutrition_targets");
  const [editingEntry, setEditingEntry] = useState<FoodEntry | null>(null);

  // Merge (not just fall back to) DEFAULT_TARGETS — an existing saved doc
  // from before waterMl was added won't have that field, and a bare `??`
  // would leave it undefined instead of picking up the new default.
  const targets = useMemo(() => ({ ...DEFAULT_TARGETS, ...targetDocs[0] }), [targetDocs]);
  const dayFood = useMemo(() => allFood.filter((e) => e.date === viewDate), [allFood, viewDate]);
  const dayWater = useMemo(() => allWater.filter((e) => e.date === viewDate), [allWater, viewDate]);
  const totals = useMemo(() => totalMacros(dayFood), [dayFood]);

  const { weeklyReview, weekOverDays, monthOverDays } = useMemo(() => {
    const thisWeekDays = lastDateIds(7, today);
    const lastWeekDays = lastDateIds(14, today).slice(0, 7);
    const thisWeek = computeNutritionWeekStats(allFood, allWater, thisWeekDays, targets);
    const lastWeek = computeNutritionWeekStats(allFood, allWater, lastWeekDays, targets);
    const thisMonth = computeNutritionWeekStats(allFood, allWater, lastDateIds(30, today), targets);
    return {
      weeklyReview: generateNutritionWeeklyReview(thisWeek, lastWeek, targets, thisWeekDays.length),
      weekOverDays: thisWeek.daysOverTarget,
      monthOverDays: thisMonth.daysOverTarget,
    };
  }, [allFood, allWater, targets, today]);

  async function saveEntry(entry: FoodEntry) {
    const saved = await setAllFood((prev) => {
      const exists = prev.some((e) => e.id === entry.id);
      return exists ? prev.map((e) => (e.id === entry.id ? entry : e)) : [...prev, entry];
    });
    if (saved) setEditingEntry((current) => current?.id === entry.id ? null : current);
    return saved;
  }

  async function deleteEntry(id: string) {
    if (await setAllFood((prev) => prev.filter((e) => e.id !== id))) {
      setEditingEntry((current) => current?.id === id ? null : current);
    }
  }

  function saveTargets(next: NutritionTargets) {
    return setTargetDocs((prev) => [{ ...prev[0], ...next, id: prev[0]?.id ?? next.id }, ...prev.slice(1)]);
  }

  function addWater(entry: WaterEntry) {
    return setAllWater((prev) => [...prev, entry]);
  }

  function removeWater(id: string) {
    setAllWater((prev) => prev.filter((e) => e.id !== id));
  }

  return (
    <div className="subtle-rise space-y-5">
      <SyncErrorBanner error={foodSyncError ?? waterSyncError ?? targetsSyncError} />

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <DayNavHeader label={label} isToday={isToday} onPrev={goPrev} onNext={goNext} onToday={goToday} />
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <>
            <MacroSummary totals={totals} targets={targets} />
            {waterReady && <WaterTracker key={viewDate} date={viewDate} entries={dayWater} targetMl={targets.waterMl} onAdd={addWater} onRemove={removeWater} />}
          </>
        )}
        <div className="mt-4 border-t border-line pt-4">
          {targetsReady && <TargetsEditor targets={targets} onSave={saveTargets} />}
        </div>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">{editingEntry ? "Edit food" : "Log food"}</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          {foodReady && <FoodEntryForm key={editingEntry?.id ?? viewDate} date={viewDate} editingEntry={editingEntry} onSave={saveEntry} onCancelEdit={() => setEditingEntry(null)} />}
        </CardContent>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">Meals</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          <MealList entries={dayFood} onEdit={setEditingEntry} onDelete={deleteEntry} />
        </CardContent>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Weekly review</p>
          <CardTitle className="mt-1 font-display text-2xl font-semibold">Your week</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-5">
          <NutritionWeeklyReviewCard review={weeklyReview} weekOverDays={weekOverDays} monthOverDays={monthOverDays} />
        </CardContent>
      </Card>
    </div>
  );
}

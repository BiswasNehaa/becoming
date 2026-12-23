import { useMemo, useState } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataCleanupCard } from "@/components/analysis/DataCleanupCard";
import { DomainGrid } from "@/components/analysis/DomainGrid";
import { MovementSummary } from "@/components/analysis/MovementSummary";
import { PracticeHeatmapBoard } from "@/components/analysis/PracticeHeatmapBoard";
import { useTodayId } from "@/hooks/useTodayId";
import { computeDomainStats, generateAnalysisMovements, periodDateRanges, type AnalysisData, type AnalysisPeriod } from "@/lib/analysis";
import type { ExerciseEntry, StepsLog } from "@/lib/health";
import type { FoodEntry, WaterEntry } from "@/lib/nutrition";
import { buildPracticeDays } from "@/lib/practiceActivity";
import type { Practice } from "@/lib/practices";
import type { Book, ReadingSession } from "@/lib/reading";
import type { DailyReflection } from "@/lib/reflections";
import { sleepSessions } from "@/lib/sleep";
import { useCollection } from "@/lib/store";
import { entriesByTrackingDay, formatDuration } from "@/lib/timeMath";
import type { TimeEntry } from "@/lib/types";

const PERIOD_LABEL: Record<AnalysisPeriod, string> = { day: "Today", week: "This week", month: "This month" };

export function Analysis() {
  const [period, setPeriod] = useState<AnalysisPeriod>("week");
  const today = useTodayId();

  const { items: storedEntries } = useCollection<TimeEntry>("time_entries");
  const entries = useMemo(() => entriesByTrackingDay(storedEntries), [storedEntries]);
  const sleep = useMemo(() => sleepSessions(storedEntries), [storedEntries]);
  const { items: practices } = useCollection<Practice>("practices");
  const { items: food } = useCollection<FoodEntry>("food_entries");
  const { items: water } = useCollection<WaterEntry>("water_entries");
  const { items: books } = useCollection<Book>("books");
  const { items: readingSessions } = useCollection<ReadingSession>("reading_sessions");
  const { items: exercise } = useCollection<ExerciseEntry>("exercise_entries");
  const { items: steps } = useCollection<StepsLog>("steps_logs");
  const { items: reflections } = useCollection<DailyReflection>("reflections");
  const practiceDays = useMemo(() => buildPracticeDays(entries, practices, exercise), [entries, practices, exercise]);

  const { stats, movements } = useMemo(() => {
    const data: AnalysisData = { entries, practices, practiceDays, food, water, books, readingSessions, exercise, steps, sleep, reflections };
    const { thisPeriod, lastPeriod } = periodDateRanges(period, today);
    const thisStats = computeDomainStats(thisPeriod, data);
    const lastStats = computeDomainStats(lastPeriod, data);
    return { stats: thisStats, movements: generateAnalysisMovements(thisStats, lastStats) };
  }, [period, today, entries, practices, practiceDays, food, water, books, readingSessions, exercise, steps, sleep, reflections]);

  const { wasteNow, wastePrev } = useMemo(() => {
    const { thisPeriod, lastPeriod } = periodDateRanges(period, today);
    const sum = (days: string[]) => entries.filter((e) => e.categoryId === "waste" && days.includes(e.date)).reduce((t, e) => t + Math.max(0, e.endMin - e.startMin), 0);
    return { wasteNow: sum(thisPeriod), wastePrev: sum(lastPeriod) };
  }, [period, today, entries]);

  return (
    <div className="subtle-rise space-y-5">
      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="flex-row items-center justify-between p-0 pb-4 space-y-0">
          <div>
            <p className="text-xs uppercase tracking-widest text-muted-foreground">Analysis</p>
            <CardTitle className="mt-1 font-display text-2xl font-semibold">{PERIOD_LABEL[period]}, everything together</CardTitle>
          </div>
          <Tabs value={period} onValueChange={(v) => setPeriod(v as AnalysisPeriod)}>
            <TabsList>
              <TabsTrigger value="day">Day</TabsTrigger>
              <TabsTrigger value="week">Week</TabsTrigger>
              <TabsTrigger value="month">Month</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className="p-0">
          <DomainGrid stats={stats} />
        </CardContent>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Wasted time</p>
          <CardTitle className="mt-1 font-display text-xl font-semibold">{formatDuration(wasteNow)} {PERIOD_LABEL[period].toLowerCase()}</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            {wastePrev > 0 ? `${formatDuration(wastePrev)} in the ${period} before.` : "Nothing logged as wasted in the period before."} Log it by choosing "Wasted time" when you add a block — seeing it is the first step to cutting it.
          </p>
        </CardHeader>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Compared to the {period} before</p>
          <CardTitle className="mt-1 font-display text-xl font-semibold">What&rsquo;s shifting</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          <MovementSummary improving={movements.improving} lagging={movements.lagging} />
        </CardContent>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Last 16 weeks</p>
          <CardTitle className="mt-1 font-display text-xl font-semibold">Consistency</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">Darker means more of that day&rsquo;s target got done &mdash; a plain streak shows solid once it happened at all.</p>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          <PracticeHeatmapBoard practices={practices} activity={practiceDays} />
        </CardContent>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Storage</p>
          <CardTitle className="mt-1 font-display text-xl font-semibold">Data &amp; cleanup</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          <DataCleanupCard />
        </CardContent>
      </Card>
    </div>
  );
}

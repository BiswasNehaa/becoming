import { useMemo, useState } from "react";
import { BrainCircuit, Clock3, Flame } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { RoadmapBoard } from "@/components/learning/RoadmapBoard";
import { TopicForm } from "@/components/learning/TopicForm";
import { useCycleRestDays } from "@/hooks/useCycleRestDays";
import { useTodayId } from "@/hooks/useTodayId";
import { useCollection } from "@/lib/store";
import { LEARNING_LABELS, practiceIdsMatching, type Practice } from "@/lib/practices";
import { computeGroupStreak } from "@/lib/streaks";
import { entriesByTrackingDay, formatDuration } from "@/lib/timeMath";
import { uniqueGroups, type LearningTopic } from "@/lib/learning";
import type { TimeEntry } from "@/lib/types";

export function Learning() {
  const today = useTodayId();
  const { items: topics, setItems: setTopics, loading, ready, syncError } = useCollection<LearningTopic>("learning_topics");
  const { items: storedEntries } = useCollection<TimeEntry>("time_entries");
  const timeEntries = useMemo(() => entriesByTrackingDay(storedEntries), [storedEntries]);
  const { items: practices } = useCollection<Practice>("practices");
  const learningIds = useMemo(() => practiceIdsMatching(practices, "learning", LEARNING_LABELS), [practices]);
  const [editingTopic, setEditingTopic] = useState<LearningTopic | null>(null);

  const { protectedDays } = useCycleRestDays();
  const streak = computeGroupStreak(learningIds, timeEntries, protectedDays);
  const monthMinutes = useMemo(() => {
    const monthPrefix = today.slice(0, 7);
    return timeEntries
      .filter((e) => learningIds.includes(e.categoryId) && e.date.startsWith(monthPrefix))
      .reduce((sum, e) => sum + Math.max(0, e.endMin - e.startMin), 0);
  }, [learningIds, timeEntries, today]);

  async function saveTopic(topic: LearningTopic) {
    const saved = await setTopics((prev) => {
      const exists = prev.some((t) => t.id === topic.id);
      return exists ? prev.map((t) => (t.id === topic.id ? topic : t)) : [...prev, topic];
    });
    if (saved) setEditingTopic((current) => current?.id === topic.id ? null : current);
    return saved;
  }

  async function deleteTopic(id: string) {
    if (await setTopics((prev) => prev.filter((t) => t.id !== id))) {
      setEditingTopic((current) => current?.id === id ? null : current);
    }
  }

  return (
    <div className="subtle-rise space-y-5">
      <SyncErrorBanner error={syncError} />

      <div className="grid grid-cols-3 gap-3">
        <Card className="glass-panel rounded-2xl border-0 p-4 text-center shadow-none">
          <Clock3 className="mx-auto size-5 text-glow" />
          <p className="mt-1 font-display text-xl font-bold">{formatDuration(monthMinutes)}</p>
          <p className="text-[11px] text-muted-foreground">This month</p>
        </Card>
        <Card className="glass-panel rounded-2xl border-0 p-4 text-center shadow-none">
          <Flame className="mx-auto size-5 text-glow" />
          <p className="mt-1 font-display text-xl font-bold">{streak.current}d</p>
          <p className="text-[11px] text-muted-foreground">Learning streak</p>
        </Card>
        <Card className="glass-panel rounded-2xl border-0 p-4 text-center shadow-none">
          <BrainCircuit className="mx-auto size-5 text-glow" />
          <p className="mt-1 font-display text-xl font-bold">{topics.filter((t) => t.status === "completed").length}</p>
          <p className="text-[11px] text-muted-foreground">Topics completed</p>
        </Card>
      </div>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">{editingTopic ? "Edit topic" : "Add a topic"}</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          {ready && <TopicForm key={editingTopic?.id ?? "new"} editingTopic={editingTopic} existingGroups={uniqueGroups(topics)} onSave={saveTopic} onCancelEdit={() => setEditingTopic(null)} />}
        </CardContent>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">Roadmap</CardTitle>
          <p className="text-sm text-muted-foreground">Organized however you group it &mdash; your own topics, your own groups.</p>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : <RoadmapBoard topics={topics} onEdit={setEditingTopic} onDelete={deleteTopic} />}
        </CardContent>
      </Card>
    </div>
  );
}

import { useState } from "react";
import { Check, ClipboardCopy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { usePendingReadingSessions } from "@/hooks/usePendingReadingSessions";
import { applyCollectionChanges, type WithId } from "@/lib/collectionChanges";
import { buildChatPrompt, buildQuickLogPlan, type QuickLogPlan } from "@/lib/quickLog";
import { DEFAULT_TARGETS, type FoodEntry, type NutritionTargets, type WaterEntry } from "@/lib/nutrition";
import type { ExerciseEntry, StepsLog } from "@/lib/health";
import type { Practice } from "@/lib/practices";
import type { Book, ReadingSession } from "@/lib/reading";
import { useCollection } from "@/lib/store";
import type { TodoItem } from "@/lib/todos";
import type { TimeEntry } from "@/lib/types";

function merge<T extends WithId>(upserts: T[]) {
  return (prev: T[]) => applyCollectionChanges(prev, { upserts, removedIds: [] });
}

export function QuickLog() {
  const practices = useCollection<Practice>("practices");
  const books = useCollection<Book>("books");
  const entries = useCollection<TimeEntry>("time_entries");
  const targetDocs = useCollection<NutritionTargets>("nutrition_targets");
  const food = useCollection<FoodEntry>("food_entries");
  const steps = useCollection<StepsLog>("steps_logs");
  const exercise = useCollection<ExerciseEntry>("exercise_entries");
  const water = useCollection<WaterEntry>("water_entries");
  const todos = useCollection<TodoItem>("todos");
  const sessions = useCollection<ReadingSession>("reading_sessions");
  const { keepPending, clearPending } = usePendingReadingSessions();
  const collections = [practices, books, entries, targetDocs, food, steps, exercise, water, todos, sessions];
  const ready = collections.every((collection) => collection.ready);

  const [text, setText] = useState("");
  const [plan, setPlan] = useState<QuickLogPlan | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const targets = { ...DEFAULT_TARGETS, ...targetDocs.items[0] };

  async function copyPrompt() {
    await navigator.clipboard.writeText(buildChatPrompt(practices.items, books.items, targets));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function preview() {
    if (!ready || saving) return;
    setSaved(false);
    setSaveFailed(false);
    setPlan(buildQuickLogPlan(text, { practices: practices.items, books: books.items, existingEntries: entries.items }));
  }

  async function save() {
    if (!ready || saving || !plan || plan.errors.length > 0) return;
    setSaving(true);
    const writes: Promise<boolean>[] = [];
    if (plan.timeEntries.length) writes.push(entries.setItems(merge(plan.timeEntries)));
    if (plan.food.length) writes.push(food.setItems(merge(plan.food)));
    if (plan.steps.length) writes.push(steps.setItems((prev) => {
      const removedIds = prev.filter((s) => plan.steps.some((n) => n.date === s.date && n.id !== s.id)).map((s) => s.id);
      return applyCollectionChanges(prev, { upserts: plan.steps, removedIds });
    }));
    if (plan.exercise.length) writes.push(exercise.setItems(merge(plan.exercise)));
    if (plan.water.length) writes.push(water.setItems(merge(plan.water)));
    if (plan.todos.length) writes.push(todos.setItems(merge(plan.todos)));
    if (plan.bookUpdates.length) {
      const booksSaved = await books.setItems((prev) =>
        prev.map((b) => {
          const u = plan.bookUpdates.find((x) => x.id === b.id);
          return u ? { ...b, currentPage: u.currentPage, status: u.status ?? b.status } : b;
        }),
      );
      writes.push(Promise.resolve(booksSaved));
      if (booksSaved && plan.sessions.length) {
        keepPending(plan.sessions);
        writes.push(sessions.setItems(merge(plan.sessions)).then((sessionsSaved) => {
          if (sessionsSaved) clearPending(plan.sessions);
          return sessionsSaved;
        }));
      }
    }
    const results = await Promise.all(writes);
    setSaving(false);
    setSaveFailed(results.some((result) => !result));
    if (results.some((result) => !result)) return;
    setSaved(true);
    setPlan(null);
    setText("");
  }

  const syncError = collections.find((collection) => collection.syncError)?.syncError ?? null;

  return (
    <div className="subtle-rise space-y-5">
      <SyncErrorBanner error={syncError} />

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">1. Tell Claude what you did</CardTitle>
          <p className="text-sm text-muted-foreground">
            Open Claude chat and paste this prompt once at the start of the conversation. Then just describe your day in your own words. It's filled in with your current streaks, books and targets, so it stays
            up to date.
          </p>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          <Button type="button" variant="outline" onClick={copyPrompt} disabled={!practices.ready || !books.ready || !targetDocs.ready}>
            {copied ? <Check className="size-4" /> : <ClipboardCopy className="size-4" />} {copied ? "Copied" : "Copy the prompt"}
          </Button>
        </CardContent>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">2. Paste Claude&rsquo;s reply here</CardTitle>
          <p className="text-sm text-muted-foreground">Nothing is saved until you check the preview and press Save.</p>
        </CardHeader>
        <CardContent className="space-y-3 p-0 pt-4">
          <Textarea value={text} onChange={(e) => { setText(e.target.value); setPlan(null); setSaved(false); }} disabled={saving || saveFailed} placeholder='{ "time": [ ... ], "food": [ ... ] }' className="min-h-40 font-mono text-xs" />
          <Button type="button" onClick={preview} disabled={!ready || saving || saveFailed || !text.trim()}>
            Preview
          </Button>
          {saved && <p className="text-sm text-sage">Saved. It&rsquo;s in your timeline, streaks and reviews now.</p>}
          {saveFailed && <p role="alert" className="text-sm text-destructive">Some items may have saved. Retry to finish without adding duplicates, or discard this preview. Already saved items will stay in your log.</p>}

          {plan && (
            <div className="space-y-3 rounded-2xl bg-accent/30 p-4">
              {plan.errors.length > 0 && (
                <ul className="space-y-1 text-sm text-destructive">
                  {plan.errors.map((e) => (
                    <li key={e}>• {e}</li>
                  ))}
                </ul>
              )}
              {plan.warnings.length > 0 && (
                <ul className="space-y-1 text-sm text-amber">
                  {plan.warnings.map((w) => (
                    <li key={w}>• {w}</li>
                  ))}
                </ul>
              )}
              {plan.summary.length > 0 && (
                <ul className="space-y-1 text-sm">
                  {plan.summary.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              )}
              {plan.errors.length === 0 && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={save} disabled={!ready || saving}>
                    {saving ? "Saving…" : saveFailed ? "Retry save" : `Save ${plan.summary.length} item${plan.summary.length === 1 ? "" : "s"}`}
                  </Button>
                  {saveFailed && (
                    <Button type="button" variant="outline" disabled={saving} onClick={() => {
                      setPlan(null);
                      setText("");
                      setSaveFailed(false);
                    }}>Discard</Button>
                  )}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

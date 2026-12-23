import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useSaveForm } from "@/hooks/useSaveForm";
import { AccountScope } from "@/hooks/useAuth";
import { diffCollection } from "@/lib/collectionChanges";
import { formatDateId } from "@/lib/dates";
import { replaceSleepSession, sleepBlocks, sleepOverlaps, sleepSessions, sleepSummary, type SleepSession } from "@/lib/sleep";
import { clearSleepDraft, keepSleepDraft, readSleepDrafts, type PendingSleepDraft, type SleepFormDraft } from "@/lib/sleepDrafts";
import { makeId, useCollection } from "@/lib/store";
import { formatClock, formatDuration, minutesToTimeString, timeStringToMinutes } from "@/lib/timeMath";
import type { TimeEntry } from "@/lib/types";

const hourFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const hours = (minutes: number) => `${hourFormat.format(minutes / 60)} h`;

function sameBlocks(a: TimeEntry[], b: TimeEntry[]) {
  const { upserts, removedIds } = diffCollection(a, b);
  return !upserts.length && !removedIds.length;
}

function formFor(wakeDay: string, session?: SleepSession) {
  return {
    wakeDay,
    bedtime: session ? minutesToTimeString(session.bedtime) : "",
    wakeTime: session ? minutesToTimeString(session.wakeTime) : "",
    note: session?.note ?? "",
  };
}

export function SleepCard({ date, isToday, targetHours, initialEditId }: {
  date: string;
  isToday: boolean;
  targetHours: number | null;
  initialEditId?: string;
}) {
  const scope = useContext(AccountScope);
  const [restored] = useState(() => {
    try {
      const pending = readSleepDrafts(localStorage, scope);
      return initialEditId ? pending.find((item) => item.id === initialEditId) : pending[0];
    } catch {
      return undefined;
    }
  });
  const { items, ready, loading, refresh, setItems, syncError } = useCollection<TimeEntry>("time_entries");
  const { save, saving } = useSaveForm();
  const id = useId();
  const card = useRef<HTMLDivElement>(null);
  const draftId = useRef<string | null>(restored?.id ?? null);
  const attempted = useRef<PendingSleepDraft["attempted"]>(restored?.attempted ?? null);
  const [editId, setEditId] = useState(initialEditId);
  const [editSnapshot, setEditSnapshot] = useState<SleepSession | undefined>(() => restored && sleepSessions(restored.original)[0]);
  const [draft, setDraft] = useState<SleepFormDraft | undefined>(restored?.form);
  const [error, setError] = useState(restored ? "Your unfinished sleep draft was restored. Review it and save again to finish." : "");
  const [overlap, setOverlap] = useState<TimeEntry[]>([]);
  const [deletePending, setDeletePending] = useState<SleepSession>();
  const sessions = useMemo(() => sleepSessions(items), [items]);
  const editing = editSnapshot ?? sessions.find((session) => session.id === editId);
  const form = draft ?? formFor(editing?.wakeDay ?? date, editing);
  const daySessions = sessions.filter((session) => session.wakeDay === date);
  const { nightMinutes, averageMinutes } = sleepSummary(sessions, date);

  useEffect(() => {
    if (initialEditId) card.current?.scrollIntoView({ block: "start" });
  }, [initialEditId]);

  function reset() {
    const sessionId = editing?.id ?? draftId.current;
    let cleared = true;
    if (sessionId) {
      try {
        clearSleepDraft(localStorage, scope, sessionId);
      } catch {
        cleared = false;
      }
    }
    // Reset the form even if the browser copy couldn't be removed; the saved
    // night is already correct.
    setEditId(undefined);
    setEditSnapshot(undefined);
    setDraft(undefined);
    setError(cleared ? "" : "Couldn’t clear the saved draft from this browser.");
    setOverlap([]);
    setDeletePending(undefined);
    draftId.current = null;
    attempted.current = null;
  }

  function persist(form: SleepFormDraft, sessionId = editing?.id ?? (draftId.current ??= makeId())) {
    try {
      keepSleepDraft(localStorage, scope, {
        id: sessionId, form, original: editing?.blocks ?? [],
        attempted: attempted.current,
      });
      return true;
    } catch {
      setError("Couldn’t keep this sleep draft in this browser. Free up browser storage before saving.");
      return false;
    }
  }

  function change(field: "bedtime" | "wakeTime" | "note", value: string) {
    const next = { ...form, [field]: value };
    setDraft(next);
    setError("");
    setOverlap([]);
    persist(next);
  }

  function saveSleep() {
    if (!form.bedtime || !form.wakeTime) {
      setError("Enter a bedtime and wake-up time.");
      return;
    }
    const sessionId = editing?.id ?? (draftId.current ??= makeId());
    const result = sleepBlocks(sessionId, form.wakeDay, timeStringToMinutes(form.bedtime), timeStringToMinutes(form.wakeTime), form.note);
    if (result.error) {
      setError(result.error);
      return;
    }
    const blocks = result.blocks;
    void save(async () => {
      setError("");
      setDraft(form);
      setEditSnapshot(editing);
      if (!persist(form, sessionId)) return false;
      const latest = await refresh();
      if (!latest) {
        setError("Couldn’t check the time log. Try saving again.");
        return false;
      }
      const current = sleepSessions(latest).find((session) => session.id === sessionId)?.blocks ?? [];
      const lastAttempt = attempted.current;
      const original = lastAttempt?.before ?? editing?.blocks ?? [];
      // A hosted retry can see the old group minus obsolete fragments if
      // the replacement request failed after deletion.
      const pending = lastAttempt && original.filter((entry) => lastAttempt.blocks.some((block) => block.id === entry.id));
      if (!sameBlocks(original, current) && !(lastAttempt && sameBlocks(lastAttempt.blocks, current)) && !(pending && sameBlocks(pending, current))) {
        setError("This sleep entry changed elsewhere. Cancel the edit and reopen the updated entry.");
        return false;
      }
      const conflicts = sleepOverlaps(latest, sessionId, blocks);
      if (conflicts.length && !sameBlocks(overlap, conflicts)) {
        setOverlap(conflicts);
        return false;
      }
      attempted.current = { before: current, blocks };
      if (!persist(form, sessionId)) return false;
      const next = replaceSleepSession(latest, sessionId, blocks);
      const changes = diffCollection(latest, next);
      const conditional = changes.upserts.length === 1 && !changes.removedIds.length;
      const saved = await setItems(() => next, conditional ? { ifUnchanged: changes.upserts[0].id } : { removeFirst: true });
      if (saved) reset();
      else {
        await refresh();
        setError("This night didn't finish saving. Save it again to fix it.");
      }
      return saved;
    });
  }

  function deleteSleep(session: SleepSession) {
    return save(async () => {
      setError("");
      const latest = await refresh();
      if (!latest) {
        setError("Couldn’t check the time log. Try deleting again.");
        return false;
      }
      const current = sleepSessions(latest).find((entry) => entry.id === session.id);
      if (current && !sameBlocks(session.blocks, current.blocks)) {
        setDeletePending(undefined);
        setError("This sleep entry changed elsewhere. Review the updated entry before deleting it.");
        return false;
      }
      const saved = await setItems((previous) => replaceSleepSession(previous, session.id, []));
      if (saved) reset();
      return saved;
    });
  }

  return (
    <Card ref={card} id="sleep" className="glass-panel scroll-mt-4 rounded-3xl border-0 p-6 shadow-none sm:p-8">
      <CardHeader className="p-0">
        <CardTitle role="heading" aria-level={2} className="font-display text-lg font-semibold">{editing ? "Edit sleep" : "Log sleep"}</CardTitle>
        <CardDescription>Wake-up day: {formatDateId(form.wakeDay, { weekday: "long", month: "short", day: "numeric", year: "numeric" })}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 p-0 pt-4">
        <SyncErrorBanner error={syncError} />
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); saveSleep(); }}>
          <div className="grid grid-cols-1 gap-3 [color-scheme:light] min-[340px]:grid-cols-2 dark:[color-scheme:dark]">
            <label className="space-y-1 text-sm" htmlFor={`${id}-bedtime`}>
              Bedtime
              <Input id={`${id}-bedtime`} type="time" className="min-w-0" required disabled={saving || !!deletePending} value={form.bedtime} onChange={(e) => change("bedtime", e.target.value)} />
            </label>
            <label className="space-y-1 text-sm" htmlFor={`${id}-wake`}>
              Wake-up time
              <Input id={`${id}-wake`} type="time" className="min-w-0" required disabled={saving || !!deletePending} value={form.wakeTime} onChange={(e) => change("wakeTime", e.target.value)} />
            </label>
          </div>
          <label className="block space-y-1 text-sm" htmlFor={`${id}-note`}>
            Sleep note (optional)
            <Input id={`${id}-note`} disabled={saving || !!deletePending} value={form.note} onChange={(e) => change("note", e.target.value)} />
          </label>
          {overlap.length > 0 && <p role="alert" className="text-sm text-muted-foreground">This overlaps sleep already in the time log. Saving will keep both entries.</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={saving || !!deletePending || (!ready && !draft)}>
              {saving ? "Working…" : overlap.length ? "Save overlapping sleep" : editing ? "Save sleep changes" : "Save sleep"}
            </Button>
            {(editing || draft) && <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={reset}>Cancel sleep draft</Button>}
          </div>
        </form>
        {error && <p role="alert" className="text-sm text-muted-foreground">{error}</p>}
        <div className="space-y-1 border-t border-line pt-3 text-sm">
          {targetHours !== null && <p>Sleep target: {hourFormat.format(targetHours)} h</p>}
          <p>{isToday ? "Last night" : "Night sleep"}: {nightMinutes === null ? "Nothing logged" : `${hours(nightMinutes)}${targetHours === null ? "" : ` / ${hourFormat.format(targetHours)} h target`}`}</p>
          <p className="text-muted-foreground">7-day average: {averageMinutes === null ? "No nights logged" : hours(averageMinutes)}</p>
        </div>
        {loading && !saving && <p className="text-sm text-muted-foreground">Loading sleep…</p>}
        {ready && daySessions.length === 0 && <p className="text-sm text-muted-foreground">No sleep logged for this wake-up day.</p>}
        {daySessions.length > 0 && (
          <ul className="divide-y divide-line">
            {daySessions.map((session) => (
              <li key={session.id} className="space-y-1 py-2 text-sm">
                <p className="font-medium">{session.nap ? "Nap" : "Night sleep"} · {formatDuration(session.minutes)}</p>
                <p className="text-muted-foreground">{formatClock(session.bedtime)}–{formatClock(session.wakeTime)}</p>
                {session.note && <p className="break-words text-muted-foreground">{session.note}</p>}
                <div className="flex flex-wrap gap-1">
                  <Button type="button" size="sm" variant="ghost" disabled={saving || !!draft || !!editing || !!deletePending} onClick={() => {
                    setError("");
                    setEditSnapshot(session);
                    document.getElementById(`${id}-bedtime`)?.focus();
                  }}>Edit sleep</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={saving || !!draft || !!editing || !!deletePending} onClick={() => {
                    setError("");
                    setDeletePending(session);
                  }}>Delete sleep</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {deletePending && (
          <div className="space-y-2 rounded-lg bg-accent p-3 text-sm">
            <p>Delete the {formatClock(deletePending.bedtime)}–{formatClock(deletePending.wakeTime)} sleep entry and all of its time blocks?</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => deleteSleep(deletePending)}>Delete all sleep blocks</Button>
              <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => setDeletePending(undefined)}>Cancel deletion</Button>
            </div>
          </div>
        )}
        {initialEditId && <Link to="/" className="text-sm text-muted-foreground underline">Back to time log</Link>}
      </CardContent>
    </Card>
  );
}

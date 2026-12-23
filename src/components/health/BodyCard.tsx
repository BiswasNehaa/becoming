import { useId, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";

import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useSaveForm } from "@/hooks/useSaveForm";
import { BODY_LIMITS, checkInDue, parseBodyDraft, trendPoints, upsertBodyLog, type BodyDraft, type BodyLog, type BodyMetric } from "@/lib/body";
import { formatDateId } from "@/lib/dates";
import { useCollection } from "@/lib/store";

const shortDate = (date: string) => formatDateId(date, { month: "short", day: "numeric" });

function emptyDraft(date: string): BodyDraft {
  return { date, weight: "", waist: "", note: "" };
}

function draftFor(log: BodyLog): BodyDraft {
  return { date: log.date, weight: log.weightKg?.toString() ?? "", waist: log.waistCm?.toString() ?? "", note: log.note ?? "" };
}

function Trend({ logs, metric }: { logs: BodyLog[]; metric: BodyMetric }) {
  const points = trendPoints(logs, metric);
  const { label, unit } = BODY_LIMITS[metric];
  if (points.length === 0) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const change = Math.round((last.value - first.value) * 10) / 10;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const path = points.map((p, i) => {
    const x = points.length === 1 ? 60 : (i / (points.length - 1)) * 116 + 2;
    const y = 30 - ((p.value - min) / span) * 26;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  return (
    <div className="min-w-0 rounded-xl bg-accent/25 p-3">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-display text-xl font-semibold">{last.value} {unit}</p>
      {points.length > 1 ? (
        <>
          <svg viewBox="0 0 120 32" className="mt-1 h-8 w-full text-primary" role="img" aria-label={`${label} trend over ${points.length} check-ins`}>
            <polyline points={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <p className="text-xs text-muted-foreground">
            {change === 0 ? "No change" : `${change > 0 ? "+" : "−"}${Math.abs(change)} ${unit}`} since {shortDate(first.date)}
          </p>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Logged {shortDate(last.date)}</p>
      )}
    </div>
  );
}

export function BodyCard({ today }: { today: string }) {
  const id = useId();
  const { items: logs, setItems, ready, loading, syncError } = useCollection<BodyLog>("body_logs");
  const { save, saving } = useSaveForm();
  const [editing, setEditing] = useState<BodyLog | null>(null);
  const [draft, setDraft] = useState<BodyDraft>(() => emptyDraft(today));
  const [error, setError] = useState("");

  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  const { due, daysSince } = checkInDue(logs, today);
  const replacing = logs.find((log) => log.date === draft.date && log.id !== editing?.id);

  function change(field: keyof BodyDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setError("");
  }

  function reset() {
    setEditing(null);
    setDraft(emptyDraft(today));
    setError("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseBodyDraft(draft, today);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    const saved = await save(() => setItems((previous) => upsertBodyLog(previous, parsed.log, editing?.id)));
    if (saved) reset();
  }

  async function remove(log: BodyLog) {
    const removed = await save(() => setItems((previous) => previous.filter((item) => item.id !== log.id)));
    if (removed && editing?.id === log.id) reset();
  }

  return (
    <Card id="body" className="glass-panel scroll-mt-4 rounded-3xl border-0 p-6 shadow-none sm:p-8">
      <CardHeader className="p-0">
        <CardTitle className="font-display text-lg font-semibold">Body</CardTitle>
        <CardDescription>Weight and waist, about once a week. Trends matter more than any single day.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 p-0 pt-4">
        <SyncErrorBanner error={syncError} />
        {ready && due && (
          <p className="rounded-xl bg-accent/40 px-3 py-2 text-sm">
            {daysSince === null ? "Add your first check-in whenever you're ready." : `It's been ${daysSince} days since your last check-in. Log one when it suits you.`}
          </p>
        )}

        {ready && (trendPoints(logs, "weightKg").length > 0 || trendPoints(logs, "waistCm").length > 0) && (
          <div className="grid grid-cols-2 gap-3">
            <Trend logs={logs} metric="weightKg" />
            <Trend logs={logs} metric="waistCm" />
          </div>
        )}

        <form onSubmit={submit} className="space-y-3">
          <fieldset disabled={saving || !ready} className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-4">
            <label htmlFor={`${id}-date`} className="col-span-2 space-y-1 text-sm sm:col-span-1">
              Date
              <Input id={`${id}-date`} type="date" required max={today} className="min-w-0 [color-scheme:light] dark:[color-scheme:dark]" value={draft.date} onChange={(e) => change("date", e.target.value)} />
            </label>
            <label htmlFor={`${id}-weight`} className="space-y-1 text-sm">
              Weight (kg)
              <Input id={`${id}-weight`} type="number" inputMode="decimal" step="0.1" min={BODY_LIMITS.weightKg.min} max={BODY_LIMITS.weightKg.max} className="min-w-0" value={draft.weight} onChange={(e) => change("weight", e.target.value)} />
            </label>
            <label htmlFor={`${id}-waist`} className="space-y-1 text-sm">
              Waist (cm)
              <Input id={`${id}-waist`} type="number" inputMode="decimal" step="0.1" min={BODY_LIMITS.waistCm.min} max={BODY_LIMITS.waistCm.max} className="min-w-0" value={draft.waist} onChange={(e) => change("waist", e.target.value)} />
            </label>
            <label htmlFor={`${id}-note`} className="col-span-2 space-y-1 text-sm sm:col-span-4">
              Note (optional)
              <Input id={`${id}-note`} value={draft.note} onChange={(e) => change("note", e.target.value)} placeholder="after breakfast, new scale…" />
            </label>
          </fieldset>
          {replacing && <p className="text-xs text-muted-foreground">There's already a check-in for {shortDate(draft.date)}. Saving replaces it.</p>}
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={saving || !ready}>{saving ? "Saving…" : editing ? "Save check-in changes" : "Save check-in"}</Button>
            {editing && <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={reset}>Cancel edit</Button>}
          </div>
        </form>

        {loading && <p className="text-sm text-muted-foreground">Loading check-ins…</p>}
        {ready && sorted.length === 0 && <p className="text-sm text-muted-foreground">No check-ins yet.</p>}
        {sorted.length > 0 && (
          <ul className="divide-y divide-line">
            {sorted.slice(0, 8).map((log) => (
              <li key={log.id} className="flex items-start gap-1 py-2">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{formatDateId(log.date, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</p>
                  <p className="text-xs text-muted-foreground">
                    {[log.weightKg === undefined ? null : `${log.weightKg} kg`, log.waistCm === undefined ? null : `${log.waistCm} cm waist`].filter(Boolean).join(" · ")}
                  </p>
                  {log.note && <p className="truncate text-xs text-muted-foreground">{log.note}</p>}
                </div>
                <Button type="button" variant="ghost" size="icon" aria-label="Edit check-in" disabled={saving} onClick={() => {
                  setEditing(log);
                  setDraft(draftFor(log));
                  setError("");
                  document.getElementById(`${id}-weight`)?.focus();
                }}>
                  <Pencil className="size-3.5" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Delete check-in" disabled={saving} onClick={() => void remove(log)}>
                  <Trash2 className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

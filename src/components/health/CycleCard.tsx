import { useId, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";

import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useSaveForm } from "@/hooks/useSaveForm";
import { cycleDayId, cycleSummary, FLOWS, isCycleEnabled, upsertCycleDay, type CycleDay, type CycleSettings, type Flow } from "@/lib/cycle";
import { formatDateId } from "@/lib/dates";
import { useCollection } from "@/lib/store";
import { cn } from "@/lib/utils";

const shortDate = (date: string) => formatDateId(date, { month: "short", day: "numeric" });
const flowLabel = (flow: Flow) => FLOWS.find((f) => f.id === flow)?.label ?? flow;

export function CycleCard({ today }: { today: string }) {
  const id = useId();
  const settings = useCollection<CycleSettings>("cycle_settings");
  const logs = useCollection<CycleDay>("cycle_days");
  const { save, saving } = useSaveForm();
  const enabled = isCycleEnabled(settings.items);

  const [date, setDate] = useState(today);
  const [flow, setFlow] = useState<Flow | undefined>();
  const [restDay, setRestDay] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState("");

  const existing = logs.items.find((d) => d.date === date);
  // Until the user changes something, show what is saved for the date.
  const shownFlow = touched ? flow : existing?.flow;
  const shownRest = touched ? restDay : !!existing?.restDay;
  const summary = cycleSummary(logs.items, today);
  const recent = [...logs.items].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);

  function pickDate(next: string) {
    setDate(next);
    setTouched(false);
    setError("");
  }

  function setToggle(enabledNext: boolean) {
    return save(() => settings.setItems((previous) => [
      ...previous.filter((item) => item.id !== "default"),
      { id: "default", enabled: enabledNext },
    ], { ifUnchanged: "default" }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) {
      setError("Choose today or an earlier date.");
      return;
    }
    const saved = await save(() => logs.setItems((previous) => upsertCycleDay(previous, { id: cycleDayId(date), date, flow: shownFlow, restDay: shownRest })));
    if (saved) {
      setTouched(false);
      setError("");
    }
  }

  return (
    <Card id="cycle" className="glass-panel scroll-mt-4 rounded-3xl border-0 p-6 shadow-none sm:p-8">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 p-0">
        <div className="min-w-0">
          <CardTitle className="font-display text-lg font-semibold">Cycle tracking</CardTitle>
          <CardDescription>
            {enabled
              ? "Log period days, and take rest days when you need them. A rest day pauses the running plan and keeps your streaks."
              : "Optional. Turn it on to log periods and take rest days that pause the running plan and keep your streaks."}
          </CardDescription>
        </div>
        <Switch
          aria-label="Cycle tracking"
          checked={enabled}
          disabled={!settings.ready || saving}
          onCheckedChange={(checked) => void setToggle(checked)}
        />
      </CardHeader>
      <CardContent className="space-y-4 p-0 pt-4">
        <SyncErrorBanner error={settings.syncError ?? logs.syncError} />
        {settings.ready && !enabled && logs.items.length > 0 && (
          <p className="text-xs text-muted-foreground">Your logged days are kept and come back when you turn it on.</p>
        )}

        {enabled && logs.ready && (
          <>
            {(summary.periodDay || summary.cycleDay || summary.nextStart) && (
              <div className="rounded-xl bg-accent/30 px-3 py-2 text-sm">
                {summary.periodDay ? <p className="font-medium">Period day {summary.periodDay}</p> : summary.cycleDay && <p className="font-medium">Cycle day {summary.cycleDay}</p>}
                {summary.nextStart && summary.averageLength && (
                  <p className="text-xs text-muted-foreground">Next period expected around {shortDate(summary.nextStart)} (average {summary.averageLength} days)</p>
                )}
              </div>
            )}

            <form onSubmit={submit} className="space-y-3">
              <fieldset disabled={saving} className="min-w-0 space-y-3">
                <label htmlFor={`${id}-date`} className="block space-y-1 text-sm">
                  Date
                  <Input id={`${id}-date`} type="date" required max={today} className="min-w-0 [color-scheme:light] dark:[color-scheme:dark]" value={date} onChange={(e) => pickDate(e.target.value)} />
                </label>
                <div role="group" aria-label="Flow" className="space-y-1">
                  <p className="text-sm">Flow</p>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[{ id: undefined, label: "None" }, ...FLOWS].map((option) => (
                      <Button
                        key={option.label}
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-pressed={shownFlow === option.id}
                        className={cn("min-w-0 px-1 text-xs", shownFlow === option.id && "border-primary bg-primary/10 text-primary")}
                        onClick={() => {
                          setFlow(option.id);
                          setRestDay(shownRest);
                          setTouched(true);
                        }}
                      >
                        {option.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <label htmlFor={`${id}-rest`} className="flex items-start gap-3 rounded-xl bg-accent/25 px-3 py-2.5 text-sm">
                  <Switch
                    id={`${id}-rest`}
                    checked={shownRest}
                    onCheckedChange={(checked) => {
                      setRestDay(checked);
                      setFlow(shownFlow);
                      setTouched(true);
                    }}
                    className="mt-0.5"
                  />
                  <span>
                    Rest day
                    <span className="block text-xs text-muted-foreground">Pauses the running plan for this day and moves later sessions back. Streaks are kept.</span>
                  </span>
                </label>
              </fieldset>
              {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
              <Button type="submit" size="sm" disabled={saving || !touched}>{saving ? "Saving…" : "Save day"}</Button>
            </form>

            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">No days logged yet.</p>
            ) : (
              <ul className="divide-y divide-line" aria-label="Logged days">
                {recent.map((day) => (
                  <li key={day.id} className="flex items-center gap-1 py-2">
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-medium">{formatDateId(day.date, { weekday: "short", month: "short", day: "numeric" })}</p>
                      <p className="text-xs text-muted-foreground">{[day.flow ? `${flowLabel(day.flow)} flow` : null, day.restDay ? "Rest day" : null].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Edit ${shortDate(day.date)}`} disabled={saving} onClick={() => pickDate(day.date)}>
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${shortDate(day.date)}`}
                      disabled={saving}
                      onClick={() => void save(() => logs.setItems((previous) => previous.filter((item) => item.id !== day.id)))}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

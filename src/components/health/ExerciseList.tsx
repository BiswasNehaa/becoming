import { Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatRunPace, isRunActivity, type ExerciseEntry } from "@/lib/health";

function RunSummary({ entry }: { entry: ExerciseEntry }) {
  if (!entry.run || !isRunActivity(entry.activity)) return null;
  const { distanceKm, effort, runIntervalMin, walkIntervalMin, repeats, source } = entry.run;
  const pace = formatRunPace(entry.durationMin, distanceKm);
  const stats = [
    distanceKm === undefined ? null : `${distanceKm} km`,
    pace,
    effort === undefined ? null : `Effort ${effort}/10`,
    typeof source === "string" && source ? `via ${source}` : null,
  ].filter(Boolean);
  const intervals = [
    runIntervalMin === undefined ? null : `${runIntervalMin} min run`,
    walkIntervalMin === undefined ? null : `${walkIntervalMin} min walk`,
    repeats === undefined ? null : `${repeats} ${repeats === 1 ? "repeat" : "repeats"}`,
  ].filter(Boolean);

  return (
    <div className="space-y-0.5 text-xs text-muted-foreground">
      {stats.length > 0 && <p>{stats.join(" · ")}</p>}
      {intervals.length > 0 && <p>{intervals.join(" · ")}</p>}
    </div>
  );
}

export function ExerciseList({
  entries,
  onEdit,
  onDelete,
}: {
  entries: ExerciseEntry[];
  onEdit: (entry: ExerciseEntry) => void;
  onDelete: (id: string) => void;
}) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing logged yet — add your first activity above.</p>;
  }

  return (
    <ul className="divide-y divide-line">
      {entries.map((entry) => (
        <li key={entry.id} className="flex items-start gap-1 py-2.5 sm:gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{entry.activity}</p>
            <p className="font-mono text-xs text-muted-foreground">{entry.durationMin}m · {Math.round(entry.caloriesBurned)} kcal</p>
            <RunSummary entry={entry} />
            {entry.notes && <p className="truncate text-xs text-muted-foreground">{entry.notes}</p>}
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Edit exercise" onClick={() => onEdit(entry)}>
            <Pencil className="size-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Delete exercise" onClick={() => onDelete(entry.id)}>
            <Trash2 className="size-3.5" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

import { Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";

import { getCategory, type Category } from "@/lib/categories";
import { formatClock, formatDuration, sortByStart } from "@/lib/timeMath";
import type { TimeEntry } from "@/lib/types";

export function EntryList({
  entries,
  categories,
  onEdit,
  onDelete,
  sleepLinks,
}: {
  entries: TimeEntry[];
  categories: Category[];
  onEdit: (entry: TimeEntry) => void;
  onDelete: (id: string) => void;
  sleepLinks?: Map<string, NonNullable<TimeEntry["sleep"]>>;
}) {
  const sorted = sortByStart(entries);

  if (sorted.length === 0) {
    return <p className="text-sm text-muted-foreground">No entries yet — add your first block of the day above.</p>;
  }

  return (
    <ul className="divide-y divide-line">
      {sorted.map((entry) => {
        const category = getCategory(entry.categoryId, categories);
        const Icon = category.icon;
        const sleep = entry.sleep ?? sleepLinks?.get(entry.id);
        return (
          <li key={entry.id} className="group flex items-center gap-2.5 py-1.5">
            <Icon className="size-3.5 shrink-0" style={{ color: category.color }} />
            <span className="w-24 shrink-0 text-[11px] tabular-nums text-muted-foreground">
              {formatClock(entry.startMin)}–{formatClock(entry.endMin)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{category.label}</p>
              {entry.note && <p className="truncate text-xs text-muted-foreground">{entry.note}</p>}
            </div>
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatDuration(entry.endMin - entry.startMin)}</span>
            {sleep ? (
              <Link to="/health#sleep" state={{ sleep }} className="shrink-0 rounded-md p-1 text-xs text-muted-foreground underline hover:text-foreground">
                Manage sleep
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  aria-label="Edit entry"
                  onClick={() => onEdit(entry)}
                  className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground"
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Delete entry"
                  onClick={() => onDelete(entry.id)}
                  className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

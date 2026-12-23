import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CATEGORIES, type Category } from "@/lib/categories";
import { DAY_START_MIN, formatDateId } from "@/lib/dates";
import { makeId } from "@/lib/store";
import { calendarDateForBlock, findOverlap, isNutritionMarker, minutesToTimeString, MINUTES_IN_DAY, splitCalendarBlock, timeStringToMinutes } from "@/lib/timeMath";
import type { TimeEntry } from "@/lib/types";

const ADD_CATEGORY = "__add_category__";

/** Where the next entry should start by default: right after whatever
 * currently ends latest today, so logging stays a continuous line
 * instead of retyping 9–10 every time. Falls back to 9am on an empty day. */
function nextStartMinutes(entries: TimeEntry[]): number {
  if (entries.length === 0) return 9 * 60;
  const latestEnd = Math.max(...entries.map((e) => e.endMin));
  return latestEnd < MINUTES_IN_DAY + DAY_START_MIN ? latestEnd : 9 * 60;
}

export function EntryForm({
  date,
  dayEntries,
  existingEntries,
  disabled,
  editingEntry,
  categories,
  onSave,
  onCancelEdit,
  onAddCategory,
}: {
  date: string;
  dayEntries: TimeEntry[];
  existingEntries: TimeEntry[];
  disabled: boolean;
  editingEntry: TimeEntry | null;
  categories: Category[];
  onSave: (blocks: TimeEntry[]) => Promise<boolean>;
  onCancelEdit: () => void;
  onAddCategory: (label: string) => Promise<Category | null>;
}) {
  const [startDraft, setStart] = useState<string | null>(null);
  const [endDraft, setEnd] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState(editingEntry?.categoryId ?? categories[0].id);
  const [note, setNote] = useState(editingEntry?.note ?? "");
  const [error, setError] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [saving, setSaving] = useState(false);
  const draftIds = useRef<{ first?: string; second?: string }>({});

  const defaultStart = editingEntry?.startMin ?? nextStartMinutes(dayEntries);
  const start = startDraft ?? minutesToTimeString(defaultStart);
  const end = endDraft ?? minutesToTimeString(editingEntry?.endMin ?? Math.min(defaultStart + 60, MINUTES_IN_DAY + DAY_START_MIN));
  const startMin = timeStringToMinutes(start);
  const clockEnd = timeStringToMinutes(end);
  const existingFullDay = editingEntry?.endMin === MINUTES_IN_DAY && startMin === 0 && clockEnd === 0;
  const endMin = existingFullDay || clockEnd < startMin ? clockEnd + MINUTES_IN_DAY : clockEnd;
  const calendarDate = calendarDateForBlock(date, startMin, endMin, editingEntry ?? undefined);

  const fixedIds = new Set(CATEGORIES.map((c) => c.id));
  const lifeCategories = categories.filter((c) => fixedIds.has(c.id));
  const yourCategories = categories.filter((c) => !fixedIds.has(c.id));

  function reset() {
    setStart(null);
    setEnd(null);
    setCategoryId(categories[0].id);
    setNote("");
    setError("");
    draftIds.current = {};
  }

  function handleCategoryChange(value: string) {
    if (value === ADD_CATEGORY) {
      setAddingCategory(true);
      return;
    }
    setCategoryId(value);
  }

  async function submitNewCategory() {
    if (disabled || saving || !newCategoryName.trim()) return;
    setSaving(true);
    const created = await onAddCategory(newCategoryName.trim());
    setSaving(false);
    if (!created) return;
    setCategoryId(created.id);
    setNewCategoryName("");
    setAddingCategory(false);
  }

  const isOther = categoryId === "other";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (disabled || saving) return;
    if (!Number.isFinite(startMin) || !Number.isFinite(clockEnd) || (clockEnd === startMin && !existingFullDay)) {
      setError("Enter two different times.");
      return;
    }
    if (isOther && !note.trim()) {
      setError("Say what it was — \"Other\" needs a note. Or use “+ Add category” to give it a real one instead.");
      return;
    }
    const blocks = splitCalendarBlock({
      ...editingEntry,
      id: editingEntry?.id ?? (draftIds.current.first ??= makeId()),
      date: calendarDate,
      startMin,
      endMin,
      categoryId,
      note: note.trim() || undefined,
    }, () => draftIds.current.second ??= makeId());
    for (const block of blocks) {
      const overlap = findOverlap(existingEntries.filter((entry) => entry.date === block.date && !isNutritionMarker(entry)), block.startMin, block.endMin, editingEntry?.id);
      if (overlap) {
        setError(`That overlaps an existing entry on ${block.date} (${minutesToTimeString(overlap.startMin)}–${minutesToTimeString(overlap.endMin)}).`);
        return;
      }
    }
    setError("");
    setSaving(true);
    if (await onSave(blocks) && !editingEntry) reset();
    setSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="block-start" className="text-[11px] uppercase tracking-wide text-muted-foreground">From</label>
          <Input id="block-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} className="w-28" required />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="block-end" className="text-[11px] uppercase tracking-wide text-muted-foreground">To</label>
          <Input id="block-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="w-28" required />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] uppercase tracking-wide text-muted-foreground">Category</label>
          <Select value={categoryId} onValueChange={handleCategoryChange}>
            <SelectTrigger className="w-44">
              <SelectValue>{categories.find((c) => c.id === categoryId)?.label}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Life</SelectLabel>
                {lifeCategories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.label}
                  </SelectItem>
                ))}
              </SelectGroup>
              {yourCategories.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Your streaks</SelectLabel>
                  {yourCategories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              <SelectSeparator />
              <SelectItem value={ADD_CATEGORY} className="text-primary">
                <Plus className="size-3.5" /> Add category
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        {addingCategory ? (
          <div className="flex flex-col gap-1">
            <label className="text-[11px] uppercase tracking-wide text-muted-foreground">New category name</label>
            <div className="flex gap-1">
              <Input
                autoFocus
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submitNewCategory();
                  }
                }}
                placeholder="e.g. Commute"
                className="w-36"
              />
              <Button type="button" size="sm" disabled={disabled || saving} onClick={submitNewCategory}>
                Add
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Cancel new category"
                onClick={() => {
                  setAddingCategory(false);
                  setNewCategoryName("");
                }}
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex min-w-40 flex-1 flex-col gap-1">
            <label className="text-[11px] uppercase tracking-wide text-muted-foreground">{isOther ? "What is it?" : "Note (optional)"}</label>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isOther ? "e.g. dentist appointment" : "what were you doing?"}
              className={isOther ? "border-primary" : undefined}
            />
          </div>
        )}
        <Button type="submit" disabled={disabled || addingCategory || saving}>
          {saving ? "Saving…" : editingEntry ? "Save changes" : "Add entry"}
        </Button>
        {editingEntry && (
          <Button type="button" variant="ghost" size="icon" aria-label="Cancel edit" onClick={onCancelEdit}>
            <X className="size-4" />
          </Button>
        )}
      </div>
      {start && (
        <p className="text-xs text-muted-foreground">
          Starts {formatDateId(calendarDate, { month: "short", day: "numeric" })} · Kolkata time.
          {end && timeStringToMinutes(end) < timeStringToMinutes(start) && " Ends after midnight."}
        </p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </form>
  );
}

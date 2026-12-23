import { useState } from "react";
import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSaveForm } from "@/hooks/useSaveForm";
import type { NutritionTargets } from "@/lib/nutrition";

export function TargetsEditor({ targets, onSave }: { targets: NutritionTargets; onSave: (t: NutritionTargets) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(targets);
  const { save, saving } = useSaveForm();

  if (!editing) {
    return (
      <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => { setDraft(targets); setEditing(true); }}>
        <Pencil className="size-3.5" /> Edit targets
      </Button>
    );
  }

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await save(() => onSave(draft))) setEditing(false);
      }}
    >
      {(
        [
          ["calories", "Calories"],
          ["proteinG", "Protein g"],
          ["carbsG", "Carbs g"],
          ["fatG", "Fat g"],
          ["fiberG", "Fiber g"],
          ["waterMl", "Water ml"],
        ] as const
      ).map(([key, label]) => (
        <div key={key} className="flex flex-col gap-1">
          <label className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</label>
          <Input
            type="number"
            disabled={saving}
            min="0"
            step="any"
            inputMode="decimal"
            value={draft[key]}
            onChange={(e) => setDraft((d) => ({ ...d, [key]: Number(e.target.value) || 0 }))}
            className="w-20"
          />
        </div>
      ))}
      <Button type="submit" size="sm" disabled={saving}>
        Save
      </Button>
      <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setEditing(false)}>
        Cancel
      </Button>
    </form>
  );
}

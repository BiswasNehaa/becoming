import { useMemo } from "react";

import { isCycleEnabled, restDayDates, type CycleDay, type CycleSettings } from "@/lib/cycle";
import { useCollection } from "@/lib/store";

/** Rest days that should pause the running plan and protect streaks: empty while cycle tracking is off. */
export function useCycleRestDays() {
  const settings = useCollection<CycleSettings>("cycle_settings");
  const days = useCollection<CycleDay>("cycle_days");
  const enabled = isCycleEnabled(settings.items);
  const dates = useMemo(() => (enabled ? restDayDates(days.items) : []), [enabled, days.items]);
  const set = useMemo(() => new Set(dates), [dates]);
  return { restDays: dates, protectedDays: set as ReadonlySet<string> };
}

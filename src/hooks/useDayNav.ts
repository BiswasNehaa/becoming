import { useCallback, useState } from "react";

import { useTodayId } from "@/hooks/useTodayId";
import { formatDateId, shiftDate } from "@/lib/dates";

/** Shared "which day am I looking at" state + prev/next/today navigation. */
export function useDayNav(initialDate?: string) {
  const today = useTodayId();
  const [selected, setSelected] = useState<string | null>(initialDate && initialDate !== today ? initialDate : null);
  const viewDate = selected ?? today;
  const goToday = useCallback(() => setSelected(null), []);

  function step(days: number) {
    const next = shiftDate(viewDate, days);
    setSelected(next === today ? null : next);
  }

  return {
    viewDate,
    today,
    isToday: viewDate === today,
    label: formatDateId(viewDate, { weekday: "long", month: "long", day: "numeric" }),
    goToday,
    goPrev: () => step(-1),
    goNext: () => step(1),
  };
}

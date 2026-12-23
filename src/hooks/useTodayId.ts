import { useSyncExternalStore } from "react";

import { calendarDateId, millisecondsToRollover, todayId } from "@/lib/dates";

function subscribeToDate(callback: () => void, calendar: boolean) {
  let timer: ReturnType<typeof setTimeout>;
  function update() {
    clearTimeout(timer);
    timer = setTimeout(update, millisecondsToRollover(new Date(), calendar));
    callback();
  }
  update();
  window.addEventListener("focus", update);
  document.addEventListener("visibilitychange", update);
  return () => {
    clearTimeout(timer);
    window.removeEventListener("focus", update);
    document.removeEventListener("visibilitychange", update);
  };
}

const subscribe = (callback: () => void) => subscribeToDate(callback, false);
const subscribeCalendar = (callback: () => void) => subscribeToDate(callback, true);

export function useTodayId(calendar = false) {
  return useSyncExternalStore(calendar ? subscribeCalendar : subscribe, calendar ? calendarDateId : todayId);
}

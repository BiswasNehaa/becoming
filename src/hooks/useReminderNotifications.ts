import { useEffect, useState } from "react";

import { kolkataClock, todayId } from "@/lib/dates";
import type { Reminder } from "@/lib/reminders";
import { readCollection } from "@/lib/store";
import { entriesByTrackingDay, minutesToTimeString } from "@/lib/timeMath";
import type { TimeEntry } from "@/lib/types";

const CHECK_INTERVAL_MS = 30_000;

/**
 * Fires a browser Notification for any due reminder — checked on an
 * interval while the app is open in a tab. This is NOT true background
 * push: without a server sending the notification, nothing fires once the
 * tab/app is fully closed. That would need a push service (VAPID keys,
 * subscriptions, a server or scheduled function to trigger it) that
 * doesn't exist yet — this covers "the app is open somewhere," which is
 * what's achievable without adding backend infrastructure.
 *
 * Reads time_entries directly from the data layer (not a prop) rather
 * than trusting whatever's in React state: this hook lives in the layout
 * shell, which mounts once and never remounts as you navigate — a plain
 * prop would go stale forever the moment you logged something on a page
 * with its own separate useCollection("time_entries") instance.
 */
export function useReminderNotifications(reminders: Reminder[], setReminders: (updater: (prev: Reminder[]) => Reminder[]) => void) {
  const [checkError, setCheckError] = useState<string | null>(null);

  useEffect(() => {
    if (reminders.length === 0) return;
    if (typeof Notification === "undefined") return;
    let active = true;
    let checking = false;

    async function check() {
      if (checking || Notification.permission !== "granted") return;
      const now = new Date();
      const { date, minute } = kolkataClock(now);
      const nowHHMM = minutesToTimeString(minute);

      const due = reminders.filter((r) => r.lastNotifiedDate !== date && nowHHMM >= r.time);
      if (due.length === 0) return;

      checking = true;
      try {
        const needsLogCheck = due.some((r) => r.onlyIfNothingLogged);
        const hasLoggedToday = needsLogCheck && entriesByTrackingDay(await readCollection<TimeEntry>("time_entries"))
          .some((e) => e.date === todayId(now));
        if (!active) return;
        setCheckError(null);
        const fired = due.filter((reminder) => !reminder.onlyIfNothingLogged || !hasLoggedToday);
        for (const reminder of fired) new Notification(reminder.label, { body: "Becoming", tag: reminder.id });
        if (fired.length) {
          const ids = new Set(fired.map((reminder) => reminder.id));
          await setReminders((prev) => prev.map((r) => (ids.has(r.id) ? { ...r, lastNotifiedDate: date } : r)));
        }
      } catch {
        if (active) setCheckError("Couldn't check the log for reminders. The app will try again.");
      } finally {
        checking = false;
      }
    }

    check();
    const id = setInterval(check, CHECK_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [reminders, setReminders]);
  return reminders.length ? checkError : null;
}

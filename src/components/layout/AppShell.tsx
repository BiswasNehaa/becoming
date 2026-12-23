import { useCallback, useState } from "react";
import { Outlet } from "react-router-dom";

import { Header } from "@/components/layout/Header";
import { MobileNav } from "@/components/layout/MobileNav";
import { Sidebar } from "@/components/layout/Sidebar";
import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { useReminderNotifications } from "@/hooks/useReminderNotifications";
import type { Reminder } from "@/lib/reminders";
import { CollectionLoadErrors, useCollection } from "@/lib/store";

export type RemindersContext = {
  reminders: Reminder[];
  setReminders: (updater: (prev: Reminder[]) => Reminder[]) => Promise<boolean>;
  remindersSyncError: string | null;
  remindersLoading: boolean;
  remindersReady: boolean;
};

export function AppShell() {
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});
  const reportLoadError = useCallback((key: string, error: string | null) => {
    setLoadErrors((previous) => {
      const next = { ...previous };
      if (error) next[key] = error;
      else delete next[key];
      return next;
    });
  }, []);
  return (
    <CollectionLoadErrors.Provider value={reportLoadError}>
      <AppLayout loadError={[...new Set(Object.values(loadErrors))].join(" ")} />
    </CollectionLoadErrors.Provider>
  );
}

function AppLayout({ loadError }: { loadError: string }) {
  // Owned here (not re-fetched in Reminders.tsx) so the same reminder list
  // that the notification checker below is watching is also what the page
  // edits — two separate useCollection("reminders") calls would each keep
  // their own copy, and an edit on the page would never reach the checker
  // until a full reload.
  const { items: reminders, setItems: setReminders, loading: remindersLoading, ready: remindersReady, syncError: remindersSyncError } = useCollection<Reminder>("reminders");
  const reminderCheckError = useReminderNotifications(reminders, setReminders);

  return (
    <div className="ambient-field min-h-screen overflow-x-hidden bg-paper text-foreground">
      <div className="relative z-10 flex min-h-screen">
        <Sidebar />
        <main className="min-w-0 flex-1 px-4 pb-24 pt-5 sm:px-7 lg:px-9 lg:pb-10 lg:pt-8">
          <Header />
          {loadError && <div className="mb-4"><SyncErrorBanner error={`${loadError} Reload to try again.`} /></div>}
          {reminderCheckError && <div className="mb-4"><SyncErrorBanner error={reminderCheckError} /></div>}
          <Outlet context={{ reminders, setReminders, remindersSyncError, remindersLoading, remindersReady } satisfies RemindersContext} />
        </main>
      </div>
      <MobileNav />
    </div>
  );
}

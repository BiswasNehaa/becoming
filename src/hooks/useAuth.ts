import { createContext, useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { isResetPasswordPath } from "@/lib/passwords";
import { supabase } from "@/lib/supabaseClient";

export const AccountScope = createContext("local");

function landedFromResetLink() {
  return typeof window !== "undefined" && isResetPasswordPath(window.location.pathname);
}

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(supabase !== null);
  const [recovering, setRecovering] = useState(landedFromResetLink);
  const [expiredLink, setExpiredLink] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session && landedFromResetLink()) {
        // A reset link with no valid session can't set a password: leave the
        // reset path so a normal sign-in goes straight into the app.
        window.history.replaceState(null, "", "/");
        setRecovering(false);
        setExpiredLink(true);
      }
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  /** Leave the reset-password screen and continue into the app. */
  const finishRecovery = useCallback(() => {
    if (isResetPasswordPath(window.location.pathname)) window.history.replaceState(null, "", "/");
    setRecovering(false);
  }, []);

  return {
    session,
    user: session?.user ?? null,
    loading,
    recovering,
    expiredLink,
    finishRecovery,
    signOut: () => supabase?.auth.signOut(),
  };
}

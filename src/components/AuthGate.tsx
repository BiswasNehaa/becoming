import type { ReactNode } from "react";

import { Login } from "@/pages/Login";
import { ResetPassword } from "@/pages/ResetPassword";
import { AccountScope, useAuth } from "@/hooks/useAuth";
import { isHosted } from "@/lib/supabaseClient";

const EXPIRED_LINK = "This reset link has expired or was already used. Request a new one below.";

/** Passes children through untouched in local-only mode; requires a signed-in
 * Supabase session once VITE_SUPABASE_URL/ANON_KEY are configured. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { session, loading, recovering, expiredLink, finishRecovery } = useAuth();

  if (!isHosted) return <>{children}</>;
  if (loading) return null;
  if (recovering && session) return <ResetPassword onDone={finishRecovery} />;
  if (!session) return <Login notice={expiredLink ? EXPIRED_LINK : undefined} />;
  return <AccountScope.Provider key={session.user.id} value={session.user.id}>{children}</AccountScope.Provider>;
}

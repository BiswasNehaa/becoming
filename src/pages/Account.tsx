import { useId, useState } from "react";
import { LogOut } from "lucide-react";

import { StatusText } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { MIN_PASSWORD_LENGTH, newPasswordProblem } from "@/lib/passwords";
import { isHosted, supabase } from "@/lib/supabaseClient";

type Status = { kind: "error" | "info"; text: string } | null;

export function Account() {
  const id = useId();
  const { user, signOut } = useAuth();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [status, setStatus] = useState<Status>(null);
  const [submitting, setSubmitting] = useState(false);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !user?.email) return;
    const problem = newPasswordProblem(password, confirmation, current);
    if (problem) {
      setStatus({ kind: "error", text: problem });
      return;
    }
    setSubmitting(true);
    setStatus(null);
    // Confirm the current password first so an unlocked phone can't be used
    // to take over the account.
    const check = await supabase.auth.signInWithPassword({ email: user.email, password: current });
    if (check.error) {
      setSubmitting(false);
      setStatus({ kind: "error", text: "Your current password is incorrect." });
      return;
    }
    const { error } = await supabase.auth.updateUser({ password });
    setSubmitting(false);
    if (error) {
      setStatus({ kind: "error", text: `Couldn't change the password. ${error.message}` });
      return;
    }
    setCurrent("");
    setPassword("");
    setConfirmation("");
    setStatus({ kind: "info", text: "Password changed. Use the new one next time you sign in." });
  }

  if (!isHosted) {
    return (
      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">Account</CardTitle>
          <CardDescription>This copy stores data on this computer only, so there is no account or password.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="subtle-rise space-y-5">
      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">Signed in</CardTitle>
          <CardDescription className="break-all">{user?.email}</CardDescription>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => void signOut()}>
            <LogOut className="size-3.5" /> Sign out
          </Button>
        </CardContent>
      </Card>

      <Card className="glass-panel rounded-3xl border-0 p-6 shadow-none sm:p-8">
        <CardHeader className="p-0">
          <CardTitle className="font-display text-lg font-semibold">Change password</CardTitle>
          <CardDescription>Use at least {MIN_PASSWORD_LENGTH} characters.</CardDescription>
        </CardHeader>
        <CardContent className="p-0 pt-4">
          <form onSubmit={changePassword} className="max-w-sm space-y-3">
            <label htmlFor={`${id}-current`} className="block space-y-1 text-sm">
              Current password
              <Input id={`${id}-current`} type="password" required autoComplete="current-password" value={current} disabled={submitting} onChange={(e) => setCurrent(e.target.value)} />
            </label>
            <label htmlFor={`${id}-new`} className="block space-y-1 text-sm">
              New password
              <Input id={`${id}-new`} type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" value={password} disabled={submitting} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label htmlFor={`${id}-confirm`} className="block space-y-1 text-sm">
              Repeat new password
              <Input id={`${id}-confirm`} type="password" required autoComplete="new-password" value={confirmation} disabled={submitting} onChange={(e) => setConfirmation(e.target.value)} />
            </label>
            <StatusText status={status} />
            <Button type="submit" size="sm" disabled={submitting}>{submitting ? "Saving…" : "Change password"}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

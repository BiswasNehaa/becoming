import { useId, useState } from "react";

import { AuthCard, FieldLabel, StatusText } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MIN_PASSWORD_LENGTH, newPasswordProblem } from "@/lib/passwords";
import { supabase } from "@/lib/supabaseClient";

/** Shown after following a password-reset email link. */
export function ResetPassword({ onDone }: { onDone: () => void }) {
  const id = useId();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [status, setStatus] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const problem = newPasswordProblem(password, confirmation);
    if (problem) {
      setStatus({ kind: "error", text: problem });
      return;
    }
    setSubmitting(true);
    setStatus(null);
    const { error } = await supabase.auth.updateUser({ password });
    setSubmitting(false);
    if (error) {
      setStatus({ kind: "error", text: `Couldn't save the new password. ${error.message}` });
      return;
    }
    onDone();
  }

  return (
    <AuthCard title="Choose a new password" description={`Use at least ${MIN_PASSWORD_LENGTH} characters.`}>
      <form onSubmit={handleSubmit} className="mt-6 space-y-3">
        <div>
          <FieldLabel htmlFor={`${id}-new`}>New password</FieldLabel>
          <Input id={`${id}-new`} type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div>
          <FieldLabel htmlFor={`${id}-confirm`}>Repeat new password</FieldLabel>
          <Input id={`${id}-confirm`} type="password" required autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
        </div>
        <StatusText status={status} />
        <Button type="submit" className="w-full" disabled={submitting}>{submitting ? "Saving…" : "Save new password"}</Button>
      </form>
    </AuthCard>
  );
}

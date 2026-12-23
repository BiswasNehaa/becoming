import { useId, useState } from "react";

import { AuthCard, FieldLabel, StatusText } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resetPasswordRedirect } from "@/lib/passwords";
import { supabase } from "@/lib/supabaseClient";

type Status = { kind: "error" | "info"; text: string } | null;

/** Sign-in only: accounts are created by the owner in the Supabase dashboard. */
export function Login({ notice }: { notice?: string }) {
  const id = useId();
  const [mode, setMode] = useState<"signin" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<Status>(notice ? { kind: "error", text: notice } : null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSubmitting(true);
    setStatus(null);
    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: resetPasswordRedirect(window.location.origin) });
      setSubmitting(false);
      // Same message whether or not the address has an account.
      setStatus(error
        ? { kind: "error", text: `Couldn't send the reset email. ${error.message}` }
        : { kind: "info", text: "If that email has an account, a reset link is on its way. Check your inbox and spam folder." });
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setSubmitting(false);
    if (error) setStatus({ kind: "error", text: error.message });
  }

  function switchMode(next: "signin" | "forgot") {
    setMode(next);
    setPassword("");
    setStatus(null);
  }

  return (
    <AuthCard
      title={mode === "signin" ? "Sign in" : "Reset your password"}
      description={mode === "signin" ? "Your data is private to your own account." : "Enter your email and we'll send you a link to choose a new password."}
    >
      <form onSubmit={handleSubmit} className="mt-6 space-y-3">
        <div>
          <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
          <Input id={`${id}-email`} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {mode === "signin" && (
          <div>
            <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
            <Input id={`${id}-password`} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
        )}
        <StatusText status={status} />
        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? "Please wait…" : mode === "signin" ? "Sign in" : "Send reset link"}
        </Button>
      </form>

      <button
        type="button"
        className="mt-5 text-xs text-muted-foreground underline-offset-4 hover:underline"
        onClick={() => switchMode(mode === "signin" ? "forgot" : "signin")}
      >
        {mode === "signin" ? "Forgot password?" : "Back to sign in"}
      </button>
      <p className="mt-3 text-[11px] text-muted-foreground">Accounts are by invitation. Ask the owner if you need one.</p>
    </AuthCard>
  );
}

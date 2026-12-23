import type { ReactNode } from "react";

/** The centred card used by the sign-in and reset-password screens. */
export function AuthCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="ambient-field flex min-h-screen items-center justify-center bg-paper p-6 text-foreground">
      <div className="glass-panel w-full max-w-sm rounded-3xl p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="rainbow-bar grid size-9 place-items-center rounded-xl font-display text-sm font-bold text-glow-foreground shadow-lg">B</div>
          <div>
            <p className="font-display font-semibold leading-none">Becoming</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Personal growth, logged daily</p>
          </div>
        </div>
        <h1 className="font-display text-xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        {children}
      </div>
    </div>
  );
}

export function FieldLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return <label htmlFor={htmlFor} className="mb-1 block text-[11px] uppercase tracking-wide text-muted-foreground">{children}</label>;
}

export function StatusText({ status }: { status: { kind: "error" | "info"; text: string } | null }) {
  if (!status) return null;
  return (
    <p role={status.kind === "error" ? "alert" : "status"} className={status.kind === "error" ? "text-xs text-destructive" : "text-xs text-sage"}>
      {status.text}
    </p>
  );
}

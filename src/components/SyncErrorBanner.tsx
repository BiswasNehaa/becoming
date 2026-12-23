import { AlertTriangle } from "lucide-react";

export function SyncErrorBanner({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
      <AlertTriangle className="size-4 shrink-0" />
      <span>{error}</span>
    </div>
  );
}

import { useState } from "react";
import { Download } from "lucide-react";

import { SyncErrorBanner } from "@/components/SyncErrorBanner";
import { Button } from "@/components/ui/button";
import { calendarDateId } from "@/lib/dates";
import { loadAllRecords } from "@/lib/exportData";
import { toCsvExport, toJsonExport } from "@/lib/exportFormat";
import { errorDetail } from "@/lib/store";

type Format = "json" | "csv";

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DataExportCard() {
  const [busy, setBusy] = useState<Format | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function exportAs(format: Format) {
    if (busy) return;
    setBusy(format);
    setError(null);
    setDone(null);
    try {
      const records = await loadAllRecords();
      const now = new Date();
      const name = `becoming-export-${calendarDateId(now)}.${format}`;
      if (format === "json") download(name, "application/json", toJsonExport(records, now.toISOString()));
      // The byte-order mark lets Excel read emoji and other non-English text correctly.
      else download(name, "text/csv;charset=utf-8", `\uFEFF${toCsvExport(records)}`);
      setDone(`Downloaded ${records.length} ${records.length === 1 ? "record" : "records"} as ${format.toUpperCase()}.`);
    } catch (err) {
      setError(`Couldn't export your data. ${errorDetail(err)}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Everything you log is kept, with no automatic cleanup. Download a full copy whenever you like: JSON keeps every detail, CSV opens in a spreadsheet.
      </p>
      <SyncErrorBanner error={error} />
      {done && <p role="status" className="text-sm text-sage">{done}</p>}
      <div className="flex flex-wrap gap-2">
        {(["json", "csv"] as const).map((format) => (
          <Button key={format} type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void exportAs(format)}>
            <Download className="size-3.5" /> {busy === format ? "Preparing…" : `Download ${format.toUpperCase()}`}
          </Button>
        ))}
      </div>
    </div>
  );
}

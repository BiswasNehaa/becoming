import { PracticeHeatmap } from "@/components/analysis/PracticeHeatmap";
import { buildPracticeHeatmap } from "@/lib/heatmap";
import type { PracticeDays } from "@/lib/practiceActivity";
import type { Practice } from "@/lib/practices";

const WEEKS = 16;

export function PracticeHeatmapBoard({ practices, activity }: { practices: Practice[]; activity: PracticeDays }) {
  if (practices.length === 0) {
    return <p className="text-sm text-muted-foreground">Add a streak to see its heatmap here.</p>;
  }

  return (
    <div className="space-y-3">
      {practices.map((p) => (
        <PracticeHeatmap key={p.id} practice={p} columns={buildPracticeHeatmap(p, activity, WEEKS * 7)} />
      ))}
    </div>
  );
}

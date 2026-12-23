export type Mood = "difficult" | "normal" | "good" | "excellent";

export const MOODS: { id: Mood; label: string; emoji: string }[] = [
  { id: "difficult", label: "Difficult", emoji: "😞" },
  { id: "normal", label: "Normal", emoji: "😐" },
  { id: "good", label: "Good", emoji: "🙂" },
  { id: "excellent", label: "Excellent", emoji: "🔥" },
];

export const PRODUCTIVITY_LEVELS: { value: number; label: string }[] = [
  { value: 1, label: "Barely" },
  { value: 2, label: "Slow" },
  { value: 3, label: "Okay" },
  { value: 4, label: "Productive" },
  { value: 5, label: "Very productive" },
];

export const ENERGY_LEVELS: { value: number; label: string }[] = [
  { value: 1, label: "Drained" },
  { value: 2, label: "Low" },
  { value: 3, label: "Steady" },
  { value: 4, label: "Good" },
  { value: 5, label: "Charged" },
];

export type CheckId = "learned" | "read" | "hobby" | "exercise" | "ateWell" | "avoidedScrolling" | "sleptEnough";

export const CHECK_ITEMS: { id: CheckId; label: string }[] = [
  { id: "learned", label: "I learned today" },
  { id: "read", label: "I read" },
  { id: "hobby", label: "I practiced a hobby" },
  { id: "exercise", label: "I moved my body" },
  { id: "ateWell", label: "I ate reasonably well" },
  { id: "avoidedScrolling", label: "I avoided excessive scrolling" },
  { id: "sleptEnough", label: "I slept enough" },
];

export type DailyReflection = {
  id: string;
  date: string;
  mood: Mood | null;
  /** How productive the day felt, 1-5 — optional so older reflections stay valid. */
  productivity?: number | null;
  /** Energy through the day, 1-5. Optional, like productivity. */
  energy?: number | null;
  checks: Partial<Record<CheckId, boolean>>;
  learned: string;
  improveTomorrow: string;
};

export function emptyReflection(date: string): DailyReflection {
  return { id: date, date, mood: null, productivity: null, energy: null, checks: {}, learned: "", improveTomorrow: "" };
}

/** True once anything at all has been recorded for the day. */
export function hasReflectionContent(r: DailyReflection | undefined): boolean {
  return !!r && (r.mood !== null || !!r.productivity || !!r.energy || Object.values(r.checks).some(Boolean) || !!r.learned || !!r.improveTomorrow);
}

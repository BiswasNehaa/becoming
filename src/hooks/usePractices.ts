import { paletteColor, type Practice, type PracticeIconKey } from "@/lib/practices";
import { makeId, useCollection } from "@/lib/store";

/**
 * A person's own list of streak-worthy practices. Starts genuinely empty —
 * no pre-picked hobbies, since this app is for anyone and what's worth a
 * streak (guitar, DSA, running, whatever) is entirely personal. Each
 * account only ever has what they themselves added.
 */
export function usePractices() {
  const { items: practices, setItems, ready, syncError } = useCollection<Practice>("practices");

  async function addPractice(label: string, icon: PracticeIconKey, options: Pick<Practice, "targetMinutes" | "nutritionLinked" | "isFocus"> = {}) {
    const next: Practice = { id: makeId(), label, icon, color: paletteColor(practices.length), ...options };
    return await setItems((prev) => [...prev, next]) ? next : null;
  }

  function removePractice(id: string) {
    setItems((prev) => prev.filter((p) => p.id !== id));
  }

  function updatePractice(id: string, changes: Partial<Omit<Practice, "id">>) {
    return setItems((prev) => prev.map((p) => (p.id === id ? { ...p, ...changes } : p)));
  }

  return { practices, addPractice, removePractice, updatePractice, ready, syncError };
}

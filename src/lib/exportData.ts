import { collectPages } from "@/lib/collectionChanges";
import type { ExportRecord } from "@/lib/exportFormat";
import { loadCollection } from "@/lib/store";
import { supabase } from "@/lib/supabaseClient";

const PAGE_SIZE = 1000;

/** Every record the signed-in person has, in every collection, read in pages. */
export async function loadAllRecords(): Promise<ExportRecord[]> {
  if (!supabase) {
    const res = await fetch("/api/collections");
    if (!res.ok) throw new Error(`Couldn't list your data (${res.status}).`);
    const names = await res.json() as unknown;
    if (!Array.isArray(names) || !names.every((name) => typeof name === "string")) throw new Error("Invalid collection list.");
    const records: ExportRecord[] = [];
    for (const collection of [...names].sort()) {
      const { items } = await loadCollection<{ id: string }>(collection);
      records.push(...items.map((data) => ({ collection, id: data.id, data })));
    }
    return records;
  }

  const client = supabase;
  const { data: session, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  const owner = session.session?.user.id;
  if (!owner) throw new Error("Your session expired — sign in again.");
  const quote = (value: string) => `"${value.replace(/["\\]/g, "\\$&")}"`;
  return collectPages<ExportRecord>(async (last) => {
    let query = client.from("records").select("collection,id,data").eq("user_id", owner).order("collection").order("id").limit(PAGE_SIZE);
    if (last) query = query.or(`collection.gt.${quote(last.collection)},and(collection.eq.${quote(last.collection)},id.gt.${quote(last.id)})`);
    const { data, error } = await query;
    if (error) throw error;
    if (!data) throw new Error("No data received.");
    return data as ExportRecord[];
  });
}

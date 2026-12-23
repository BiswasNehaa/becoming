/**
 * A block on a Kolkata calendar date, with minute offsets from midnight.
 * `endMin` is exclusive; 1440 means midnight ending that calendar date.
 */
export type TimeEntry = {
  id: string;
  date: string;
  startMin: number;
  endMin: number;
  categoryId: string;
  note?: string;
  sleep?: { groupId: string; wakeDay: string };
};

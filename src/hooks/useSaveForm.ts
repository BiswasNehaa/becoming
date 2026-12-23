import { useRef, useState } from "react";

/** Keep a form's draft in place while its write is pending or unsuccessful. */
export function useSaveForm() {
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  async function save(write: () => Promise<boolean>): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setSaving(true);
    try {
      return await write();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return { save, saving };
}

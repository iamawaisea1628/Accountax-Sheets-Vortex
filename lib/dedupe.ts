// Duplicate protection for CSV imports.
//
// Two rows are "the same entry" when they share date, account, customer, amount,
// status, office and shift (case and extra spaces ignored). A file can legitimately
// hold identical rows (same customer, same amount, same day), so we count copies:
// if the sheet already has 2 such entries and the file has 3, only the 3rd is new.
//
// Stripe rows also carry an order number, which is added to the key when present
// (Chime keys are unchanged, so earlier Chime imports still match).
//
// Each imported row also gets a fingerprint (import_fp) that the database keeps
// unique, so even a double click or two people importing at once cannot double it.

export type DedupeFields = {
  entry_date: string;
  account_name: string;
  customer_name: string | null;
  amount: number | string;
  status: string;
  office: string | null;
  shift: string | null;
  order_number?: string | null;
};

const norm = (v: string | null | undefined) => String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export function entryKey(r: DedupeFields) {
  const base = [r.entry_date, norm(r.account_name), norm(r.customer_name), Number(r.amount).toFixed(2), norm(r.status), norm(r.office), norm(r.shift)].join("|");
  const order = norm(r.order_number);
  return order ? `${base}|order:${order}` : base;
}

export type Marked<T> = T & { key: string; copy: number; existing: boolean };

/** Flags rows of `incoming` that are already covered by `existing` rows. */
export function markExisting<T extends DedupeFields>(incoming: T[], existing: DedupeFields[]): Marked<T>[] {
  const have = new Map<string, number>();
  for (const e of existing) { const k = entryKey(e); have.set(k, (have.get(k) ?? 0) + 1); }
  const seen = new Map<string, number>();
  return incoming.map((r) => {
    const key = entryKey(r);
    const copy = (seen.get(key) ?? 0) + 1;
    seen.set(key, copy);
    return { ...r, key, copy, existing: copy <= (have.get(key) ?? 0) };
  });
}

/** Stable fingerprint for the n-th copy of a row in a sheet type. */
export async function fingerprint(type: string, key: string, copy: number) {
  const bytes = new TextEncoder().encode(`${type}|${key}|#${copy}`);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

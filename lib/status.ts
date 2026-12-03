// Statuses (Deposit, Redeem, Opening, ...) live in the Lists page, one list per method.
// Each status has a fixed "kind". The formulas (Shift closing, Summaries, Balances) only look
// at the kind, never at the name, so an admin can rename a status or add a new one and the
// numbers still land in the right column.

export type StatusKind =
  | "opening" | "deposit" | "redeem" | "withdraw" | "transfer_in" | "transfer_out"
  | "ads" | "other" | "written_off" | "outdoor_in" | "outdoor_out" | "none";

/** Kinds in the order shown in the "Counts As" dropdown, with the column each one feeds. */
export const KINDS: { kind: StatusKind; label: string }[] = [
  { kind: "deposit", label: "Deposit (+)" },
  { kind: "redeem", label: "Redeem (−)" },
  { kind: "opening", label: "Opening (+)" },
  { kind: "withdraw", label: "Withdraw (−)" },
  { kind: "transfer_in", label: "Transfer In (+)" },
  { kind: "transfer_out", label: "Transfer Out (−)" },
  { kind: "ads", label: "Ads (−)" },
  { kind: "other", label: "Other Transaction (−)" },
  { kind: "written_off", label: "Written Off (−)" },
  { kind: "outdoor_in", label: "Outdoor In (+)" },
  { kind: "outdoor_out", label: "Outdoor Out (−)" },
  { kind: "none", label: "Not Counted" },
];
export const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.kind, k.label])) as Record<StatusKind, string>;
export const isKind = (k: string): k is StatusKind => KINDS.some((x) => x.kind === k);

/** The statuses every method starts with (also the fallback before the statuses table exists). */
export const DEFAULT_STATUSES: { name: string; kind: StatusKind }[] = [
  { name: "Deposit", kind: "deposit" }, { name: "Redeem", kind: "redeem" }, { name: "Opening", kind: "opening" },
  { name: "Withdraw", kind: "withdraw" }, { name: "Transfer In", kind: "transfer_in" }, { name: "Transfer Out", kind: "transfer_out" },
  { name: "Ads", kind: "ads" }, { name: "Other Transaction", kind: "other" }, { name: "Written Off", kind: "written_off" },
  { name: "Outdoor In", kind: "outdoor_in" }, { name: "Outdoor Out", kind: "outdoor_out" },
];

export type StatusDef = { name: string; kind: StatusKind; method?: string | null; active?: boolean };
export type KindOf = (name: string, method?: string | null) => StatusKind;

const norm = (s: string) => s.trim().toLowerCase();
const BUILT_IN = new Map<string, StatusKind>([...DEFAULT_STATUSES.map((d) => [norm(d.name), d.kind] as const), ["other", "other"]]);

/**
 * Name -> kind lookup. A status saved for the entry's method wins, then one with the same
 * name on another method, then the built-in names. Anything unknown counts nowhere.
 */
export function makeKindOf(defs: StatusDef[]): KindOf {
  const byMethod = new Map<string, StatusKind>();
  const any = new Map<string, StatusKind>();
  for (const d of defs) {
    const n = norm(d.name);
    if (d.method) byMethod.set(`${d.method}|${n}`, d.kind);
    if (!any.has(n)) any.set(n, d.kind);
  }
  return (name, method) => {
    const n = norm(name ?? "");
    return (method && byMethod.get(`${method}|${n}`)) || any.get(n) || BUILT_IN.get(n) || "none";
  };
}
export const defaultKindOf = makeKindOf([]);

const IN: StatusKind[] = ["deposit", "opening", "transfer_in", "outdoor_in"];
const OUT: StatusKind[] = ["redeem", "withdraw", "transfer_out", "ads", "other", "written_off", "outdoor_out"];
/** Text colour for an amount: green for money in, red for money out. */
export const kindTone = (k: StatusKind) => (k === "opening" ? "text-ink" : IN.includes(k) ? "text-brand-dark" : OUT.includes(k) ? "text-danger" : "text-ink");
/** Pill colours for the Status column. */
export const kindPill = (k: StatusKind) =>
  k === "deposit" ? "bg-brand-soft text-brand-dark" : k === "redeem" ? "bg-danger/10 text-danger" : k === "opening" ? "bg-ink/10 text-ink" : "bg-gold/15 text-[#8a5f0a]";

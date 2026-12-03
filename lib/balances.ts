// Balance tab of the Chime and Stripe sheets: per office, Deposit and Redeem, and Balance = Deposit - Redeem.
import { r2 } from "./closing";
import { defaultKindOf, type KindOf } from "./status";

export type BalanceRow = { office: string; deposit: number; redeem: number; balance: number };
type In = { office: string | null; status: string; amount: number | string; method?: string | null };

export const NO_OFFICE = "(No office)";

/** Totals per office. Every listed office gets a row (zero if unused); offices only found in entries are added after them. */
export function officeBalances(entries: In[], listed: string[], kindOf: KindOf = defaultKindOf) {
  const m = new Map<string, { deposit: number; redeem: number }>();
  for (const o of listed) if (!m.has(o)) m.set(o, { deposit: 0, redeem: 0 });
  for (const e of entries) {
    const kind = kindOf(e.status, e.method);
    if (kind !== "deposit" && kind !== "redeem") continue;
    const k = e.office?.trim() || NO_OFFICE;
    if (!m.has(k)) m.set(k, { deposit: 0, redeem: 0 });
    const t = m.get(k)!;
    if (kind === "deposit") t.deposit += Number(e.amount); else t.redeem += Number(e.amount);
  }
  const rows: BalanceRow[] = Array.from(m.entries()).map(([office, t]) => ({
    office, deposit: r2(t.deposit), redeem: r2(t.redeem), balance: r2(t.deposit - t.redeem),
  }));
  const total = rows.reduce((a, r) => ({ deposit: r2(a.deposit + r.deposit), redeem: r2(a.redeem + r.redeem), balance: r2(a.balance + r.balance) }), { deposit: 0, redeem: 0, balance: 0 });
  return { rows, total };
}

/** First and last day (YYYY-MM-DD) of a YYYY-MM month. */
export function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

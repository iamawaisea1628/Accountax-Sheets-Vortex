// Service commission. Each service has a Deposit % and a Redeem % for every method it works on
// (Chime and Stripe can differ). The service earns Deposits × Deposit % minus Redeems × Redeem %.
// What it can withdraw is that earning minus every withdrawal it has requested that was not rejected
// (a part-paid request keeps its unpaid rest locked until it is paid).
import type { ServiceStat } from "./types";

export type Rates = { deposit: number; redeem: number };

export function rateFor(s: Pick<ServiceStat, "chime_deposit_pct" | "chime_redeem_pct" | "stripe_deposit_pct" | "stripe_redeem_pct">, method: string): Rates {
  return method === "stripe"
    ? { deposit: Number(s.stripe_deposit_pct) || 0, redeem: Number(s.stripe_redeem_pct) || 0 }
    : { deposit: Number(s.chime_deposit_pct) || 0, redeem: Number(s.chime_redeem_pct) || 0 };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Earning from a set of approved Deposit and Redeem amounts at one method's rates. */
export function earning(deposits: number, redeems: number, rates: Rates) {
  return r2((deposits * rates.deposit) / 100 - (redeems * rates.redeem) / 100);
}

/** What a withdrawal still owes after part payments. */
export const remaining = (amount: number, paid: number | null | undefined) => r2(Math.max(0, Number(amount) - Number(paid ?? 0)));

/** Status after paying `pay` on a request of `amount` with `paid` already paid. */
export function payStatus(amount: number, paid: number, pay: number): "partial" | "paid" {
  return remaining(amount, paid + pay) === 0 ? "paid" : "partial";
}

export const ratesText = (methods: string[], s: Parameters<typeof rateFor>[0]) =>
  (methods.length ? methods : ["chime"]).map((m) => {
    const r = rateFor(s, m);
    return `${m === "stripe" ? "Stripe" : "Chime"}: Deposit ${r.deposit}% · Redeem ${r.redeem}%`;
  }).join("  |  ");

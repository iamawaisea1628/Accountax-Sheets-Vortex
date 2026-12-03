import type { Method } from "./method";

export type Role = "admin" | "manager" | "service";
/** methods: which payment methods (Chime, Stripe) this person may open. Empty or missing means Chime only. */
export type Profile = { id: string; full_name: string; email: string | null; role: Role; service_id: number | null; methods?: string[] | null };
export type EntryType = "main" | "service";

export type Entry = {
  id: number;
  method: Method;
  entry_date: string;
  entry_type: EntryType;
  account_name: string;
  customer_name: string | null;
  amount: number;
  status: string;
  office: string | null;
  shift: string | null;
  manager_id: string | null;
  manager_name: string | null;
  grp: string | null;
  remarks: string | null;
  /** Not used any more (the Stripe Account Name is the account type). */
  account_type: string | null;
  /** Stripe sheet only: the payment's order number, e.g. pi_3Ui… */
  order_number: string | null;
};

// Statuses are managed on the Lists page (see lib/status.ts).

/** One row of service_summary(): a service's settings and its running totals (all methods together). */
export type ServiceStat = {
  service_id: number; name: string; office: string; methods: string[]; allowed_accounts: number[] | null;
  chime_deposit_pct: number; chime_redeem_pct: number; stripe_deposit_pct: number; stripe_redeem_pct: number;
  deposits: number; redeems: number; earned: number; requested: number; paid_out: number; available: number;
};
/** A Deposit or Redeem request sent by a service from its portal. */
export type ServicePayment = {
  id: number; service_id: number; method: string; kind: "deposit" | "redeem"; amount: number; approved_amount: number | null;
  customer_name: string | null; details: string | null; note: string | null; image_path: string | null; proof_path: string | null;
  account_id: number | null; account_name: string | null; status: "pending" | "approved" | "rejected"; staff_note: string | null;
  handled_name: string | null; handled_at: string | null; created_at: string; services?: { name: string } | null;
};
export type Withdrawal = {
  id: number; service_id: number; amount: number; paid_amount: number | null; details: string | null;
  status: "pending" | "approved" | "partial" | "paid" | "rejected";
  staff_note: string | null; handled_name: string | null; handled_at: string | null; created_at: string; services?: { name: string } | null;
  proof_path?: string | null;
};
/** One payout made against a withdrawal. A withdrawal can be paid in several parts. */
export type WithdrawalPayment = {
  id: number; withdrawal_id: number; amount: number; proof_path: string | null; note: string | null; paid_name: string | null; created_at: string;
};
/** A Chime or Stripe account with the details a service pays to (shown in the portal when allowed). */
export type PayAccount = { id: number; method: string; name: string; payment_details: string | null; qr_path: string | null; active?: boolean };

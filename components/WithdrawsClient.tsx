"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fmtMoney, parseAmount } from "@/lib/format";
import { shrink, signUrls } from "@/lib/image";
import { remaining } from "@/lib/commission";
import type { Profile, Withdrawal, WithdrawalPayment } from "@/lib/types";
import ImagePicker from "@/components/ImagePicker";
import ImageViewer, { Thumb, cap, pendingChanged, pill, when } from "@/components/ImageViewer";

const DB_HINT = "Withdraws need a one-time database update. Run the Payments SQL from the chat, then reload.";
const dbMissing = (m: string) => /paid_amount|withdrawal_payments|pay_withdrawal|schema cache|does not exist/i.test(m);

/**
 * Withdraws: every withdrawal request from the services. The payer types what was actually paid.
 * If it is less than asked, the rest stays on the same request (Part Paid) and can be paid later.
 */
export default function WithdrawsClient({ profile }: { profile: Profile }) {
  const sb = useMemo(() => createClient(), []);
  const isAdmin = profile.role === "admin";
  const [status, setStatus] = useState("open");
  const [rows, setRows] = useState<Withdrawal[]>([]);
  const [pays, setPays] = useState<Record<number, WithdrawalPayment[]>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [viewSrc, setViewSrc] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [amt, setAmt] = useState("");
  const [note, setNote] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    let q = sb.from("withdrawals").select("*, services(name)").order("created_at", { ascending: status === "open" }).limit(300);
    if (status === "open") q = q.in("status", ["pending", "approved", "partial"]);
    else if (status) q = q.eq("status", status);
    const { data, error } = await q;
    if (error) { setErr(dbMissing(error.message) ? DB_HINT : error.message); setLoading(false); return; }
    const list = (data ?? []) as Withdrawal[];
    setRows(list);
    const ids = list.map((w) => w.id);
    const by: Record<number, WithdrawalPayment[]> = {};
    if (ids.length) {
      const { data: wp, error: e2 } = await sb.from("withdrawal_payments").select("*").in("withdrawal_id", ids).order("created_at");
      if (e2) setErr(dbMissing(e2.message) ? DB_HINT : e2.message);
      for (const p of (wp ?? []) as WithdrawalPayment[]) (by[p.withdrawal_id] ??= []).push(p);
    }
    setPays(by);
    const paths = [...list.map((w) => w.proof_path), ...Object.values(by).flat().map((p) => p.proof_path)].filter((x): x is string => !!x);
    setUrls(await signUrls(sb, paths));
    setLoading(false);
  }, [sb, status]);
  useEffect(() => { load(); }, [load]);

  function open(w: Withdrawal) {
    setOpenId(w.id); setErr(""); setProof(null); setNote("");
    setAmt(String(remaining(w.amount, w.paid_amount)));
  }

  async function pay(w: Withdrawal) {
    setErr("");
    const left = remaining(w.amount, w.paid_amount);
    const amount = parseAmount(amt);
    if (amount === null || amount <= 0) return setErr("Enter what you paid, above zero.");
    if (amount > left) return setErr(`Only ${fmtMoney(left)} is left to pay on this request.`);
    setBusy(true);
    let proof_path: string | null = null;
    try {
      if (proof) {
        proof_path = `${w.service_id}/payout-${w.id}-${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from("screenshots").upload(proof_path, await shrink(proof), { contentType: "image/jpeg" });
        if (up.error) throw new Error(/policy|security|permission|unauthorized/i.test(up.error.message) ? "The database refused the screenshot upload. Run the Payments SQL from the chat, then try again." : up.error.message);
      }
      const { error } = await sb.rpc("pay_withdrawal", { p_id: w.id, p_amount: amount, p_proof: proof_path, p_note: note.trim() || null });
      if (error) {
        if (proof_path) await sb.storage.from("screenshots").remove([proof_path]);
        throw new Error(dbMissing(error.message) ? DB_HINT : error.message);
      }
      setOpenId(null);
      pendingChanged();
      load();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Could not save the payment.");
    }
    setBusy(false);
  }

  async function reject(w: Withdrawal) {
    const r = window.prompt("Reason for rejecting (the service will see this). The amount goes back to their Available:", "");
    if (r === null) return;
    const { error } = await sb.from("withdrawals").update({
      status: "rejected", staff_note: r.trim() || null, handled_by: profile.id, handled_name: profile.full_name, handled_at: new Date().toISOString(),
    }).eq("id", w.id);
    if (error) return setErr(error.message);
    pendingChanged();
    load();
  }

  const totals = rows.reduce((t, w) => ({ asked: t.asked + Number(w.amount), paid: t.paid + Number(w.paid_amount ?? 0) }), { asked: 0, paid: 0 });
  const label = (s: string) => (s === "partial" ? "Part Paid" : cap(s));

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Withdraws</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink/60">Withdrawal requests from the services. Type what you actually paid; any rest stays on the same request until it is paid.</p>
        </div>
        <div className="w-full sm:w-auto"><label className="lbl">Status</label>
          <select className="field sm:w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">Waiting (Pending + Part Paid)</option><option value="pending">Pending</option><option value="partial">Part Paid</option>
            <option value="paid">Paid</option><option value="rejected">Rejected</option><option value="">All</option>
          </select></div>
      </div>
      {err && <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}

      <div className="card mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-rule bg-[#fafcfa] px-4 py-3 text-sm">
          <span className="font-semibold">{rows.length} {rows.length === 1 ? "Request" : "Requests"}</span>
          <span className="text-ink/60">Asked <span className="tnum font-semibold text-ink">{fmtMoney(totals.asked)}</span></span>
          <span className="text-ink/60">Paid <span className="tnum font-semibold text-brand-dark">{fmtMoney(totals.paid)}</span></span>
          <span className="text-ink/60">Left <span className="tnum font-semibold text-[#8a5f0a]">{fmtMoney(Math.max(0, totals.asked - totals.paid))}</span></span>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-ink/40" />}
        </div>
        {!loading && rows.length === 0 && <p className="px-4 py-14 text-center text-sm text-ink/55">No withdrawal requests here.</p>}
        <ul className="divide-y divide-rule">
          {rows.map((w) => {
            const paid = Number(w.paid_amount ?? 0);
            const left = remaining(w.amount, w.paid_amount);
            const open_ = ["pending", "approved", "partial"].includes(w.status);
            const list = pays[w.id] ?? [];
            return (
              <li key={w.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold">{w.services?.name}</span>
                      <span className="tnum font-semibold">{fmtMoney(Number(w.amount))}</span>
                      {paid > 0 && <span className="tnum text-xs text-ink/60">Paid {fmtMoney(paid)}{left > 0 && <> · <span className="font-semibold text-[#8a5f0a]">Left {fmtMoney(left)}</span></>}</span>}
                    </div>
                    <div className="td-break whitespace-pre-line text-sm text-ink/70">{w.details || "No payout details given"}</div>
                    <div className="text-xs text-ink/50">{when(w.created_at)}{w.handled_name && ` · ${label(w.status)} By ${w.handled_name}`}{w.staff_note && ` · ${w.staff_note}`}</div>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${pill[w.status]}`}>{label(w.status)}</span>
                  {isAdmin && open_ && openId !== w.id && (
                    <div className="flex gap-2">
                      <button className="btn-primary !px-3 !py-1.5" onClick={() => open(w)}><Check className="h-4 w-4" /> {paid > 0 ? "Pay Rest" : "Pay"}</button>
                      {paid === 0 && <button className="btn-ghost !px-3 !py-1.5 hover:!text-danger" onClick={() => reject(w)}><X className="h-4 w-4" /> Reject</button>}
                    </div>
                  )}
                </div>

                {(list.length > 0 || w.proof_path) && (
                  <div className="mt-2 flex flex-wrap gap-3">
                    {w.proof_path && !list.some((p) => p.proof_path === w.proof_path) && <Thumb src={urls[w.proof_path]} onOpen={setViewSrc} label="View payment proof" size="h-12 w-12" />}
                    {list.map((p) => (
                      <div key={p.id} className="flex items-center gap-2 rounded-lg border border-rule bg-white px-2 py-1.5 text-xs">
                        {p.proof_path && <Thumb src={urls[p.proof_path]} onOpen={setViewSrc} label="View payment proof" size="h-10 w-10" />}
                        <div><div className="tnum font-semibold">{fmtMoney(Number(p.amount))}</div><div className="text-ink/55">{when(p.created_at)}{p.paid_name && ` · ${p.paid_name}`}{p.note && ` · ${p.note}`}</div></div>
                      </div>
                    ))}
                  </div>
                )}

                {openId === w.id && (
                  <div className="mt-3 rounded-lg border border-rule bg-[#f7faf8] p-4">
                    <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                      <div className="min-w-0"><label className="lbl">Amount Paid</label><input inputMode="decimal" className="field tnum" value={amt} onChange={(e) => setAmt(e.target.value)} /></div>
                      <div className="min-w-0"><label className="lbl">Note</label><input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional, e.g. transaction ID" /></div>
                    </div>
                    <p className="mt-2 text-xs text-ink/55">Left to pay: <span className="tnum font-semibold">{fmtMoney(left)}</span>. If you pay less, the rest stays on this request.</p>
                    <div className="mt-3 sm:max-w-md">
                      <div className="text-sm font-semibold">Payment Screenshot <span className="font-normal text-ink/55">(optional, the service will see it)</span></div>
                      <div className="mt-2"><ImagePicker file={proof} onChange={setProof} label="payment screenshot" /></div>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button className="btn-primary !px-3 !py-1.5" disabled={busy} onClick={() => pay(w)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Confirm Paid</button>
                      <button className="btn-ghost !px-3 !py-1.5" disabled={busy} onClick={() => setOpenId(null)}>Cancel</button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {!isAdmin && <p className="border-t border-rule px-4 py-3 text-xs text-ink/55">Only the admin can pay or reject withdrawals.</p>}
      </div>
      <ImageViewer src={viewSrc} onClose={() => setViewSrc("")} />
    </div>
  );
}

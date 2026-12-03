"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fmtMoney, parseAmount } from "@/lib/format";
import { shrink, signUrls } from "@/lib/image";
import { currentShift, pkNow } from "@/lib/shift";
import { useStatuses } from "@/lib/useStatuses";
import { METHOD_LABEL, type MethodView } from "@/lib/method";
import type { Profile, ServicePayment } from "@/lib/types";
import ImagePicker from "@/components/ImagePicker";
import ImageViewer, { Thumb, cap, kindPillCls, pendingChanged, pill, when } from "@/components/ImageViewer";

type Named = { name: string; method: string };
const DB_HINT = "Payments need a one-time database update. Run the Payments SQL from the chat, then reload.";
const dbMissing = (m: string) => /service_payments|approve_service_payment|schema cache|does not exist/i.test(m);

/**
 * Payments: every Deposit and Redeem request the services send. Approving one adds the entry
 * to that service's Service sheet by itself, so nobody types service entries by hand.
 */
export default function PaymentsClient({ profile, view, accounts, shifts }: { profile: Profile; view: MethodView; accounts: Named[]; shifts: Named[] }) {
  const sb = useMemo(() => createClient(), []);
  const method = view === "all" ? null : view;
  const st = useStatuses("all");
  const [status, setStatus] = useState("pending");
  const [kind, setKind] = useState("");
  const [rows, setRows] = useState<ServicePayment[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [view2, setView2] = useState("");
  // Approve panel (one at a time, because a page-wide paste goes to every open picker)
  const [openId, setOpenId] = useState<number | null>(null);
  const [acct, setAcct] = useState("");
  const [amt, setAmt] = useState("");
  const [note, setNote] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    let q = sb.from("service_payments").select("*, services(name)").order("created_at", { ascending: status === "pending" }).limit(300);
    if (status) q = q.eq("status", status);
    if (kind) q = q.eq("kind", kind);
    if (method) q = q.eq("method", method);
    const { data, error } = await q;
    if (error) { setErr(dbMissing(error.message) ? DB_HINT : error.message); setLoading(false); return; }
    const list = (data ?? []) as ServicePayment[];
    setRows(list);
    setUrls(await signUrls(sb, list.flatMap((p) => [p.image_path, p.proof_path]).filter((x): x is string => !!x)));
    setLoading(false);
  }, [sb, status, kind, method]);
  useEffect(() => { load(); }, [load]);

  const acctsFor = (m: string) => accounts.filter((a) => a.method === m).map((a) => a.name);
  /** The status name to save: the first active status of that kind on the method's list. */
  const statusName = (m: string, k: "deposit" | "redeem") =>
    st.defs.find((d) => d.kind === k && d.active !== false && (!d.method || d.method === m))?.name ?? cap(k);

  function open(p: ServicePayment) {
    setOpenId(p.id); setErr(""); setProof(null); setNote("");
    setAmt(String(Number(p.amount)));
    const list = acctsFor(p.method);
    // A deposit already names the account the service paid into; a redeem's account is picked here.
    setAcct(p.account_name && list.includes(p.account_name) ? p.account_name : list.length === 1 ? list[0] : "");
  }

  async function approve(p: ServicePayment) {
    setErr("");
    const amount = parseAmount(amt);
    if (amount === null || amount <= 0) return setErr("Enter the amount, above zero.");
    if (!acct) return setErr(`Pick the ${METHOD_LABEL[p.method as MethodView] ?? ""} account the money ${p.kind === "deposit" ? "came into" : "was paid from"}.`);
    if (amount !== Number(p.amount) && !window.confirm(`The service asked for ${fmtMoney(Number(p.amount))}. Approve ${fmtMoney(amount)} instead?`)) return;
    setBusy(true);
    let proof_path: string | null = null;
    try {
      if (proof) {
        proof_path = `${p.service_id}/${p.kind}-${p.id}-${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from("screenshots").upload(proof_path, await shrink(proof), { contentType: "image/jpeg" });
        if (up.error) throw new Error(/policy|security|permission|unauthorized/i.test(up.error.message) ? "The database refused the screenshot upload. Run the Payments SQL from the chat, then try again." : up.error.message);
      }
      const shiftList = shifts.filter((s) => s.method === p.method).map((s) => s.name);
      const { error } = await sb.rpc("approve_service_payment", {
        p_id: p.id, p_account: acct, p_amount: amount, p_status: statusName(p.method, p.kind),
        p_date: pkNow().date, p_shift: currentShift(shiftList) || null, p_proof: proof_path, p_note: note.trim() || null,
      });
      if (error) {
        if (proof_path) await sb.storage.from("screenshots").remove([proof_path]);
        throw new Error(dbMissing(error.message) ? DB_HINT : error.message);
      }
      setOpenId(null);
      pendingChanged();
      load();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Could not approve it.");
    }
    setBusy(false);
  }

  async function reject(p: ServicePayment) {
    const r = window.prompt("Reason for rejecting (the service will see this):", "");
    if (r === null) return;
    const { error } = await sb.from("service_payments").update({
      status: "rejected", staff_note: r.trim() || null, handled_by: profile.id, handled_name: profile.full_name, handled_at: new Date().toISOString(),
    }).eq("id", p.id).eq("status", "pending");
    if (error) return setErr(error.message);
    if (openId === p.id) setOpenId(null);
    pendingChanged();
    load();
  }

  const total = rows.reduce((t, p) => (p.kind === "deposit" ? { ...t, dep: t.dep + Number(p.approved_amount ?? p.amount) } : { ...t, red: t.red + Number(p.approved_amount ?? p.amount) }), { dep: 0, red: 0 });

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">{view === "all" ? "" : `${METHOD_LABEL[view]} `}Payments</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink/60">Deposits and Redeems sent by the services. Approving one adds it to that service&apos;s Service sheet by itself.</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
          <div><label className="lbl">Type</label>
            <select className="field sm:w-36" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All</option><option value="deposit">Deposit</option><option value="redeem">Redeem</option></select></div>
          <div><label className="lbl">Status</label>
            <select className="field sm:w-36" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
        </div>
      </div>
      {err && <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}

      <div className="card mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-rule bg-[#fafcfa] px-4 py-3 text-sm">
          <span className="font-semibold">{rows.length} {rows.length === 1 ? "Request" : "Requests"}</span>
          <span className="text-ink/60">Deposits <span className="tnum font-semibold text-brand-dark">{fmtMoney(total.dep)}</span></span>
          <span className="text-ink/60">Redeems <span className="tnum font-semibold text-danger">{fmtMoney(total.red)}</span></span>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-ink/40" />}
        </div>
        {!loading && rows.length === 0 && <p className="px-4 py-14 text-center text-sm text-ink/55">No requests here.</p>}
        <ul className="divide-y divide-rule">
          {rows.map((p) => (
            <li key={p.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex gap-2">
                  {p.image_path && <Thumb src={urls[p.image_path]} onOpen={setView2} label={p.kind === "redeem" ? "View payment details screenshot" : "View deposit screenshot"} />}
                  {p.proof_path && <Thumb src={urls[p.proof_path]} onOpen={setView2} label="View payment proof" />}
                </div>
                <div className="min-w-0 flex-1 basis-56">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${kindPillCls(p.kind)}`}>{cap(p.kind)}</span>
                    <span className="font-semibold">{p.services?.name}</span>
                    <span className="tnum font-semibold">{fmtMoney(Number(p.approved_amount ?? p.amount))}</span>
                    {p.approved_amount !== null && Number(p.approved_amount) !== Number(p.amount) && <span className="tnum text-xs text-ink/50 line-through">{fmtMoney(Number(p.amount))}</span>}
                    {view === "all" && <span className="rounded-full bg-ink/5 px-2 py-0.5 text-xs font-semibold">{METHOD_LABEL[p.method as MethodView] ?? p.method}</span>}
                  </div>
                  {p.customer_name && <div className="text-sm text-ink/70">Customer: {p.customer_name}</div>}
                  {p.details && <div className="td-break whitespace-pre-line text-sm text-ink/75">{p.details}</div>}
                  <div className="text-xs text-ink/50">
                    {when(p.created_at)}{p.account_name && ` · ${p.kind === "deposit" ? "Paid Into" : "Paid From"} ${p.account_name}`}{p.note && ` · ${p.note}`}
                    {p.handled_name && ` · ${cap(p.status)} By ${p.handled_name}`}{p.staff_note && ` · ${p.staff_note}`}
                  </div>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${pill[p.status]}`}>{cap(p.status)}</span>
                {p.status === "pending" && openId !== p.id && (
                  <div className="flex gap-2">
                    <button className="btn-primary !px-3 !py-1.5" onClick={() => open(p)}><Check className="h-4 w-4" /> {p.kind === "redeem" ? "Pay & Approve" : "Approve"}</button>
                    <button className="btn-ghost !px-3 !py-1.5 hover:!text-danger" onClick={() => reject(p)}><X className="h-4 w-4" /> Reject</button>
                  </div>
                )}
              </div>

              {openId === p.id && (
                <div className="mt-3 rounded-lg border border-rule bg-[#f7faf8] p-4">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="min-w-0"><label className="lbl">{p.kind === "deposit" ? "Received In Account" : "Paid From Account"}</label>
                      <select className="field" value={acct} onChange={(e) => setAcct(e.target.value)}>
                        <option value="">Choose…</option>{acctsFor(p.method).map((a) => <option key={a}>{a}</option>)}
                      </select></div>
                    <div className="min-w-0"><label className="lbl">Amount</label><input inputMode="decimal" className="field tnum" value={amt} onChange={(e) => setAmt(e.target.value)} /></div>
                    <div className="min-w-0 sm:col-span-2"><label className="lbl">Note</label><input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional, e.g. transaction ID" /></div>
                  </div>
                  {p.kind === "redeem" && (
                    <div className="mt-3 sm:max-w-md">
                      <div className="text-sm font-semibold">Payment Screenshot <span className="font-normal text-ink/55">(optional, the service will see it)</span></div>
                      <div className="mt-2"><ImagePicker file={proof} onChange={setProof} label="payment screenshot" /></div>
                    </div>
                  )}
                  <p className="mt-3 text-xs text-ink/55">Saves a {statusName(p.method, p.kind)} entry on the {METHOD_LABEL[p.method as MethodView] ?? ""} Service sheet, dated today, current shift, under your name.</p>
                  <div className="mt-3 flex gap-2">
                    <button className="btn-primary !px-3 !py-1.5" disabled={busy} onClick={() => approve(p)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Confirm</button>
                    <button className="btn-ghost !px-3 !py-1.5" disabled={busy} onClick={() => setOpenId(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
      <ImageViewer src={view2} onClose={() => setView2("")} />
    </div>
  );
}

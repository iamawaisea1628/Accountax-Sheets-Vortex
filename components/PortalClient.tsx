"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Loader2, Send } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fmtMoney, parseAmount } from "@/lib/format";
import { shrink, signUrls } from "@/lib/image";
import { ratesText, remaining } from "@/lib/commission";
import { METHOD_LABEL, type MethodView } from "@/lib/method";
import type { PayAccount, Profile, ServicePayment, ServiceStat, Withdrawal, WithdrawalPayment } from "@/lib/types";
import Tabs from "@/components/Tabs";
import ImagePicker from "@/components/ImagePicker";
import ImageViewer, { Thumb, cap, kindPillCls, pill, when } from "@/components/ImageViewer";

const DB_HINT = "This page needs a one-time database update by the admin. Please try again later.";
const dbMissing = (m: string) => /service_payments|withdrawal_payments|paid_amount|chime_deposit_pct|structure of query|schema cache|does not exist/i.test(m);

/** Service portal: two tabs. Payments (send a Deposit or ask for a Redeem) and Withdraws. */
export default function PortalClient({ profile }: { profile: Profile }) {
  const sb = useMemo(() => createClient(), []);
  const serviceId = profile.service_id!;
  const [tab, setTab] = useState("payments");
  const [stat, setStat] = useState<ServiceStat | null>(null);
  const [reqs, setReqs] = useState<ServicePayment[]>([]);
  const [wds, setWds] = useState<Withdrawal[]>([]);
  const [wpays, setWpays] = useState<Record<number, WithdrawalPayment[]>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [viewSrc, setViewSrc] = useState("");

  // Payment form
  const [kind, setKind] = useState<"deposit" | "redeem">("deposit");
  const [method, setMethod] = useState("");
  const [myAccts, setMyAccts] = useState<PayAccount[]>([]);
  const [acctId, setAcctId] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [amount, setAmount] = useState("");
  const [customer, setCustomer] = useState("");
  const [details, setDetails] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState("");
  // Withdraw form
  const [wAmount, setWAmount] = useState("");
  const [wDetails, setWDetails] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [wMsg, setWMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const methods = stat?.methods?.length ? stat.methods : ["chime"];
  useEffect(() => { if (!methods.includes(method)) setMethod(methods[0]); }, [methods, method]);

  const loadStat = useCallback(async () => {
    const { data, error } = await sb.rpc("service_summary");
    if (error) setErr(dbMissing(error.message) ? DB_HINT : error.message);
    setStat(((data ?? [])[0] as ServiceStat) ?? null);
  }, [sb]);
  const loadAccts = useCallback(async () => {
    const { data, error } = await sb.rpc("my_accounts");
    if (error) { if (dbMissing(error.message) || /my_accounts/i.test(error.message)) setErr(DB_HINT); return; }
    const list = (data ?? []) as PayAccount[];
    setMyAccts(list);
    setAcctId((cur) => (cur && list.some((a) => a.id === cur) ? cur : list.length === 1 ? list[0].id : null));
    const add = await signUrls(sb, list.map((a) => a.qr_path).filter((x): x is string => !!x));
    setUrls((u) => ({ ...u, ...add }));
  }, [sb]);
  const loadReqs = useCallback(async () => {
    const { data, error } = await sb.from("service_payments").select("*").order("created_at", { ascending: false }).limit(100);
    if (error) { setErr(dbMissing(error.message) ? DB_HINT : error.message); return; }
    const list = (data ?? []) as ServicePayment[];
    setReqs(list);
    const add = await signUrls(sb, list.flatMap((p) => [p.image_path, p.proof_path]).filter((x): x is string => !!x));
    setUrls((u) => ({ ...u, ...add }));
  }, [sb]);
  const loadWds = useCallback(async () => {
    const { data } = await sb.from("withdrawals").select("*").order("created_at", { ascending: false }).limit(100);
    const list = (data ?? []) as Withdrawal[];
    setWds(list);
    const by: Record<number, WithdrawalPayment[]> = {};
    if (list.length) {
      const { data: wp } = await sb.from("withdrawal_payments").select("*").in("withdrawal_id", list.map((w) => w.id)).order("created_at");
      for (const p of (wp ?? []) as WithdrawalPayment[]) (by[p.withdrawal_id] ??= []).push(p);
    }
    setWpays(by);
    const add = await signUrls(sb, [...list.map((w) => w.proof_path), ...Object.values(by).flat().map((p) => p.proof_path)].filter((x): x is string => !!x));
    setUrls((u) => ({ ...u, ...add }));
  }, [sb]);

  useEffect(() => { loadStat(); loadReqs(); loadWds(); loadAccts(); }, [loadStat, loadReqs, loadWds, loadAccts]);
  const acct = myAccts.find((a) => a.id === acctId) ?? null;

  function pickKind(k: "deposit" | "redeem") { setKind(k); setFile(null); setSent(""); setErr(""); }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setSent("");
    const amt = parseAmount(amount);
    if (amt === null || amt <= 0) return setErr("Enter the amount, above zero.");
    if (kind === "deposit" && !acct) return setErr("Pick the account you sent the payment to.");
    if (kind === "deposit" && !file) return setErr("Add the deposit screenshot first (paste with Ctrl+V or choose a file).");
    if (kind === "redeem" && !file && !details.trim()) return setErr("Add the payment details or a QR / payment screenshot, so the team knows where to pay.");
    setSending(true);
    let path: string | null = null;
    try {
      if (file) {
        path = `${serviceId}/${kind}-${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from("screenshots").upload(path, await shrink(file), { contentType: "image/jpeg" });
        if (up.error) throw new Error(up.error.message);
      }
      const { error } = await sb.from("service_payments").insert({
        service_id: serviceId, method: kind === "deposit" && acct ? acct.method : method || methods[0], kind,
        account_id: kind === "deposit" && acct ? acct.id : null, account_name: kind === "deposit" && acct ? acct.name : null, amount: amt, customer_name: customer.trim() || null,
        details: kind === "redeem" ? details.trim() || null : null, note: note.trim() || null, image_path: path, created_by: profile.id,
      });
      if (error) { if (path) await sb.storage.from("screenshots").remove([path]); throw new Error(dbMissing(error.message) ? DB_HINT : error.message); }
      setFile(null); setAmount(""); setCustomer(""); setDetails(""); setNote("");
      setSent(kind === "deposit" ? "Deposit sent. It counts once the team approves it." : "Redeem request sent. The team will pay it and approve it.");
      loadReqs();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Could not send it.");
    }
    setSending(false);
  }

  async function request(e: React.FormEvent) {
    e.preventDefault();
    setWMsg(null);
    const amt = parseAmount(wAmount);
    if (amt === null || amt <= 0) return setWMsg({ ok: false, text: "Enter an amount above zero." });
    setRequesting(true);
    const { error } = await sb.rpc("request_withdrawal", { p_amount: amt, p_details: wDetails });
    setRequesting(false);
    if (error) return setWMsg({ ok: false, text: error.message });
    setWAmount(""); setWDetails("");
    setWMsg({ ok: true, text: "Request sent. The amount is locked until it is paid." });
    loadWds(); loadStat();
  }

  const pendingCount = reqs.filter((r) => r.status === "pending").length;
  const openWds = wds.filter((w) => ["pending", "approved", "partial"].includes(w.status));
  const waiting = openWds.reduce((t, w) => t + remaining(w.amount, w.paid_amount), 0);
  const figures: [string, number | undefined, string?][] = [
    ["Deposits", stat?.deposits], ["Redeems", stat?.redeems], ["Earned", stat?.earned],
    ["Waiting To Be Paid", stat ? waiting : undefined], ["Available To Withdraw", stat?.available, "text-brand-dark"],
  ];
  const label = (s: string) => (s === "partial" ? "Part Paid" : cap(s));

  return (
    <div className="w-full">
      <h1 className="font-display text-3xl font-bold tracking-tight">{stat?.name ?? "Your Service"}</h1>
      <p className="mt-1 text-sm text-ink/60">{stat ? `Your commission: ${ratesText(methods, stat)}.` : ""} Figures update when the team approves your payments.</p>

      <div className="card mt-6 grid grid-cols-2 divide-rule overflow-hidden sm:grid-cols-3 lg:grid-cols-5 lg:divide-x">
        {figures.map(([l, v, c]) => (
          <div key={l} className={`p-4 ${c ? "bg-[#eef6f1]" : ""}`}>
            <div className="text-xs font-semibold text-ink/55">{l}</div>
            <div className={`tnum mt-1 font-display text-2xl font-bold ${c ?? ""}`}>{v === undefined ? "–" : fmtMoney(Number(v))}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex justify-center"><Tabs id="portal" value={tab} onChange={setTab} tabs={[{ id: "payments", label: "Payments", badge: pendingCount }, { id: "wd", label: "Withdraws", badge: openWds.length }]} /></div>
      {err && <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}

      {tab === "payments" && (
        <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(320px,440px)_1fr]">
          <form onSubmit={send} className="card h-fit p-5">
            <div className="seg w-full" role="group" aria-label="Request type">
              {(["deposit", "redeem"] as const).map((k) => (
                <button type="button" key={k} onClick={() => pickKind(k)} aria-pressed={kind === k} className={`seg-btn flex-1 ${kind === k ? "!text-white" : ""}`}>
                  {kind === k && <motion.span layoutId="kind-pill" className="seg-on" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <span className="relative">{k === "deposit" ? "Send Deposit" : "Request Redeem"}</span>
                </button>
              ))}
            </div>
            <p className="mt-3 text-sm text-ink/60">{kind === "deposit" ? "Send the screenshot of a payment you received." : "Ask the team to pay a customer. Add where to pay: details, a QR code or a payment screenshot."}</p>
            {kind === "deposit" && (
              <div className="mt-3">
                <label className="lbl">Account</label>
                <select className="field" value={acctId ?? ""} onChange={(e) => setAcctId(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Choose the account…</option>
                  {myAccts.map((a) => <option key={a.id} value={a.id}>{a.name}{methods.length > 1 ? ` (${METHOD_LABEL[a.method as MethodView] ?? a.method})` : ""}</option>)}
                </select>
                {myAccts.length === 0 && <p className="mt-1 text-xs text-ink/55">No account has been given to you yet. Ask the team.</p>}
                {acct && (
                  <div className="mt-2 flex gap-3 rounded-lg border border-brand/30 bg-brand-soft/50 p-3">
                    {acct.qr_path && <Thumb src={urls[acct.qr_path]} onOpen={setViewSrc} label={`View ${acct.name} QR code`} size="h-20 w-20" />}
                    <div className="min-w-0">
                      <div className="text-xs font-bold uppercase tracking-wide text-brand-dark">Pay To {acct.name}</div>
                      <div className="td-break whitespace-pre-line text-sm">{acct.payment_details || "Ask the team for this account's details."}</div>
                    </div>
                  </div>
                )}
              </div>
            )}
            {kind === "redeem" && methods.length > 1 && (
              <div className="mt-3"><label className="lbl">Method</label>
                <select className="field" value={method} onChange={(e) => setMethod(e.target.value)}>{methods.map((m) => <option key={m} value={m}>{METHOD_LABEL[m as MethodView] ?? m}</option>)}</select></div>
            )}
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="min-w-0"><label className="lbl">Amount</label><input inputMode="decimal" className="field tnum" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></div>
              <div className="min-w-0"><label className="lbl">Customer Name</label><input className="field" value={customer} onChange={(e) => setCustomer(e.target.value)} /></div>
            </div>
            {kind === "redeem" && (
              <><label className="lbl mt-3">Payment Details</label>
                <textarea className="field min-h-[84px]" value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Cash App / Chime tag, account name and number, or wallet" /></>
            )}
            <div className="lbl mt-3">{kind === "deposit" ? "Deposit Screenshot" : "QR Code Or Payment Screenshot"}{kind === "redeem" && <span className="font-normal text-ink/50"> (optional)</span>}</div>
            <ImagePicker file={file} onChange={(f) => { setFile(f); setSent(""); }} label={kind === "deposit" ? "screenshot" : "QR or screenshot"} />
            <label className="lbl mt-3">Note</label><input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
            <button className="btn-primary mt-5 w-full" disabled={sending}>{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {kind === "deposit" ? "Send Deposit" : "Send Redeem Request"}</button>
            {sent && <p role="status" className="mt-3 rounded-lg bg-brand-soft px-3 py-2 text-sm font-semibold text-brand-dark">{sent}</p>}
          </form>

          <div className="card overflow-hidden">
            <div className="border-b border-rule px-4 py-3 font-display text-lg font-bold">Your Payments</div>
            {reqs.length === 0 && <p className="px-4 py-10 text-center text-sm text-ink/55">Nothing sent yet.</p>}
            <ul className="divide-y divide-rule">
              {reqs.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="flex gap-2">
                    {p.image_path && <Thumb src={urls[p.image_path]} onOpen={setViewSrc} size="h-14 w-14" />}
                    {p.proof_path && <Thumb src={urls[p.proof_path]} onOpen={setViewSrc} size="h-14 w-14" label="View payment proof" />}
                  </div>
                  <div className="min-w-0 flex-1 basis-40">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${kindPillCls(p.kind)}`}>{cap(p.kind)}</span>
                      <span className="tnum font-semibold">{fmtMoney(Number(p.approved_amount ?? p.amount))}</span>
                      {p.customer_name && <span className="text-ink/60">· {p.customer_name}</span>}
                      {p.kind === "deposit" && p.account_name && <span className="text-xs text-ink/50">· {p.account_name}</span>}
                      {methods.length > 1 && <span className="text-xs text-ink/50">· {METHOD_LABEL[p.method as MethodView] ?? p.method}</span>}
                    </div>
                    <div className="td-break text-xs text-ink/55">{when(p.created_at)}{p.staff_note && ` · ${p.staff_note}`}{p.proof_path && " · Payment proof attached"}</div>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${pill[p.status]}`}>{cap(p.status)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === "wd" && (
        <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(320px,440px)_1fr]">
          <form onSubmit={request} className="card h-fit p-5">
            <h2 className="font-display text-lg font-bold">Request A Withdraw</h2>
            <p className="mt-1 text-sm text-ink/60">Available now: <span className="tnum font-semibold text-brand-dark">{fmtMoney(Number(stat?.available ?? 0))}</span></p>
            <label className="lbl mt-4">Amount</label>
            <div className="flex gap-2">
              <input inputMode="decimal" className="field tnum" value={wAmount} onChange={(e) => setWAmount(e.target.value)} placeholder="0.00" />
              <button type="button" className="btn-ghost shrink-0" onClick={() => setWAmount(String(Math.max(0, Number(stat?.available ?? 0))))}>Max</button>
            </div>
            <label className="lbl mt-3">Where Should It Be Sent?</label>
            <textarea className="field min-h-[84px]" value={wDetails} onChange={(e) => setWDetails(e.target.value)} placeholder="Account name and number, or wallet details" />
            <button className="btn-primary mt-5 w-full" disabled={requesting}>{requesting && <Loader2 className="h-4 w-4 animate-spin" />} Request Withdraw</button>
            {wMsg && <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${wMsg.ok ? "bg-brand-soft text-brand-dark" : "bg-danger/10 text-danger"}`}>{wMsg.text}</p>}
          </form>
          <div className="card overflow-hidden">
            <div className="border-b border-rule px-4 py-3 font-display text-lg font-bold">Your Withdraws</div>
            {wds.length === 0 && <p className="px-4 py-10 text-center text-sm text-ink/55">No requests yet.</p>}
            <ul className="divide-y divide-rule">
              {wds.map((w) => {
                const paid = Number(w.paid_amount ?? 0);
                const left = remaining(w.amount, w.paid_amount);
                const list = wpays[w.id] ?? [];
                return (
                  <li key={w.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="tnum text-sm font-semibold">{fmtMoney(Number(w.amount))}{paid > 0 && left > 0 && <span className="ml-2 text-xs font-normal text-ink/60">Paid {fmtMoney(paid)} · Left {fmtMoney(left)}</span>}</div>
                        <div className="td-break text-xs text-ink/55">{when(w.created_at)}{w.staff_note && ` · ${w.staff_note}`}</div>
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${pill[w.status]}`}>{label(w.status)}</span>
                    </div>
                    {(list.length > 0 || w.proof_path) && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {w.proof_path && !list.some((p) => p.proof_path === w.proof_path) && <Thumb src={urls[w.proof_path]} onOpen={setViewSrc} size="h-10 w-10" label="View payment proof" />}
                        {list.map((p) => (
                          <div key={p.id} className="flex items-center gap-2 rounded-lg border border-rule px-2 py-1 text-xs">
                            {p.proof_path && <Thumb src={urls[p.proof_path]} onOpen={setViewSrc} size="h-9 w-9" label="View payment proof" />}
                            <span className="tnum font-semibold">{fmtMoney(Number(p.amount))}</span><span className="text-ink/55">{when(p.created_at)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
      <ImageViewer src={viewSrc} onClose={() => setViewSrc("")} />
    </div>
  );
}

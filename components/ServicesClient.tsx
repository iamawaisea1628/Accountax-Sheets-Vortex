"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fmtMoney } from "@/lib/format";
import { ratesText } from "@/lib/commission";
import { METHODS, METHOD_LABEL, type Method } from "@/lib/method";
import { shrink, signUrls } from "@/lib/image";
import type { PayAccount, Profile, ServiceStat } from "@/lib/types";
import ImagePicker from "@/components/ImagePicker";
import ImageViewer, { Thumb } from "@/components/ImageViewer";

type Form = {
  id: number; name: string; office: string; methods: Method[]; accounts: number[];
  chime_deposit_pct: string; chime_redeem_pct: string; stripe_deposit_pct: string; stripe_redeem_pct: string;
};
const blank: Form = { id: 0, name: "", office: "", methods: ["chime"], accounts: [], chime_deposit_pct: "", chime_redeem_pct: "", stripe_deposit_pct: "", stripe_redeem_pct: "" };
const DB_HINT = "Services need a one-time database update. Run the Payments SQL from the chat, then reload.";

/** Services page: create and manage services only. Their requests live on Payments and Withdraws. */
export default function ServicesClient({ profile, offices }: { profile: Profile; offices: string[] }) {
  const sb = useMemo(() => createClient(), []);
  const isAdmin = profile.role === "admin";
  const [stats, setStats] = useState<ServiceStat[]>([]);
  const [form, setForm] = useState<Form>(blank);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [accts, setAccts] = useState<PayAccount[]>([]);
  const [qrUrls, setQrUrls] = useState<Record<string, string>>({});
  const [viewSrc, setViewSrc] = useState("");
  // Account payment details editor: one account at a time
  const [ed, setEd] = useState<{ id: number; details: string; file: File | null; clear: boolean } | null>(null);
  const [edBusy, setEdBusy] = useState(false);

  const loadAccts = useCallback(async () => {
    const { data, error } = await sb.from("accounts").select("id, method, name, active, payment_details, qr_path").order("name");
    if (error) { if (/payment_details|qr_path/i.test(error.message)) setErr(DB_HINT); return; }
    const list = (data ?? []) as PayAccount[];
    setAccts(list);
    setQrUrls(await signUrls(sb, list.map((a) => a.qr_path).filter((x): x is string => !!x)));
  }, [sb]);
  useEffect(() => { loadAccts(); }, [loadAccts]);

  async function saveAcct(a: PayAccount) {
    if (!ed) return;
    setEdBusy(true); setErr("");
    try {
      let qr_path = ed.clear ? null : a.qr_path;
      if (ed.file) {
        qr_path = `accounts/${a.id}-${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from("screenshots").upload(qr_path, await shrink(ed.file), { contentType: "image/jpeg" });
        if (up.error) throw new Error(/policy|security|permission/i.test(up.error.message) ? "The database refused the QR upload. Run the Payments SQL from the chat, then try again." : up.error.message);
      }
      const { error } = await sb.from("accounts").update({ payment_details: ed.details.trim() || null, qr_path }).eq("id", a.id);
      if (error) throw new Error(/payment_details|qr_path|schema cache/i.test(error.message) ? DB_HINT : error.message);
      setEd(null);
      loadAccts();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Could not save the account details.");
    }
    setEdBusy(false);
  }

  const load = useCallback(async () => {
    const { data, error } = await sb.rpc("service_summary");
    if (error) setErr(/chime_deposit_pct|methods|structure of query|does not exist/i.test(error.message) ? DB_HINT : error.message);
    else setStats((data ?? []) as ServiceStat[]);
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  const pct = (v: string) => (v.trim() === "" ? 0 : Number(v));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!form.name.trim() || !form.office.trim()) return setErr("Enter the service name and its office.");
    if (form.methods.length === 0) return setErr("Tick Chime, Stripe or both.");
    const rates = { chime_deposit_pct: pct(form.chime_deposit_pct), chime_redeem_pct: pct(form.chime_redeem_pct), stripe_deposit_pct: pct(form.stripe_deposit_pct), stripe_redeem_pct: pct(form.stripe_redeem_pct) };
    if (Object.values(rates).some((v) => Number.isNaN(v) || v < 0 || v > 100)) return setErr("Each percentage must be a number from 0 to 100.");
    // Only keep allowed accounts of the ticked methods
    const allowed = form.accounts.filter((id) => form.methods.includes(accts.find((a) => a.id === id)?.method as Method));
    const payload = { name: form.name.trim(), office: form.office.trim(), methods: form.methods, allowed_accounts: allowed, ...rates };
    setSaving(true);
    const { error } = form.id ? await sb.from("services").update(payload).eq("id", form.id) : await sb.from("services").insert(payload);
    setSaving(false);
    if (error) return setErr(/methods|_pct|allowed_accounts|schema cache/i.test(error.message) ? DB_HINT : error.message);
    setForm(blank);
    load();
  }

  function edit(s: ServiceStat) {
    const str = (n: number) => String(Number(n ?? 0));
    setErr("");
    setForm({
      id: s.service_id, name: s.name, office: s.office, methods: (s.methods?.length ? s.methods : ["chime"]) as Method[], accounts: s.allowed_accounts ?? [],
      chime_deposit_pct: str(s.chime_deposit_pct), chime_redeem_pct: str(s.chime_redeem_pct), stripe_deposit_pct: str(s.stripe_deposit_pct), stripe_redeem_pct: str(s.stripe_redeem_pct),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const toggleAcct = (id: number) => setForm((f) => ({ ...f, accounts: f.accounts.includes(id) ? f.accounts.filter((x) => x !== id) : [...f.accounts, id] }));
  const acctName = (id: number) => accts.find((a) => a.id === id)?.name;
  const toggle = (m: Method) => setForm((f) => ({ ...f, methods: f.methods.includes(m) ? f.methods.filter((x) => x !== m) : METHODS.filter((x) => x === m || f.methods.includes(x)) }));

  const total = stats.reduce((t, s) => ({ dep: t.dep + Number(s.deposits), red: t.red + Number(s.redeems), earn: t.earn + Number(s.earned), out: t.out + Number(s.requested), av: t.av + Number(s.available) }), { dep: 0, red: 0, earn: 0, out: 0, av: 0 });
  const heads = ["Service", "Office", "Rates", "Deposits", "Redeems", "Earned", "Withdrawn", "Available", ""];

  return (
    <div className="w-full">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">Services</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink/60">Earned = Deposits × Deposit % − Redeems × Redeem %, from approved Payments. Withdrawn counts every request that was not rejected.</p>
      </div>
      {err && <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_minmax(320px,380px)]">
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table data-cards="lg" className="w-full border-collapse">
              <thead><tr>{heads.map((h, i) => <th key={i} className={`th ${i > 2 && i < 8 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
              <tbody>
                {stats.length > 0 && (
                  <tr className="bg-brand-soft/60 font-semibold">
                    <td className="td" colSpan={3}>All Services</td>
                    <td className="td tnum text-right">{fmtMoney(total.dep)}</td><td className="td tnum text-right">{fmtMoney(total.red)}</td>
                    <td className="td tnum text-right">{fmtMoney(total.earn)}</td><td className="td tnum text-right">{fmtMoney(total.out)}</td><td className="td tnum text-right">{fmtMoney(total.av)}</td><td className="td" />
                  </tr>
                )}
                {stats.map((s) => (
                  <tr key={s.service_id} className="transition-colors hover:bg-[#f2f8f4]">
                    <td className="td font-semibold">{s.name}</td><td className="td">{s.office}</td>
                    <td className="td td-break text-xs">{ratesText(s.methods ?? [], s)}{!!s.allowed_accounts?.length && <div className="mt-0.5 text-ink/50">Accounts: {s.allowed_accounts.map(acctName).filter(Boolean).join(", ")}</div>}</td>
                    <td className="td tnum text-right">{fmtMoney(Number(s.deposits))}</td><td className="td tnum text-right">{fmtMoney(Number(s.redeems))}</td>
                    <td className="td tnum text-right">{fmtMoney(Number(s.earned))}</td><td className="td tnum text-right">{fmtMoney(Number(s.requested))}</td>
                    <td className="td tnum text-right font-semibold text-brand-dark">{fmtMoney(Number(s.available))}</td>
                    <td className="td text-right">{isAdmin && <button aria-label={`Edit ${s.name}`} className="rounded-md p-1.5 text-ink/50 hover:bg-white hover:text-brand-dark" onClick={() => edit(s)}><Pencil className="h-4 w-4" /></button>}</td>
                  </tr>
                ))}
                {stats.length === 0 && <tr><td colSpan={heads.length} className="px-4 py-14 text-center text-sm text-ink/55">{isAdmin ? "No services yet. Add the first one." : "No services have been added yet."}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        {isAdmin && (
          <form onSubmit={save} className="card h-fit p-5 xl:order-none">
            <h2 className="font-display text-lg font-bold">{form.id ? "Edit Service" : "Add A Service"}</h2>
            <label className="lbl mt-4">Service Name</label><input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <label className="lbl mt-3">Office On Its Entries</label>
            <input className="field" list="office-list" value={form.office} onChange={(e) => setForm({ ...form, office: e.target.value })} placeholder="Office used on its Service sheet entries" />
            <datalist id="office-list">{offices.map((o) => <option key={o} value={o} />)}</datalist>
            <div className="lbl mt-3">Methods</div>
            <div className="flex gap-2">
              {METHODS.map((m) => (
                <label key={m} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition ${form.methods.includes(m) ? "border-brand bg-brand-soft text-brand-dark" : "border-rule text-ink/60"}`}>
                  <input type="checkbox" className="accent-[#0f7a5c]" checked={form.methods.includes(m)} onChange={() => toggle(m)} /> {METHOD_LABEL[m]}
                </label>
              ))}
            </div>
            {form.methods.map((m) => (
              <div key={m} className="mt-3 rounded-lg border border-rule p-3">
                <div className="text-xs font-bold uppercase tracking-wide text-ink/55">{METHOD_LABEL[m]} Commission</div>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <div><label className="lbl">Deposit %</label><input inputMode="decimal" className="field tnum" placeholder="e.g. 90" value={form[`${m}_deposit_pct`]} onChange={(e) => setForm({ ...form, [`${m}_deposit_pct`]: e.target.value })} /></div>
                  <div><label className="lbl">Redeem %</label><input inputMode="decimal" className="field tnum" placeholder="e.g. 95" value={form[`${m}_redeem_pct`]} onChange={(e) => setForm({ ...form, [`${m}_redeem_pct`]: e.target.value })} /></div>
                </div>
                <div className="lbl mt-3">Accounts It Can Pay Into</div>
                <div className="flex flex-wrap gap-1.5">
                  {accts.filter((a) => a.method === m && a.active !== false).map((a) => (
                    <label key={a.id} className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${form.accounts.includes(a.id) ? "border-brand bg-brand-soft text-brand-dark" : "border-rule text-ink/60"}`}>
                      <input type="checkbox" className="accent-[#0f7a5c]" checked={form.accounts.includes(a.id)} onChange={() => toggleAcct(a.id)} /> {a.name}
                    </label>
                  ))}
                  {accts.every((a) => a.method !== m) && <span className="text-xs text-ink/50">No {METHOD_LABEL[m]} accounts on the Lists page yet.</span>}
                </div>
              </div>
            ))}
            <p className="mt-3 text-xs text-ink/55">Example: Deposit 100 at 90% = 90, Redeem 50 at 95% = 47.50, so it can withdraw 42.50.</p>
            <div className="mt-5 flex gap-2">
              <button className="btn-primary" disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{form.id ? "Save" : "Add Service"}</button>
              {form.id !== 0 && <button type="button" className="btn-ghost" onClick={() => setForm(blank)}>Cancel</button>}
            </div>
            <p className="mt-4 text-xs text-ink/55">Create the service&apos;s login on the Team page.</p>
          </form>
        )}
      </div>

      {isAdmin && (
        <div className="card mt-6 overflow-hidden">
          <div className="border-b border-rule px-4 py-3">
            <h2 className="font-display text-lg font-bold">Account Payment Details</h2>
            <p className="text-sm text-ink/60">What a service sees when it picks this account to send a deposit: tag, email, link or a QR code.</p>
          </div>
          <ul className="divide-y divide-rule">
            {accts.filter((a) => a.active !== false).map((a) => (
              <li key={a.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  {a.qr_path && <Thumb src={qrUrls[a.qr_path]} onOpen={setViewSrc} label={`View ${a.name} QR`} size="h-12 w-12" />}
                  <div className="min-w-0 flex-1 basis-48">
                    <div className="text-sm font-semibold">{a.name} <span className="ml-1 rounded-full bg-ink/5 px-2 py-0.5 text-xs">{METHOD_LABEL[a.method as Method] ?? a.method}</span></div>
                    <div className="td-break whitespace-pre-line text-sm text-ink/65">{a.payment_details || <span className="text-ink/40">No details yet</span>}</div>
                  </div>
                  {ed?.id !== a.id && <button className="btn-ghost !px-3 !py-1.5" onClick={() => setEd({ id: a.id, details: a.payment_details ?? "", file: null, clear: false })}><Pencil className="h-4 w-4" /> Edit</button>}
                </div>
                {ed?.id === a.id && (
                  <div className="mt-3 grid gap-3 rounded-lg border border-rule bg-[#f7faf8] p-4 md:grid-cols-2">
                    <div className="min-w-0"><label className="lbl">Payment Details</label>
                      <textarea className="field min-h-[96px]" value={ed.details} onChange={(e) => setEd({ ...ed, details: e.target.value })} placeholder="e.g. $ChimeTag, email or payment link" /></div>
                    <div className="min-w-0"><div className="lbl">QR Code <span className="font-normal text-ink/50">(optional)</span></div>
                      <ImagePicker file={ed.file} onChange={(f) => setEd({ ...ed, file: f, clear: false })} label="QR code" />
                      {a.qr_path && !ed.file && <label className="mt-2 flex items-center gap-2 text-xs text-ink/65"><input type="checkbox" checked={ed.clear} onChange={(e) => setEd({ ...ed, clear: e.target.checked })} /> Remove the current QR</label>}
                    </div>
                    <div className="flex gap-2 md:col-span-2">
                      <button className="btn-primary !px-3 !py-1.5" disabled={edBusy} onClick={() => saveAcct(a)}>{edBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save</button>
                      <button className="btn-ghost !px-3 !py-1.5" disabled={edBusy} onClick={() => setEd(null)}>Cancel</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
            {accts.length === 0 && <li className="px-4 py-10 text-center text-sm text-ink/55">Add accounts on the Lists page first.</li>}
          </ul>
        </div>
      )}
      <ImageViewer src={viewSrc} onClose={() => setViewSrc("")} />
    </div>
  );
}

"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Loader2, Pencil, Plus, Save, Search, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fmtDate, fmtMoney, monthStartISO, parseAmount, todayISO } from "@/lib/format";
import { currentShift, isPastShift, pkNow } from "@/lib/shift";
import type { Entry, EntryType, Profile } from "@/lib/types";
import { kindPill, kindTone } from "@/lib/status";
import { useStatuses } from "@/lib/useStatuses";
import { METHOD_LABEL, type MethodView } from "@/lib/method";

type Props = { profile: Profile; view: MethodView; offices: string[]; shifts: string[]; allOffices: string[]; serviceOffices: string[]; allServiceOffices: string[]; allShifts: string[]; accounts: string[]; groups: string[]; managers: { id: string; name: string }[] };
const opt = (list: string[], v: string) => (v && !list.includes(v) ? [...list, v] : list);
const PAGE = 100;


export default function EntrySheet({ profile, view, offices, shifts, allOffices, serviceOffices, allServiceOffices, allShifts, accounts, groups, managers }: Props) {
  const sb = useMemo(() => createClient(), []);
  const isAdmin = profile.role === "admin";
  // The sheet follows the Chime / Stripe switch in the header. "All" (admins) shows both, read only.
  const method = view === "all" ? null : view;
  const stripe = view === "stripe";
  const all = view === "all";
  // Statuses come from the Lists page. Colours follow each status's "Counts As", so renamed ones keep theirs.
  const st = useStatuses(view);
  const firstStatus = st.defs.find((d) => d.kind === "deposit" && d.active !== false)?.name ?? st.active[0] ?? "";
  const [type, setType] = useState<EntryType>("main");
  const [f, setF] = useState({ from: monthStartISO(), to: todayISO(), status: "", office: "", shift: "", q: "" });
  const [qInput, setQInput] = useState("");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Entry[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [newId, setNewId] = useState<number | null>(null);

  // Main and Service sheets have different office lists
  const curOffices = type === "main" ? offices : serviceOffices;
  const curAll = type === "main" ? allOffices : allServiceOffices;

  const blank = () => ({
    entry_date: pkNow().date, account_name: "", customer_name: "", amount: "", status: firstStatus,
    office: curOffices[0] ?? "", shift: currentShift(shifts), manager_id: profile.id, manager_name: profile.full_name, grp: "", remarks: "",
    order_number: "",
  });
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<number | null>(null);
  // Once the Lists statuses load, swap a status that is not on the list for the first Deposit one.
  useEffect(() => {
    if (st.ready && !editing && firstStatus && !st.active.includes(form.status)) setForm((p) => ({ ...p, status: firstStatus }));
  }, [st.ready, st.active, firstStatus, editing, form.status]);
  const [saving, setSaving] = useState(false);
  const customerRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [accts, setAccts] = useState(accounts);
  const [addAcct, setAddAcct] = useState("");
  const set = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));
  const setFilter = (patch: Partial<typeof f>) => { setF((p) => ({ ...p, ...patch })); setPage(0); };

  useEffect(() => {
    const t = setTimeout(() => setFilter({ q: qInput }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qInput]);

  const load = useCallback(async () => {
    setLoading(true);
    let q = sb.from("entries").select("*", { count: "exact" }).eq("entry_type", type)
      .order("entry_date", { ascending: false }).order("id", { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (method) q = q.eq("method", method);
    if (f.from) q = q.gte("entry_date", f.from);
    if (f.to) q = q.lte("entry_date", f.to);
    if (f.status) q = q.eq("status", f.status);
    if (f.office) q = q.eq("office", f.office);
    if (f.shift) q = q.eq("shift", f.shift);
    const s = f.q.trim().replace(/[%,()]/g, "");
    if (s) q = q.or(`account_name.ilike.%${s}%,customer_name.ilike.%${s}%,remarks.ilike.%${s}%${method === "chime" ? "" : `,order_number.ilike.%${s}%`}`);
    const { data, count: c, error } = await q;
    if (error) setErr(error.message); else { setRows((data ?? []) as Entry[]); setCount(c ?? 0); }
    setLoading(false);
  }, [sb, type, f, page, method]);
  useEffect(() => { load(); }, [load]);

  function switchType(t: EntryType) {
    setType(t); setPage(0); setEditing(null); setErr(""); setAddAcct("");
    setF((p) => ({ ...p, office: "" }));
    setForm((p) => ({ ...p, office: (t === "main" ? offices : serviceOffices)[0] ?? "" }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!method) return;
    const amount = parseAmount(form.amount);
    if (!form.entry_date) return setErr("Pick a date.");
    const typed = form.account_name.trim();
    if (!typed) return setErr("Enter the account name.");
    const known = accts.find((a) => a.toLowerCase() === typed.toLowerCase());
    if (!known) { setAddAcct(typed); return setErr(`"${typed}" is not in the ${METHOD_LABEL[method]} accounts list.`); }
    setAddAcct("");
    if (amount === null) return setErr("Enter a valid amount, like 25 or 25.50.");
    if (!editing && isPastShift(form.entry_date, form.shift)
      && !window.confirm(`You are adding an entry to a past shift (${fmtDate(form.entry_date)}, ${form.shift || "no shift"}). Do you want to continue?`)) return;
    const order = stripe ? form.order_number.trim() : "";
    if (order) {
      let dq = sb.from("entries").select("id", { count: "exact", head: true }).eq("method", "stripe").eq("order_number", order);
      if (editing) dq = dq.neq("id", editing);
      const { count: same } = await dq;
      if (same && !window.confirm(`Order number ${order} is already on the Stripe sheet. Save it again anyway?`)) return;
    }
    const payload = {
      method, order_number: order || null,
      entry_date: form.entry_date, entry_type: type, account_name: known,
      customer_name: form.customer_name.trim() || null, amount, status: form.status,
      office: form.office || null, shift: form.shift || null,
      manager_id: form.manager_id || null, manager_name: form.manager_name || null,
      grp: stripe ? null : form.grp.trim() || null, remarks: form.remarks.trim() || null,
    };
    setSaving(true);
    if (editing) {
      const { error } = await sb.from("entries").update(payload).eq("id", editing);
      setSaving(false);
      if (error) return setErr(error.message);
      setEditing(null);
      setForm((p) => ({ ...blank(), entry_date: p.entry_date }));
    } else {
      const { data, error } = await sb.from("entries").insert(payload).select("id").single();
      setSaving(false);
      if (error) return setErr(error.message);
      setNewId(data?.id ?? null);
      setForm((p) => ({ ...p, customer_name: "", amount: "", remarks: "", order_number: "" }));
      customerRef.current?.focus();
    }
    setPage(0);
    load();
  }

  async function addAndSave() {
    const name = addAcct;
    const { error } = await sb.from("accounts").insert({ name, method });
    if (error && !/duplicate/i.test(error.message)) return setErr(error.message);
    setAccts((p) => (p.includes(name) ? p : [...p, name].sort((a, b) => a.localeCompare(b))));
    setAddAcct(""); setErr("");
    setTimeout(() => formRef.current?.requestSubmit(), 0);
  }

  function startEdit(r: Entry) {
    setEditing(r.id);
    setForm({
      entry_date: r.entry_date, account_name: r.account_name, customer_name: r.customer_name ?? "", amount: String(r.amount),
      status: r.status, office: r.office ?? "", shift: r.shift ?? "", manager_id: r.manager_id ?? "", manager_name: r.manager_name ?? "",
      grp: r.grp ?? "", remarks: r.remarks ?? "", order_number: r.order_number ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function cancelEdit() { setEditing(null); setForm(blank()); setErr(""); }

  async function remove(r: Entry) {
    if (!confirm(`Delete this ${fmtMoney(r.amount)} ${r.status} entry for ${r.account_name}?`)) return;
    const { error } = await sb.from("entries").delete().eq("id", r.id);
    if (error) setErr(error.message); else load();
  }

  const canEdit = (r: Entry) => !all && (isAdmin || r.manager_id === profile.id);
  // Columns differ per sheet: Stripe has Order Number and no Group; All adds Method.
  const cols: [string, (r: Entry) => React.ReactNode, string?][] = [
    ...(all ? [["Method", (r: Entry) => <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${r.method === "stripe" ? "bg-[#635bff]/10 text-[#4b44c9]" : "bg-brand-soft text-brand-dark"}`}>{METHOD_LABEL[r.method] ?? r.method}</span>] as [string, (r: Entry) => React.ReactNode]] : []),
    ["Date", (r) => fmtDate(r.entry_date), "tnum"],
    ["Account name", (r) => r.account_name, "font-semibold"],
    ...(!stripe ? [] : [["Order number", (r: Entry) => r.order_number, "td-break text-xs"]] as [string, (r: Entry) => React.ReactNode, string?][]),
    ["Customer name", (r) => r.customer_name, "td-break"],
    ["Amount", (r) => fmtMoney(r.amount), "tnum text-right font-semibold"],
    ["Status", (r) => <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${kindPill(st.kindOf(r.status, r.method))}`}>{r.status}</span>],
    ["Office", (r) => r.office],
    ["Shift", (r) => r.shift],
    ["Manager", (r) => r.manager_name],
    ...(stripe ? [] : [["Group", (r: Entry) => r.grp] as [string, (r: Entry) => React.ReactNode]]),
    ["Remarks", (r) => r.remarks, "td-break min-w-[10rem]"],
  ];
  const pages = Math.max(1, Math.ceil(count / PAGE));

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">{METHOD_LABEL[view]} Entry sheet</h1>
          <p className="mt-1 text-sm text-ink/60">{all ? "Chime and Stripe entries together. Switch to Chime or Stripe in the top bar to add or change entries." : "Every summary and closing is built from these rows."}</p>
        </div>
        <div className="seg" role="group" aria-label="Sheet">
          {(["main", "service"] as EntryType[]).map((t) => (
            <button key={t} onClick={() => switchType(t)} aria-pressed={type === t} className={`seg-btn px-5 capitalize ${type === t ? "!text-white" : ""}`}>
              {type === t && <motion.span layoutId="type-pill" className="seg-on" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              <span className="relative">{t}</span>
            </button>
          ))}
        </div>
      </div>

      {!all && type === "service" && (
        <div role="note" className="card mt-6 flex flex-wrap items-center gap-3 p-4 text-sm">
          <span className="rounded-full bg-gold/20 px-3 py-1 text-xs font-bold text-[#8a5f0a]">{METHOD_LABEL[view]} · Service sheet</span>
          <span className="text-ink/65">Service entries are added by themselves when a Deposit or Redeem is approved on the Payments page.</span>
          <a href="/payments" className="btn-primary !px-3 !py-1.5">Open Payments</a>
        </div>
      )}
      {!all && type === "main" && <form ref={formRef} onSubmit={save} className={`card mt-6 p-4 transition-shadow sm:p-5 ${editing ? "border-gold/70 ring-[3px] ring-gold/25" : ""}`}>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${type === "main" ? "bg-brand-soft text-brand-dark" : "bg-gold/20 text-[#8a5f0a]"}`}>{METHOD_LABEL[view]} · {type === "main" ? "Main sheet" : "Service sheet"}</span>
          <span className="text-ink/55">New entries are saved to the {METHOD_LABEL[view]} {type === "main" ? "Main" : "Service"} sheet.</span>
          {editing && <span className="font-semibold text-gold">Editing entry #{editing}</span>}
        </div>
        {type === "main" && form.office === "Unconfirmed" && (
          <div role="note" className="mb-3 flex flex-wrap items-center gap-3 rounded-lg bg-gold/15 px-3 py-2 text-sm text-[#7a520a]">
            <span>Unconfirmed entries belong on the Service sheet. On the Main sheet they will not count as Unconfirmed.</span>
            <button type="button" className="btn-ghost !px-3 !py-1" onClick={() => switchType("service")}>Switch to Service sheet</button>
          </div>
        )}
        {/* Line 1: every data box. Line 2: Remarks with the Save Entry button at its end. Boxes wrap onto more lines on smaller screens. */}
        <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 ${stripe ? "xl:grid-cols-[8.75rem_1.4fr_1.6fr_1.6fr_6.5rem_1fr_1fr_1fr_1.1fr]" : "xl:grid-cols-[8.75rem_1.6fr_1.6fr_6.5rem_1fr_1fr_1fr_1.1fr_1fr]"}`}>
          <div className="min-w-0"><label className="lbl">Date</label><input type="date" className="field px-2" value={form.entry_date} onChange={(e) => set("entry_date", e.target.value)} /></div>
          <div className="min-w-0"><label className="lbl">Account Name</label><input className="field" list="acct-list" autoComplete="off" value={form.account_name} onChange={(e) => { set("account_name", e.target.value); setAddAcct(""); }} placeholder="Start typing…" /><datalist id="acct-list">{accts.map((a) => <option key={a} value={a} />)}</datalist></div>
          {stripe && <div className="min-w-0"><label className="lbl">Order Number</label><input className="field tnum" value={form.order_number} onChange={(e) => set("order_number", e.target.value)} placeholder="pi_… or order ID" /></div>}
          <div className="min-w-0"><label className="lbl">Customer Name</label><input ref={customerRef} className="field" value={form.customer_name} onChange={(e) => set("customer_name", e.target.value)} placeholder="Customer" /></div>
          <div className="min-w-0"><label className="lbl">Amount</label><input inputMode="decimal" className="field tnum" value={form.amount} onChange={(e) => set("amount", e.target.value)} placeholder="0.00" /></div>
          <div className="min-w-0"><label className="lbl">Status</label>
            <select className="field" value={form.status} onChange={(e) => set("status", e.target.value)}>{opt(st.active, form.status).map((s) => <option key={s}>{s}</option>)}</select></div>
          <div className="min-w-0"><label className="lbl">Office</label>
            <select className="field" value={form.office} onChange={(e) => set("office", e.target.value)}><option value="">—</option>{opt(curOffices, form.office).map((o) => <option key={o}>{o}</option>)}</select></div>
          <div className="min-w-0"><label className="lbl">Shift</label>
            <select className="field" value={form.shift} onChange={(e) => set("shift", e.target.value)}><option value="">—</option>{opt(shifts, form.shift).map((o) => <option key={o}>{o}</option>)}</select></div>
          <div className="min-w-0"><label className="lbl">Manager</label>
            {isAdmin ? (
              <select className="field" value={form.manager_id} onChange={(e) => { const m = managers.find((x) => x.id === e.target.value); setForm((p) => ({ ...p, manager_id: e.target.value, manager_name: m?.name ?? p.manager_name })); }}>
                {!form.manager_id && <option value="">{form.manager_name || "—"}</option>}
                {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            ) : <input className="field bg-paper" value={profile.full_name} readOnly />}
          </div>
          {!stripe && <div className="min-w-0"><label className="lbl">Group</label><input className="field" list="grp-list" value={form.grp} onChange={(e) => set("grp", e.target.value)} /><datalist id="grp-list">{groups.map((g) => <option key={g} value={g} />)}</datalist></div>}
        </div>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1"><label className="lbl">Remarks</label><input className="field" value={form.remarks} onChange={(e) => set("remarks", e.target.value)} placeholder="Optional note" /></div>
          <div className="flex gap-2">
            {editing && <button type="button" className="btn-ghost flex-1 sm:flex-none" onClick={cancelEdit}><X className="h-4 w-4" /> Cancel</button>}
            <button className="btn-primary flex-1 whitespace-nowrap sm:flex-none" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {editing ? "Save Changes" : "Save Entry"}
            </button>
          </div>
        </div>
        {err && (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            <span>{err}</span>
            {addAcct && <button type="button" onClick={addAndSave} className="btn-ghost !px-3 !py-1 text-ink">Add &quot;{addAcct}&quot; and save</button>}
          </div>
        )}
      </form>}
      {all && err && <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}

      <div className="card mt-6 overflow-hidden">
        <div className="grid grid-cols-2 items-end gap-3 border-b border-rule bg-[#fafcfa] p-4 sm:flex sm:flex-wrap">
          <div><label className="lbl">From</label><input type="date" className="field" value={f.from} onChange={(e) => setFilter({ from: e.target.value })} /></div>
          <div><label className="lbl">To</label><input type="date" className="field" value={f.to} onChange={(e) => setFilter({ to: e.target.value })} /></div>
          <div><label className="lbl">Status</label><select className="field" value={f.status} onChange={(e) => setFilter({ status: e.target.value })}><option value="">All</option>{st.all.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label className="lbl">Office</label><select className="field" value={f.office} onChange={(e) => setFilter({ office: e.target.value })}><option value="">All</option>{curAll.map((o) => <option key={o}>{o}</option>)}</select></div>
          <div><label className="lbl">Shift</label><select className="field" value={f.shift} onChange={(e) => setFilter({ shift: e.target.value })}><option value="">All</option>{allShifts.map((o) => <option key={o}>{o}</option>)}</select></div>
          <div className="col-span-2 min-w-0 flex-1 sm:min-w-[220px]"><label className="lbl">Search</label>
            <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-ink/40" /><input className="field pl-9" placeholder={stripe || all ? "Account, customer, remarks or order number" : "Account, customer or remarks"} value={qInput} onChange={(e) => setQInput(e.target.value)} /></div></div>
        </div>

        <div className="overflow-x-auto">
          <table data-cards="xl" className="w-full border-collapse">
            <thead><tr>
              {cols.map(([h]) => <th key={h} className={`th ${h === "Amount" ? "text-right" : ""}`}>{h}</th>)}<th className="th" />
            </tr></thead>
            <tbody className={loading ? "opacity-50 transition" : "transition"}>
              {rows.map((r) => (
                <tr key={r.id} className={`transition-colors hover:bg-[#f2f8f4] ${r.id === newId ? "row-new" : ""} ${editing === r.id ? "bg-gold/10" : ""}`}>
                  {cols.map(([h, get, cls]) => (
                    <td key={h} className={`td ${cls ?? ""} ${h === "Amount" ? kindTone(st.kindOf(r.status, r.method)) : ""}`} title={h === "Remarks" || h === "Order number" ? String(get(r) ?? "") : undefined}>{get(r)}</td>
                  ))}
                  <td className="td text-right">
                    {canEdit(r) && (
                      <span className="inline-flex gap-1">
                        <button aria-label="Edit entry" onClick={() => startEdit(r)} className="rounded-md p-1 text-ink/45 transition-colors hover:bg-brand-soft hover:text-brand-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"><Pencil className="h-4 w-4" /></button>
                        <button aria-label="Delete entry" onClick={() => remove(r)} className="rounded-md p-1 text-ink/45 transition-colors hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40"><Trash2 className="h-4 w-4" /></button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && rows.length === 0 && (
                <tr><td colSpan={cols.length + 1} className="px-4 py-14 text-center text-sm text-ink/55">No entries match these filters. Add one above, or widen the date range.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-rule px-4 py-3 text-sm text-ink/65">
          <span className="tnum">{count.toLocaleString()} {count === 1 ? "Entry" : "Entries"}{loading && " · Loading…"}</span>
          <div className="flex items-center gap-2">
            <button className="btn-ghost !px-2.5 !py-1.5" disabled={page === 0} onClick={() => setPage((p) => p - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
            <span className="tnum">Page {page + 1} of {pages}</span>
            <button className="btn-ghost !px-2.5 !py-1.5" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
